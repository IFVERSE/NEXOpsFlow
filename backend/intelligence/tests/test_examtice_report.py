import csv
import importlib.util
from pathlib import Path

REPORT_SCRIPT = Path(__file__).resolve().parents[1] / 'examtice_report.py'
SPEC = importlib.util.spec_from_file_location('examtice_report', REPORT_SCRIPT)
REPORT_MODULE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(REPORT_MODULE)
build_report = REPORT_MODULE.build_report


def write_csv(root, name, headers, rows):
    with (root / name).open("w", encoding="utf-8", newline="") as stream:
        writer = csv.writer(stream)
        writer.writerow(headers)
        writer.writerows(rows)


def test_report_keeps_incompatible_search_console_totals_separate(tmp_path):
    write_csv(tmp_path, "Queries.csv", ["Top queries", "Clicks", "Impressions", "CTR", "Position"],
              [["jamb past questions", "1", "100", "1%", "5.5"]])
    write_csv(tmp_path, "Pages.csv", ["Top pages", "Clicks", "Impressions", "CTR", "Position"],
              [["https://www.examtice.com/exams/example", "2", "120", "1.67%", "4.8"]])
    write_csv(tmp_path, "Devices.csv", ["Device", "Clicks", "Impressions", "CTR", "Position"],
              [["Mobile", "3", "200", "1.5%", "8"]])
    write_csv(tmp_path, "Countries.csv", ["Country", "Clicks", "Impressions", "CTR", "Position"], [])
    write_csv(tmp_path, "Metadata.csv", ["Property", "Value"], [["Device", "Mobile"]])
    write_csv(tmp_path, "Filters.csv", ["Filter", "Value"], [["Date", "Last 7 days"]])
    write_csv(tmp_path, "Chart.csv", ["Date", "Poor", "Need improvement", "Good"],
              [["2026-12-17", "218", "0", "0"]])
    write_csv(tmp_path, "examtice.com-Top target pages-2026-12-18.csv", ["Target page", "Internal links"], [])

    report = build_report(tmp_path)

    assert report["performance"]["sitewide_proxy"]["clicks"] == 3
    assert report["performance"]["query_total_gap_to_devices"] == {"clicks": 2, "impressions": 100}
    assert report["technical"]["backlinks"]["status"] == "Data unavailable"
    assert report["alerts"][0]["evidence"]["chart_latest"]["Poor"] == "218"


def test_alert_page_keeps_apex_and_www_evidence_distinct(tmp_path):
    write_csv(tmp_path, "Queries.csv", ["Top queries", "Clicks", "Impressions", "CTR", "Position"],
              [["exam readiness test", "1", "30", "3.33%", "8"]])
    write_csv(tmp_path, "Pages.csv", ["Top pages", "Clicks", "Impressions", "CTR", "Position"], [
        ["https://www.examtice.com/exams/6a03134b46e9a202c00bd473", "3", "84", "3.57%", "5.96"],
        ["https://examtice.com/exams/6a03134b46e9a202c00bd473", "0", "4", "0%", "2.5"],
    ])
    write_csv(tmp_path, "Devices.csv", ["Device", "Clicks", "Impressions", "CTR", "Position"],
              [["Mobile", "3", "100", "3%", "6"]])
    write_csv(tmp_path, "Countries.csv", ["Country", "Clicks", "Impressions", "CTR", "Position"], [])
    write_csv(tmp_path, "Metadata.csv", ["Property", "Value"], [["Device", "Mobile"]])
    write_csv(tmp_path, "Filters.csv", ["Filter", "Value"], [["Date", "Last 7 days"]])
    write_csv(tmp_path, "Chart.csv", ["Date", "Poor", "Need improvement", "Good"], [])
    write_csv(tmp_path, "examtice.com-Top target pages-2026-12-18.csv", ["Target page", "Internal links"], [])

    alert = build_report(tmp_path)["alerts"][1]

    assert [(row["value"].split("//", 1)[1].split("/", 1)[0], row["clicks"], row["impressions"])
            for row in alert["gsc_rows"]] == [("www.examtice.com", 3.0, 84.0), ("examtice.com", 0.0, 4.0)]
    assert "comparison period" in alert["comparison"]
