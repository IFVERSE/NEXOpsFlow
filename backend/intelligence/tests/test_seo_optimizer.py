import asyncio
import json

import pytest

from nexops.engine import Engine
from nexops.seo.optimizer import validate_candidate
from nexops.store import as_org


def candidate(**overrides):
    data = {
        "target_url": "https://www.examtice.com/exams/practice",
        "primary_query": "inec mock cbt test",
        "query_impressions": "178", "query_position": "5.43", "query_ctr": "9.55",
        "page_impressions": "1902", "page_position": "5.37", "page_ctr": "5.21",
        "opportunity_components": {"search_demand": 80, "trend_velocity": 80, "ranking_gap": 80,
                                   "business_relevance": 80, "competition_ease": 80},
    }
    return data | overrides


def test_candidate_labels_separate_rows_unverified_and_enforces_real_gsc_filters():
    result = validate_candidate(candidate())
    assert result["verification"].startswith("unverified")
    assert "do not establish attribution" in result["query_page_attribution"]
    assert result["query_metrics"]["impressions"] == 178
    with pytest.raises(ValueError, match="30 impressions"):
        validate_candidate(candidate(query_impressions="29"))
    with pytest.raises(ValueError, match="average position 4–15"):
        validate_candidate(candidate(page_position="16"))
    with pytest.raises(ValueError, match="below the 70/100"):
        validate_candidate(candidate(opportunity_components={key: 69 for key in candidate()["opportunity_components"]}))
    with pytest.raises(ValueError, match="All five opportunity"):
        validate_candidate(candidate(opportunity_components={"search_demand": 90}))
    with pytest.raises(ValueError, match="public HTTPS"):
        validate_candidate(candidate(target_url="http://127.0.0.1/admin"))


def test_seo_optimizer_creates_original_human_approval_proposal(tmp_path):
    async def complete(system, data):
        assert "operator-entered and unverified" in system
        assert data["gsc_evidence"]["verification"].startswith("unverified")
        return json.dumps({
            "meta_title": "INEC CBT Practice Test and Study Guide | Examtice",
            "meta_description": "Practise with a structured INEC CBT preparation guide, review key topics and use the supplied practice material to check your readiness.",
            "h1": "Prepare for the INEC CBT with focused practice",
            "answer_first_intro": "Start with the practice questions and review each explanation before moving to the next topic.",
            "unique_value": "Uses the supplied practice format and teaching context.",
            "outline": ["How to use the practice test", "Review answers and explanations"],
            "visible_questions": ["How should I review a missed practice question?"],
            "fact_checks": ["Confirm current examination instructions with INEC."],
        })

    engine = Engine(str(tmp_path / "seo-optimize.db"), backoff=0)
    engine.llm.complete = complete
    inputs = candidate() | {"authorised": "yes", "topic": "inec mock cbt test",
        "first_party_insights": "Examtice provides practice questions and answer explanations.",
        "audience": "Nigerian candidates", "brand_voice": "Clear, practical and calm"}
    with as_org("seo-optimize-test"):
        request = engine.create("inec mock cbt test", "admin", "seo_optimize", inputs)
        status = asyncio.run(engine.orch.run(request["id"]))
        assert status == "needs_approval"
        view = engine.view(request["id"])
        assert [task["key"] for task in view["tasks"]] == ["intake", "optimize", "approval", "implement", "report"]
        proposal = next(item["content"] for item in view["deliverables"] if item["kind"] == "seo_optimization")
        assert proposal["primary_query"] == "inec mock cbt test"
        assert proposal["gsc_evidence"]["verification"].startswith("unverified")
        assert any("Quiz markup only" in item for item in proposal["schema_recommendations"])
        assert "FAQPage" in " ".join(proposal["schema_recommendations"])
        assert view["approvals"][0]["status"] == "pending"


def test_authenticated_workspace_optimization_requires_approval_and_manual_completion(tmp_path, monkeypatch):
    import sys
    from pathlib import Path
    from uuid import uuid4
    from fastapi import HTTPException
    from nexops.worker import run_one

    sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
    import workspace_api as api

    async def complete(system, data):
        return json.dumps({"meta_title": "INEC Practice Test | Examtice",
            "meta_description": "Use a focused INEC practice test to review key topics and work through supplied questions with clear explanations.",
            "h1": "Practise INEC exam questions", "answer_first_intro": "Use the supplied questions to practise and review each explanation.",
            "unique_value": "Includes the first-party practice material supplied by the admin.",
            "outline": ["Choose a practice set", "Review each answer"], "visible_questions": [], "fact_checks": []})

    engine = Engine(str(tmp_path / "workspace-seo-optimize.db"), backoff=0)
    engine.llm.complete = complete
    space, submission = uuid4(), uuid4()
    values = candidate()
    command = api.Command(workspace=space, action="create", kind="seo_optimize", value=values["primary_query"],
        target_url=values["target_url"], primary_query=values["primary_query"], asset=uuid4(), consent=True,
        submission=submission, first_party_insights="Examtice provides original mock questions and answer explanations.",
        query_impressions=values["query_impressions"], query_position=values["query_position"], query_ctr=values["query_ctr"],
        page_impressions=values["page_impressions"], page_position=values["page_position"], page_ctr=values["page_ctr"],
        opportunity_components=json.dumps(values["opportunity_components"]))
    with as_org(str(space)):
        with pytest.raises(HTTPException) as mismatch:
            api.dispatch(engine, command, "admin-user", "admin", "another.example")
        assert mismatch.value.status_code == 403
        created = api.dispatch(engine, command, "admin-user", "admin", "www.examtice.com")
        assert created["id"]
        assert asyncio.run(run_one(engine, "test-worker"))
        view = api.dispatch(engine, api.Command(workspace=space, action="view", request=created["id"]), "admin-user", "admin")
        assert view["status"] == "needs_approval"
        approval = view["approvals"][0]
        api.dispatch(engine, api.Command(workspace=space, action="decide", request=created["id"], target=approval["id"],
            digest=approval["hash"], approval=True, value="Reviewed metadata and facts."), "reviewer-user", "reviewer")
        engine.store.enqueue(created["id"])
        assert asyncio.run(run_one(engine, "test-worker"))
        waiting = engine.view(created["id"])
        assert next(step for step in waiting["tasks"] if step["key"] == "implement")["status"] == "waiting_human"
        assert engine.store.get("request", created["id"])["status"] == "awaiting_implementation"
