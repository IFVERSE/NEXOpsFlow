# NEXOpsFlow SEO CLI

Run commands at the repository root in a Python 3.11+ virtual environment. The CLI uses Click and the existing Python SEO modules. It does not require Next.js, worker credentials, Groq or database access.

```powershell
python -m pip install -e backend/intelligence
nexops-seo --help
nexops-seo version
nexops-seo doctor
nexops-seo config validate --config nexops-seo.yaml
nexops-seo validate metadata --routes /,/exams/waec --format html --output .nexops/seo/review
nexops-seo audit report --input .nexops/seo/review/report.json --format table
```

On the existing Windows development environment invoke `.nexops/intelligence/Scripts/nexops-seo.exe` directly or activate that virtual environment. Keep reports in the ignored `.nexops/` directory. Use a unique output directory per build.

## Supported commands

| Command | Scope |
| --- | --- |
| `doctor`, `config validate` | Offline engine import and configuration checks. No remote account or worker health assertion. |
| `audit run`, `ci run` | Run the enabled checks and quality gate. CI uses the same command adapter. |
| `audit report --input FILE` | Render an existing JSON artifact offline and preserve its gate result. |
| `audit compare --input FILE --baseline FILE` | Compare a completed run with a passing, same-scope reference using the engine's finding comparison. |
| `validate sitemap` | Parse the declared or default sitemap, check XML structure and fetch listed destinations. Routes restrict HTTP checks. |
| `validate robots` | Check availability and the engine crawler's permission for the homepage or selected routes. |
| `validate metadata` | Check titles, descriptions, headings and canonicals in server HTML. |
| `validate structured-data` | Detect malformed JSON-LD and engine-listed deprecated schema types. |
| `check indexability` | Evaluate robots restrictions, noindex directives and canonicals. No Google indexing claim. |
| `check links` | Check same-origin destinations. A scoped run follows links one hop from its seeds. |
| `check performance` | Request mobile PageSpeed field metrics for the homepage or named query-free URLs. Missing metrics return 6. |

The adapters call `nexops.seo.crawler`, `net.fetch`, `diagnostics.diagnose`, `diagnostics.compare` and `pagespeed.pagespeed`. They use static HTML. Browser rendering, Open Graph checks, full Schema.org validation, asynchronous audit status, release guards, planner, GSC, publishing and MCP commands are outside this CLI. The existing hosted review process remains the approval path.

## Configuration and flags

Use the root `nexops-seo.yaml` as a template. TOML with the same keys is accepted via `--config`. For example, set `project.staging_url` to `"${STAGING_ORIGIN}"` and export that environment variable before launching. No dotenv files are loaded. Missing variables, duplicate keys, YAML aliases, unknown fields and invalid types fail validation. Keep secrets out of configuration, paths and route parameters. PageSpeed can read `PAGESPEED_API_KEY` from the environment.

Place options before the command or after the last subcommand. Command flags override file values. Origins must use HTTPS and match an exact entry in `project.allowed_domains`. No credentials, wildcard hosts or custom ports are allowed. The network adapter rechecks the allowlist on redirects, uses the engine's pinned public DNS resolution and refuses private-network and proxy overrides.

- `--target` selects an allowed origin. Use `--target staging` to select the configured staging URL. `--staging-target` overrides that URL without changing production selection.
- `--routes` accepts repeated or comma-separated paths starting with a single slash. Unscoped crawls use `seo.max_pages` (default 250). A route audit also reads the root and robots file. Explicit validation commands select their own check group.
- `--timeout` sets the async audit deadline in seconds (default 120). `--no-cache` disables per-run response reuse. There is no shared cache.
- `--format table|json|html` controls presentation. `--output DIR` defaults to `.nexops/seo/<command-subcommand>`. Audits always write `report.json` before returning 1, even with `--quiet`. Table and HTML formats add a second file. `--verbose` sends progress to stderr. Quiet and verbose are mutually exclusive.
- `--fail-on` accepts comma-separated or repeated exact levels. Error maps to high, warning to medium and info to low. Balanced policy also checks numeric thresholds and new findings. Strict policy gates every finding. Advisory policy records quality issues without failing a complete run. Operational failures always retain their own exit codes.
- `--baseline FILE` explicitly enables comparison. Keep a passing JSON file outside the current output directory. Baselines are never promoted automatically. The selected groups, target and routes must match. Missing prior coverage returns 6. Query strings are hashed in reports.
- `seo.audit.performance` defaults to false because PageSpeed sends URLs to Google. Use `check performance` for a deliberate request. The release_guard section and CI orchestration settings generate_report and compare_baseline are validated for compatibility. They do not schedule jobs, select a baseline or suppress mandatory artifacts.

## Exit codes

| Code | Meaning |
| --- | --- |
| 0 | Execution completed and the configured gate passed |
| 1 | Quality or regression gate failed, with saved evidence |
| 2 | Invalid arguments, configuration, artifact or output location |
| 3 | Engine execution failure |
| 4 | Access or permission denied |
| 5 | External service or network failure |
| 6 | Timeout, incomplete coverage, truncated data or missing metrics |

Run the isolated suite with `python -m pytest backend/intelligence/tests/test_seo_cli.py` after installing the CLI and pytest. It uses local fixtures and requires no real service credentials.
