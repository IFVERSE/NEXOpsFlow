import seo_checks as checks


def test_robots_preserve_exclusions():
    source = "User-agent: *\nSitemap: " + checks.ROOT + "sitemap.xml\n"
    live = source + "Disallow: /auth/\n"
    assert not checks.check(source, live, True)["ready"]
    assert checks.check(live, live, True)["ready"]


def test_sitemap_destinations(monkeypatch):
    requests = []
    def page(url, headers):
        requests.append(url)
        return '<title>Exam</title><link rel="canonical" href="' + url + '">'
    monkeypatch.setattr(checks, "request", page)
    url = checks.ROOT + "practice/test/waec?class=general"
    xml = '<urlset xmlns="' + checks.NS[1:-1] + '"><url><loc>' + url + '</loc></url></urlset>'
    assert checks.check(xml, xml, False)["ready"]
    for bad in ["https://example.org/", checks.ROOT + "auth/", url + "%20"]:
        assert not checks.check(xml.replace(url, bad), xml, False)["ready"]
    assert requests == [url]
