from fastapi.testclient import TestClient
from search_service import app, MAX_BYTES


def test_analysis(monkeypatch):
    client = TestClient(app)
    key = "a" * 32
    path = "/v1/search-analysis"
    headers = {"Authorization": "Bearer " + key, "Content-Type": "text/csv"}
    monkeypatch.delenv("NEXOPS_ANALYSIS_KEY", raising=False)
    assert client.post(path).status_code == 503
    monkeypatch.setenv("NEXOPS_ANALYSIS_KEY", key)
    assert client.post(path).status_code == 401
    assert client.post(path, headers=headers, content=b"a" * (MAX_BYTES + 1)).status_code == 413
    columns = "Top queries,Page,Clicks,Impressions,Position\n"
    for row in ["", "x,/,,5,3", "x,/,3,1,1", "x,/,1,5,nan", "x,/,1,5,-1"]:
        assert client.post(path, headers=headers, content=columns + row).status_code == 422
    result = client.post(path, headers=headers, content=columns +
                         "exam prep,/a,5,500,6\nexam prep,/b,2,500,8").json()
    assert result["totals"] == {"impressions": 1000, "clicks": 7}
    assert result["opportunities"][0]["position"] == 7
    assert result["cannibalisation"][0]["pages"] == ["/a", "/b"]


def test_bundle_analysis(tmp_path, monkeypatch):
    import io
    import zipfile

    client = TestClient(app)
    key = "b" * 32
    monkeypatch.setenv("NEXOPS_ANALYSIS_KEY", key)
    content = io.BytesIO()
    with zipfile.ZipFile(content, "w", zipfile.ZIP_DEFLATED) as archive:
        archive.writestr("performance/Performance on Search/Queries.csv",
                         "Top queries,Clicks,Impressions,CTR,Position\nexam cbt,2,100,2%,6\n")
        archive.writestr("performance/Performance on Search/Pages.csv",
                         "Top pages,Clicks,Impressions,CTR,Position\nhttps://www.examtice.com/exams/a,2,100,2%,6\n")
        archive.writestr("performance/Performance on Search/Chart.csv",
                         "Date,Clicks,Impressions,CTR,Position\n2026-12-01,2,40,5%,6\n2026-12-02,3,60,5%,7\n")
        archive.writestr("ai/Performance on Search Generative AI Features/Pages.csv",
                         "Top pages,Last 7 days Clicks,Previous 7 days Clicks,Last 7 days Impressions,Previous 7 days Impressions,Last 7 days CTR\nhttps://examtice.com/exams/a,5,4,100,80,5%\n")
        archive.writestr("crawl/Crawl stats/Response table.csv",
                         "Response,Total requests ratio\nOK (200),0.835\nNot found (404),0.0614\n")
        archive.writestr("crawl/Crawl stats/Hosts table.csv",
                         "Host,Crawl requests,Status\nwww.examtice.com,120,No problems\n")
        archive.writestr("crawl/Crawl stats/Summary crawl stats chart.csv",
                         "Date,Total crawl requests,Total download size (Bytes),Average response time (ms)\n2026-12-01,60,1024,200\n2026-12-02,80,2048,300\n")
        archive.writestr("sitemap.xml", "<urlset><url><loc>https://examtice.com/exams/a</loc></url></urlset>")
    headers = {"Authorization": "Bearer " + key, "Content-Type": "application/zip"}
    path = "/v1/search-analysis/bundle"
    assert client.post(path, headers={**headers, "Content-Type": "text/csv"}, content=content.getvalue()).status_code == 415
    response = client.post(path, headers=headers, content=content.getvalue())
    assert response.status_code == 200, response.text
    assert client.post("/v1/search-analysis", headers=headers, content=content.getvalue()).status_code == 200
    result = response.json()
    assert result["performance"]["query_rows"] == 1
    assert result["performance"]["striking_distance_queries"][0]["value"] == "exam cbt"
    assert result["performance"]["property_totals"] == {"clicks": 5, "impressions": 100, "ctr": 0.05, "chart_days": 2}
    assert result["sitemap"]["striking_distance_pages_missing"] == []
    assert result["technical"]["crawl_distributions"]["response"]["OK (200)"] == 0.835
    assert result["technical"]["crawl_requests_by_host"]["www.examtice.com"] == 120
    assert result["technical"]["crawl_summary"]["total_requests"] == 140
    assert result["generative_search"]["scope"] == "filtered export; not property-wide"
    assert result["generative_search"]["last_7_days_impressions"] == 100
    assert result["evidence_label"] == "Uploaded Search Console exports; not live-verified"


def test_bundle_rejects_unsafe_archive_path():
    import io
    import zipfile
    from nexops.seo.gsc_bundle import analyze_bundle

    content = io.BytesIO()
    with zipfile.ZipFile(content, "w") as archive:
        archive.writestr("../queries.csv", "data")
    try:
        analyze_bundle(content.getvalue())
    except ValueError as error:
        assert "unsafe archive path" in str(error)
    else:
        raise AssertionError("unsafe ZIP path should be rejected")
