import io
import zipfile

import pytest

from nexops.seo.gsc_bundle import analyze_bundle
from nexops.seo.keywords import analyse, parse_csv


def _bundle(files):
    output = io.BytesIO()
    with zipfile.ZipFile(output, "w", zipfile.ZIP_DEFLATED) as archive:
        for name, content in files.items():
            archive.writestr(name, content)
    return output.getvalue()


def test_bundle_detects_root_exports_by_headers_and_keeps_sources_separate():
    queries = "Top queries,Clicks,Impressions,CTR,Position\nalpha,2,100,2%,5\n" + \
              ("x" * 257) + ",1,10,10%,8\n"
    files = {
        "Queries.csv": queries,
        "Filters.csv": "Filter,Value\nSearch type,Discover\nDate,Last 7 days\n",
        "Critical issues.csv": "Reason,Source,Validation,Pages\nDuplicate without user-selected canonical,Website,Not Started,5\n",
        "Metadata.csv": "Property,Value\nIssue,Blocked by robots.txt\n",
        "Table.csv": "URL,Last crawled\nhttps://www.examtice.com/dashboard/a,2026-12-20\nhttps://dev.examtice.com/dashboard/b,2026-12-20\n",
        "Latest links.csv": "Linking page,Last crawled\nhttps://source.example/a,2026-12-21\nhttps://source.example/b,2026-12-22\n",
        "Top target pages.csv": "Target page,Internal links\nhttps://dev.examtice.com/a,162\nhttps://examtice.com/a,35\n",
        "Countries.csv": "Country,Clicks,Impressions,CTR\n",
    }
    result = analyze_bundle(_bundle(files))
    assert result["performance"]["query_rows"] == 1
    assert result["performance"]["excluded_long_queries"] == 1
    assert result["performance"]["query_totals"]["impressions"] == 100
    assert result["filters"] == {"Search type": "Discover", "Date": "Last 7 days"}
    assert result["technical"]["coverage_issue_counts"]["Duplicate without user-selected canonical"] == 5
    assert result["technical"]["index_issue"] == "Blocked by robots.txt"
    assert result["technical"]["indexing_examples_by_host"] == {"www.examtice.com": 1, "dev.examtice.com": 1}
    assert result["technical"]["latest_linking_pages"] == 2
    assert result["technical"]["internal_link_targets_by_host"] == {"dev.examtice.com": 162, "examtice.com": 35}
    assert result["empty_exports"] == ["countries.csv"]
    assert "discover" in result["scope_note"].lower() or result["filters"]["Search type"] == "Discover"


def test_query_analyzer_excludes_overlong_rows_consistently():
    long_query = "q" * 257
    content = f"Top queries,Clicks,Impressions,Position\nshort query,2,100,5\n{long_query},1,10,8\n"
    rows = parse_csv(content)
    result = analyse(rows, fitted={"impressions": {5: 100}, "ctr": {5: 0.05}})
    assert result["queries"] == 1
    assert result["excluded_long_queries"] == 1
    assert result["totals"] == {"clicks": 2, "impressions": 100}


@pytest.mark.parametrize("row", ["x,2,1,3", "x,1,5,nan", "x,-1,5,3"])
def test_query_parser_rejects_inconsistent_or_nonfinite_metrics(row):
    with pytest.raises(ValueError):
        parse_csv("Top queries,Clicks,Impressions,Position\n" + row + "\n")
