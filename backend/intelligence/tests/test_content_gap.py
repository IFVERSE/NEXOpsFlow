import json
import sys
from pathlib import Path

import pytest

from nexops.content_gap import (competitor_urls, opportunity_score, operator_opportunity_components,
                                phrase_fingerprints, robots_aware_fetcher, source_overlap)


def test_opportunity_score_requires_complete_attributed_components():
    assert opportunity_score({"search_demand": 100})["score"] is None
    components = {name: {"score": value, "source": "test", "verification": "verified"}
                  for name, value in (("search_demand", 100), ("trend_velocity", 80), ("ranking_gap", 60),
                                      ("business_relevance", 40), ("competition_ease", 20))}
    result = opportunity_score(components)
    assert result["score"] == 73
    assert result["status"] == "complete"
    assert result["components"]["trend_velocity"]["verification"] == "verified"
    operator_score = opportunity_score({"search_demand": {"score": 91, "source": "operator", "verification": "unverified"}})
    assert operator_score["score"] is None
    assert operator_score["components"]["search_demand"]["verification"] == "unverified"
    sanitized = operator_opportunity_components({"search_demand": {"score": 91, "source": "GSC", "verification": "verified"}})
    assert sanitized["search_demand"] == {"score": 91.0,
        "source": "operator-supplied; provider not connected", "verification": "unverified"}


def test_competitor_watch_stores_only_page_fingerprint_and_labels_operator_data(tmp_path):
    import asyncio
    from types import SimpleNamespace
    from nexops.engine import Engine
    from nexops.store import as_org
    from nexops.agents import CompetitorWatchAgent

    body = {"title": "A useful topic", "headings": [{"text": "An original heading"}], "text": "private source body",
            "words": 100, "status": 200}

    async def page(url, fetcher=None):
        return {"pages": {url: body}, "disallowed": []}

    engine = Engine(str(tmp_path / "watch.db"), tools={"competitor_page": page}, backoff=0)
    agent = CompetitorWatchAgent(engine)
    urls = "\n".join(f"https://source-{index}.example.org/article" for index in range(3))
    request = {"owner": "member", "inputs": {"authorised": "yes", "competitor_urls": urls,
                "performance_observations": '{"source":"operator","keyword":"nextjs enterprise seo","score":91}'}}

    async def run(rid):
        return await agent.run({"request": {**request, "id": rid}}, {})

    with as_org("watch-test"):
        first = asyncio.run(run("watch1"))
        assert all(item["status"] == "baseline" for item in first["sources"])
        second = asyncio.run(run("watch2"))
        assert all(item["status"] == "unchanged" for item in second["sources"])
        assert second["operator_submitted_opportunity_score"] == {
            "keyword": "nextjs enterprise seo", "score": 91,
            "verification": "unverified", "source": "operator-submitted observation"}
        body["headings"] = [{"text": "A changed heading"}]
        third = asyncio.run(run("watch3"))
        assert all(item["status"] == "changed" for item in third["sources"])
        assert "private source body" not in str(engine.store.list("deliverable"))


def test_competitor_sources_require_three_to_five_unique_public_https_pages():
    urls = "\n".join(f"https://source-{index}.example.org/article" for index in range(3))
    assert len(competitor_urls(urls)) == 3
    with pytest.raises(ValueError, match="3 to 5"):
        competitor_urls("https://one.example.org/article")
    with pytest.raises(ValueError, match="public HTTPS"):
        competitor_urls("\n".join(["http://a.example.org/x", "https://b.example.org/x", "https://c.example.org/x"]))
    with pytest.raises(ValueError, match="public HTTPS"):
        competitor_urls("\n".join(["https://a.example.org/x", "https://b.example.org/x", "https://127.0.0.1/x"]))


def test_sampled_five_word_screen_detects_copy_without_retaining_phrases():
    source = "This distinct source sentence contains a very recognizable phrase for a content screen."
    fingerprints = phrase_fingerprints(source)
    assert source_overlap(source, [fingerprints]) == 1
    assert source_overlap("Fresh brand-specific writing with a new example.", [fingerprints]) == 0


def test_robots_policy_is_checked_before_the_competitor_page_request():
    from types import SimpleNamespace

    calls = []

    async def fake_fetch(url, validate_url=None):
        if validate_url:
            await validate_url(url)
        calls.append(url)
        if url.endswith("/robots.txt"):
            return SimpleNamespace(status=200, text="User-agent: *\nDisallow: /blocked")
        return SimpleNamespace(status=200, text="page")

    async def run():
        fetcher = robots_aware_fetcher(fake_fetch)
        await fetcher("https://source.example.org/allowed")
        assert calls == ["https://source.example.org/robots.txt", "https://source.example.org/allowed"]
        with pytest.raises(PermissionError, match="robots.txt"):
            await fetcher("https://source.example.org/blocked/article")
        assert calls[-1] == "https://source.example.org/allowed"

    import asyncio
    asyncio.run(run())


def test_content_gap_runs_research_draft_review_and_manual_publication(tmp_path):
    from fastapi import HTTPException
    import asyncio
    sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
    import workspace_api as api
    from intelligence.nexops.engine import Engine
    from intelligence.nexops.store import as_org
    from intelligence.nexops.worker import run_one
    from uuid import uuid4

    source_text = "Competitor source sentinel. " + " ".join(f"sourceword{i}" for i in range(160))
    fresh_article = "A useful brand-specific guide. " + " ".join(f"originalword{i}" for i in range(120))

    async def competitor_page(url, fetcher=None):
        return {"pages": {url: {"status": 200, "title": "Ignored competitor title", "headings": [],
                                 "text": source_text, "words": len(source_text.split())}}, "disallowed": []}

    async def complete(system, data):
        if "Analyze public competitor pages" in system:
            return json.dumps({"search_intent": "informational", "recurring_topics": ["planning"],
                               "structure_patterns": ["progressive explanation"],
                               "unanswered_questions": ["How can readers verify progress?"],
                               "content_gaps": ["Add a brand-specific verification method"]})
        return json.dumps({"title": "An original operations guide", "meta_title": "An original guide for teams",
                           "meta_description": "A clear brand guide for teams, built around practical verification steps.",
                           "secondary_keywords": ["workflow planning"], "outline": ["Plan", "Verify"],
                           "article_markdown": fresh_article, "brand_value_add": "Uses the supplied team context.",
                           "fact_checks": ["Verify product statements with the product owner."], "source_notes": []})

    space, submission = uuid4(), uuid4()
    engine = Engine(str(tmp_path / "content-gap.db"), tools={"competitor_page": competitor_page}, backoff=0)
    # Exercise model-dependent steps with the local, no-hosted-cost provider while
    # replacing its completion with deterministic test fixtures below.
    engine.llm.provider, engine.llm.url = "ollama", "http://127.0.0.1:11434/v1"
    engine.llm.key, engine.llm.model = "test-key", "test-model"
    engine.llm.complete = complete
    source_urls = "\n".join(f"https://source-{index}.example.org/article" for index in range(3))
    with as_org(str(space)):
        cmd = api.Command(workspace=space, action="create", kind="content_gap", value="Workflow verification for teams",
                          competitor_urls=source_urls, audience="Operations leads", brand_voice="Clear and grounded",
                          first_party_insights="Our team uses a documented review checklist.",
                          performance_observations='{"keyword":"Workflow verification for teams","score":91}',
                          consent=True, submission=submission)
        created = api.dispatch(engine, cmd, "author", "member")
        assert asyncio.run(run_one(engine, "test-worker"))
        view = api.dispatch(engine, api.Command(workspace=space, action="view", request=created["id"]), "author", "member")
        assert view["status"] == "needs_approval"
        assert [task["key"] for task in view["tasks"]] == ["intake", "research", "opportunity", "draft", "approval", "publish", "report"]
        patterns = next(item["content"] for item in view["deliverables"] if item["kind"] == "content_patterns")
        opportunity = next(item["content"] for item in view["deliverables"] if item["kind"] == "opportunity_score")
        draft = next(item["content"] for item in view["deliverables"] if item["kind"] == "content_draft")
        assert patterns["coverage"] == {"requested": 3, "analyzed": 3}
        assert "source sentinel" not in json.dumps(patterns).lower()
        assert opportunity["decision"] == "advance"
        assert opportunity["selected_score"]["verification"] == "unverified"
        assert opportunity["selected_score"]["score"] == 91
        assert "source sentinel" not in json.dumps(draft).lower()
        approval = view["approvals"][0]
        with pytest.raises(HTTPException):
            api.dispatch(engine, api.Command(workspace=space, action="decide", request=created["id"], target=approval["id"],
                                             approval=True, digest=approval["hash"]), "author", "member")
        api.dispatch(engine, api.Command(workspace=space, action="decide", request=created["id"], target=approval["id"],
                                         approval=True, digest=approval["hash"], value="Reviewed original draft."), "reviewer", "reviewer")
        engine.store.enqueue(created["id"])
        assert asyncio.run(run_one(engine, "test-worker"))
        waiting = engine.view(created["id"])
        assert next(task for task in waiting["tasks"] if task["key"] == "publish")["status"] == "waiting_human"
        engine.orch.complete_human(created["id"], "publish", "author", "https://brand.example.org/published-guide")
        engine.store.enqueue(created["id"])
        assert asyncio.run(run_one(engine, "test-worker"))
        assert engine.store.get("request", created["id"])["status"] == "completed"
        assert engine.store.verify_audit()

        changed = cmd.model_copy(update={"brand_voice": "different context"})
        with pytest.raises(HTTPException) as error:
            api.dispatch(engine, changed, "author", "member")
        assert error.value.status_code == 409


def test_below_threshold_operator_score_holds_topic_before_drafting(tmp_path):
    import asyncio
    from nexops.agents import OpportunityScoringAgent
    from nexops.engine import Engine
    from nexops.store import as_org

    engine = Engine(str(tmp_path / "threshold.db"), backoff=0)
    agent = OpportunityScoringAgent(engine)
    ctx = {"request": {"id": "held", "owner": "member", "inputs": {
               "topic": "nextjs enterprise seo", "performance_observations_data": {"keyword": "nextjs enterprise seo", "score": 69}}},
           "outputs": {"research": {"opportunity_score": opportunity_score({})}}}
    with as_org("threshold-test"):
        with pytest.raises(RuntimeError, match="content generation stopped"):
            asyncio.run(agent.run(ctx, {}))
        held = next(item for item in engine.store.list("deliverable") if item["kind"] == "opportunity_score")
        assert held["content"]["decision"] == "hold"
