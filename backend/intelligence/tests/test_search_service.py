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
