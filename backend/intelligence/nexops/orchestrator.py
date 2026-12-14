"""DAG orchestration.

Improvements over a linear lifecycle:
  * independent tasks run in parallel; longest remaining chain is scheduled first (critical path)
  * retries with exponential backoff and per-task timeouts
  * a task can pause to ask a person a question, then resume
  * approvals are bound to a hash of exactly what was reviewed; if that changes, the approval is void
  * a request is only 'completed' when every task, including verification, has succeeded
"""
from __future__ import annotations
import asyncio
from .store import Store, digest, new_id

DONE = {"succeeded", "skipped"}

class NeedInput(Exception):
    """Raised by an agent that cannot proceed without a person."""
    def __init__(self, question: str, key: str, options: list[str] | None = None):
        super().__init__(question)
        self.question, self.key, self.options = question, key, options or []

def validate_dag(tasks: list[dict]) -> None:
    keys = {t["key"] for t in tasks}
    if len(keys) != len(tasks):
        raise ValueError("duplicate task keys")
    seen: set[str] = set()
    remaining = list(tasks)
    while remaining:
        ready = [t for t in remaining if set(t["deps"]) <= seen]
        if not ready:
            raise ValueError("workflow has a cycle or unknown dependency")
        seen |= {t["key"] for t in ready}
        remaining = [t for t in remaining if t["key"] not in seen]

def critical_path(tasks: list[dict]) -> dict[str, float]:
    children: dict[str, list[dict]] = {}
    for t in tasks:
        for d in t["deps"]:
            children.setdefault(d, []).append(t)
    memo: dict[str, float] = {}
    def length(t):
        if t["key"] not in memo:
            memo[t["key"]] = t.get("weight", 1) + max((length(c) for c in children.get(t["key"], [])), default=0)
        return memo[t["key"]]
    for t in tasks:
        length(t)
    return memo

class Orchestrator:
    def __init__(self, store: Store, agents: dict, max_parallel: int = 4, backoff: float = 1.0):
        self.store, self.agents, self.max_parallel, self.backoff = store, agents, max_parallel, backoff
        self.locks: dict[str, asyncio.Lock] = {}

    def create_tasks(self, request_id: str, specs: list[dict]) -> None:
        validate_dag(specs)
        for s in specs:
            self.store.put("task", {"id": new_id("tsk"), "request_id": request_id, "status": "pending",
                                    "attempts": 0, "retries": 2, "timeout": 300, "error": None, "output": None, **s})

    def tasks(self, request_id: str) -> list[dict]:
        return self.store.list("task", request_id)

    def _set(self, task: dict, status: str, actor: str = "orchestrator", **extra) -> None:
        task.update(status=status, **extra)
        self.store.put("task", task)
        self.store.log(task["request_id"], actor, f"task.{status}", task=task["key"], error=task.get("error"))

    def reset_stale(self, request_id: str) -> None:
        """After a crash, anything left 'running' is safe to run again (agents are idempotent)."""
        for t in self.tasks(request_id):
            if t["status"] == "running":
                self._set(t, "pending")

    def context(self, request_id: str) -> dict:
        req = self.store.get("request", request_id)
        return {"request": req, "outputs": {t["key"]: t["output"] for t in self.tasks(request_id)
                                            if t["status"] == "succeeded"}}

    async def run(self, request_id: str) -> str:
        async with self.locks.setdefault(request_id, asyncio.Lock()):
            running: dict[asyncio.Task, str] = {}
            while True:
                with self.store.transaction(request_id):      # reading and scheduling are one step
                    req = self.store.get("request", request_id)
                    tasks = self.tasks(request_id)
                    status = {t["key"]: t["status"] for t in tasks}
                    weight = critical_path(tasks)
                    if req["status"] != "cancelled" and self.store.still_mine():
                        ready = [t for t in tasks if t["status"] == "pending"
                                 and all(status[d] in DONE for d in t["deps"])]
                        for t in sorted(ready, key=lambda t: -weight[t["key"]]):
                            if t["kind"] == "approval":
                                self._open_approval(t)
                            elif t["kind"] == "human":
                                self._set(t, "waiting_human")
                            elif len(running) < self.max_parallel:
                                self._set(t, "running")
                                running[asyncio.create_task(self._execute(t))] = t["key"]
                if not running:
                    break
                done, _ = await asyncio.wait(running, return_when=asyncio.FIRST_COMPLETED)
                for d in done:
                    running.pop(d)
                    d.result()
            return self.refresh(request_id)

    async def _execute(self, task: dict) -> None:
        agent, rid = self.agents[task["agent"]], task["request_id"]
        while True:
            task["attempts"] += 1
            question = None
            try:
                out = await asyncio.wait_for(agent.run(self.context(rid), task), task["timeout"])
                outcome = ("succeeded", agent.name, {"output": out, "error": None})
            except NeedInput as q:
                question, outcome = q, ("waiting_input", agent.name, {"error": None})
            except PermissionError as e:           # never retry a policy refusal
                outcome = ("failed", "orchestrator", {"error": str(e)})
            except Exception as e:
                task["error"] = f"{type(e).__name__}: {e}"
                if task["attempts"] <= task["retries"]:
                    self.store.log(rid, "orchestrator", "task.retry", task=task["key"], error=task["error"])
                    await asyncio.sleep(self.backoff * 2 ** (task["attempts"] - 1))
                    continue
                outcome = ("failed", "orchestrator", {})
            with self.store.transaction(rid):
                if not self.store.still_mine():
                    return
                if self.store.get("request", rid)["status"] == "cancelled":
                    return self._set(task, "cancelled")
                if question:
                    self.store.put("question", {"id": new_id("qst"), "request_id": rid, "task_key": task["key"],
                                   "key": question.key, "question": question.question,
                                   "options": question.options, "answer": None})
                status, actor, extra = outcome
                return self._set(task, status, actor=actor, **extra)

    # ---- approvals -----------------------------------------------------
    def subject(self, task: dict) -> dict:
        outputs = self.context(task["request_id"])["outputs"]
        return {d: outputs.get(d) for d in task["deps"]}

    def _open_approval(self, task: dict) -> None:
        subject = self.subject(task)
        self.store.put("approval", {"id": new_id("apr"), "request_id": task["request_id"], "task_key": task["key"],
                                    "status": "pending", "hash": digest(subject), "risk": task.get("risk", "medium")})
        self._set(task, "waiting_approval")

    def decide(self, approval_id: str, approve: bool, user: str, role: str, note: str = "",
               reviewed_hash: str | None = None) -> dict:
        found = self.store.get("approval", approval_id)
        if not found:
            raise ValueError("approval is not pending")
        with self.store.transaction(found["request_id"]):
            result = self._decide(approval_id, approve, user, role, note, reviewed_hash)
        if result is None:
            raise ValueError("content changed since review; a new approval was opened")
        return result

    def _decide(self, approval_id: str, approve: bool, user: str, role: str, note: str = "",
               reviewed_hash: str | None = None) -> dict | None:
        a = self.store.get("approval", approval_id)
        if not a or a["status"] != "pending":
            raise ValueError("approval is not pending")
        if role not in ("approver", "admin"):
            raise PermissionError("your role cannot approve")
        req = self.store.get("request", a["request_id"])
        if a["risk"] == "critical" and user == req["owner"]:
            raise PermissionError("critical changes need a second person")
        task = next(t for t in self.tasks(a["request_id"]) if t["key"] == a["task_key"])
        current = digest(self.subject(task))
        if current != a["hash"] or (reviewed_hash and reviewed_hash != a["hash"]):
            a["status"] = "void"
            self.store.put("approval", a)
            self._open_approval(task)
            return None
        a.update(status="approved" if approve else "rejected", by=user, note=note)
        self.store.put("approval", a)
        self.store.log(a["request_id"], user, f"approval.{a['status']}", note=note, hash=a["hash"])
        if approve:
            self._set(task, "succeeded", actor=user, output={"approved_by": user, "hash": a["hash"]})
        else:
            self._set(task, "failed", actor=user, error=f"rejected: {note or 'no reason given'}")
        return a

    # ---- human input ----------------------------------------------------
    def answer(self, question_id: str, value: str, user: str) -> None:
        found = self.store.get("question", question_id)
        if not found:
            raise ValueError("question is not open")
        with self.store.transaction(found["request_id"]):
            self._answer(question_id, value, user)

    def _answer(self, question_id: str, value: str, user: str) -> None:
        q = self.store.get("question", question_id)
        if not q or q["answer"] is not None:
            raise ValueError("question is not open")
        if q["options"] and value not in q["options"]:
            raise ValueError(f"answer must be one of {q['options']}")
        q["answer"] = value
        self.store.put("question", q)
        req = self.store.get("request", q["request_id"])
        req["inputs"][q["key"]] = value
        self.store.put("request", req)
        self.store.log(q["request_id"], user, "question.answered", key=q["key"])
        for t in self.tasks(q["request_id"]):
            if t["key"] == q["task_key"]:
                self._set(t, "pending", attempts=0)

    def complete_human(self, request_id: str, key: str, user: str, evidence: str) -> None:
        with self.store.transaction(request_id):
            self._complete_human(request_id, key, user, evidence)

    def _complete_human(self, request_id: str, key: str, user: str, evidence: str) -> None:
        if not evidence.strip():
            raise ValueError("evidence is required (commit URL, deploy URL or description)")
        task = next((t for t in self.tasks(request_id) if t["key"] == key and t["status"] == "waiting_human"), None)
        if not task:
            raise ValueError("no such task is waiting")
        self._set(task, "succeeded", actor=user, output={"evidence": evidence, "by": user})

    def retry(self, request_id: str, key: str, user: str) -> None:
        with self.store.transaction(request_id):
            self._retry(request_id, key, user)

    def _retry(self, request_id: str, key: str, user: str) -> None:
        for t in self.tasks(request_id):
            if t["key"] == key and t["status"] == "failed" and t["kind"] == "agent":
                self._set(t, "pending", actor=user, attempts=0, error=None)
                return
        raise ValueError("only failed agent tasks can be retried")

    def cancel(self, request_id: str, user: str) -> None:
        with self.store.transaction(request_id):
            self._cancel(request_id, user)

    def _cancel(self, request_id: str, user: str) -> None:
        req = self.store.get("request", request_id)
        req["status"] = "cancelled"
        self.store.put("request", req)
        for t in self.tasks(request_id):
            if t["status"] not in DONE | {"failed"}:
                self._set(t, "cancelled", actor=user)
        for a in self.store.list("approval", request_id):
            if a["status"] == "pending":
                a["status"] = "void"
                self.store.put("approval", a)

    def refresh(self, request_id: str) -> str:
        with self.store.transaction(request_id):
            return self._refresh(request_id)

    def _refresh(self, request_id: str) -> str:
        req = self.store.get("request", request_id)
        states = [t["status"] for t in self.tasks(request_id)]
        if req["status"] == "cancelled":
            return "cancelled"
        if all(s in DONE for s in states):
            new = "completed"
        elif "running" in states:
            new = "running"
        elif "waiting_input" in states:
            new = "needs_input"
        elif "waiting_approval" in states:
            new = "needs_approval"
        elif "waiting_human" in states:
            new = "awaiting_implementation"
        elif "failed" in states:
            new = "blocked"
        else:
            new = "planned"
        if new != req["status"]:
            req["status"] = new
            self.store.put("request", req)
            self.store.log(request_id, "orchestrator", "request.status", status=new)
        return new
