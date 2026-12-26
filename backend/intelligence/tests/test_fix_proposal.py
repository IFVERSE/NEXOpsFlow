import pytest

from nexops.seo import fix_proposal, public_scan


def _fake(status):
    async def run(url):
        return {"summary": {"pages": [{"status": status}]}, "files": {"robots.txt": ("text/plain", "ok\n")}}
    return run


def test_writes_files_under_the_scanned_host(monkeypatch, tmp_path):
    monkeypatch.setattr(public_scan, "run_public_crawl", _fake(200))
    target = fix_proposal.write_proposal("https://example.com/a", tmp_path)
    assert (target / "robots.txt").read_text() == "ok\n" and target.name == "example.com"


def test_unreachable_site_writes_nothing(monkeypatch, tmp_path):
    monkeypatch.setattr(public_scan, "run_public_crawl", _fake(503))
    with pytest.raises(RuntimeError):
        fix_proposal.write_proposal("https://example.com", tmp_path)
    assert not list(tmp_path.iterdir())
