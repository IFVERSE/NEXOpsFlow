"""Print an aggregate GSC bundle report without saving export contents."""
from __future__ import annotations

import argparse
import json
from pathlib import Path

from nexops.seo.gsc_bundle import analyze_bundle


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("bundle", type=Path, help="ZIP preserving the GSC export directory names")
    args = parser.parse_args()
    try:
        report = analyze_bundle(args.bundle.read_bytes())
    except (OSError, ValueError) as error:
        parser.error(str(error))
    print(json.dumps(report, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
