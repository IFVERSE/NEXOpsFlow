# Examtice sitemap review

**Review date:** 2026-12-15  
**Scope:** Examtice production sitemap and robots response, compared with the Examtice files staged in this repository. NEXOpsFlow's own crawler policy is noted separately.  
**Production changes:** None. This review used read-only public HTTP requests.  
**Source changes:** This report only; sitemap, robots, application, and deployment files were not changed.

## Summary

The staged sitemap is well-formed and exactly matches its local Next.js sitemap generator, but it is not a current copy of the production URL inventory. The staged pair contains 45 URLs; the live sitemap contains 99. The staged inventory includes 32 URLs not present in the live list, while the live list has 86 URLs not present in staging. Thirteen URLs are shared.

The live sitemap is valid XML, uses HTTPS and the `www.examtice.com` host, and has no exact duplicate URLs. The production robots response references the live sitemap and permits ordinary crawlers. A complete configured CLI sitemap check returned no sitemap-specific findings for the 99 listed URLs. A broader static-HTML audit found substantial metadata and crawl-coverage concerns that need confirmation against the rendered site and its source repository.

**Verdict: needs senior review before the staged sitemap is treated as a production-ready handoff.** There is not enough evidence in this repository to safely rewrite the live inventory or decide which query variants should be indexable.

## Evidence

| Check | Result | Evidence |
| --- | --- | --- |
| Staged XML | Valid `urlset`; 45 URLs; zero exact duplicates; all entries are absolute HTTPS URLs on `www.examtice.com`; no query strings or fragments; valid `YYYY-MM-DD` `lastmod` values | Read-only XML parse of `staging/examtice/sitemap.xml` |
| Local generator consistency | The 45 route entries in `staging/examtice/app/sitemap.ts` exactly match the 45 staged XML locations | Route list comparison |
| Live sitemap response | HTTP 200; `application/xml`; valid `urlset`; 99 locations; zero exact duplicates | Read-only fetch of `https://www.examtice.com/sitemap.xml` |
| Live URL format | All 99 use HTTPS and `www.examtice.com`; 47 include a query string; zero include fragments; `lastmod` values parse and none are future-dated | Parsed live sitemap |
| Inventory drift | 13 shared URLs; 32 staged URLs absent from live; 86 live URLs absent from staging | Exact location-set comparison |
| Live sitemap CLI validation | Complete; 99 URLs checked; zero sitemap findings; exit code 0 | `.\.venv\Scripts\nexops-seo.exe --format json --output .nexops/seo/milestone-1-examtice --timeout 180 validate sitemap` |
| Full configured audit | Complete; 99 URLs checked; exit code 0 under the configured balanced gate | `.\.venv\Scripts\nexops-seo.exe --format table --output .nexops/seo/examtice-full-audit --timeout 180 audit run` |
| Production robots | Fetch succeeded; one sitemap directive points at the live sitemap. The ordinary `User-agent: *` group allows `/`; Cloudflare-managed rules disallow a set of named AI/training crawlers. | Read-only fetch of `https://www.examtice.com/robots.txt` |
| Route sample | Eight representative routes were reachable; static metadata check found missing H1s on all eight, missing canonicals on five, and duplicate title/description signals on the two sampled query variants | `validate metadata --routes` read-only CLI run; query values omitted here |

The full configured audit reported these static-HTML findings:

| Finding | Affected sitemap URLs |
| --- | ---: |
| Missing or multiple H1 | 99 |
| Missing canonical | 58 |
| Orphaned from the crawl's observed internal links | 98 |
| Duplicate title | 17 |
| Duplicate description | 17 |
| Thin content under the CLI's static-HTML heuristic | 99 |
| Short or long title | 31 |

The full audit did not report broken HTTP destinations, redirects, blocked sitemap entries, malformed XML, or invalid/deprecated structured data. The CLI parses static HTML; it does not render JavaScript. Its H1, thin-content, canonical, and orphan findings need a browser-rendered check and review in the actual Examtice source before they are treated as confirmed page defects. The route sample confirms that at least some of the canonical and repeated-metadata findings appear in the fetched HTML.

## Inventory comparison examples

Examples of staged short routes absent from the live sitemap include `/exams/waec`, `/exams/neco-ssce`, and `/exams/ielts`. The live inventory instead includes descriptive routes such as `/exams/west-africa-examination-council-waec`, `/exams/national-examination-council-neco-ssce`, and `/exams/british-council-ielts`.

The live sitemap also includes policy pages and many `/practice/test/...` URLs. Forty-seven entries have query strings; several practice paths occur with multiple distinct query values. A sampled pair shared title and description metadata and lacked a canonical in the fetched HTML. The values may select distinct test content, so do not strip them or replace them with clean paths until the Examtice developer confirms the page data model and canonical policy.

## Robots and site-boundary notes

Production Examtice `robots.txt` is Cloudflare-managed and includes content signals plus crawler-specific exclusions. It allows the ordinary wildcard crawler and declares the sitemap. The staged generator at `staging/examtice/app/robots.ts` contains a shorter, different exclusion list. Reconcile this source only with the Examtice owner and Cloudflare configuration; replacing the generated response could remove managed crawler policy.

NEXOpsFlow has a separate `app/robots.ts` that disallows `/` and does not declare a sitemap. That policy blocks crawling of its public landing page as well as its protected application routes. Whether this is intentional is a NEXOpsFlow product decision; it must not be “fixed” by copying Examtice's policy.

## Recommended corrections for senior developer review

1. Confirm the Examtice production source repository and sitemap generator. Regenerate staging from that source instead of hand-copying the 99 live locations.
2. Decide, per practice-test page family, whether query variants represent separate indexable pages. If a variant is not independently indexable, use the approved canonical target and exclude it from the sitemap. If it is distinct, provide stable crawlable route identifiers, unique rendered titles/descriptions, and an appropriate canonical.
3. Resolve the 32 staged-only URLs. Confirm whether each is intentionally retired, redirected, or still canonical before removing or restoring it. The current CLI sample indicates several return page HTML without a canonical, so absence from the sitemap alone does not establish a redirect.
4. Compare rendered browser metadata against the static CLI report. Confirm H1s, canonicals, title/description uniqueness, and crawlable internal links in the live application source.
5. Reconcile `staging/examtice/app/robots.ts` with Cloudflare's managed rules without dropping crawler content signals or the sitemap directive.
6. Add a release check that compares the generated sitemap with its exported artifact and rejects duplicate, non-HTTPS, wrong-host, or query-bearing URLs unless a reviewed exception explicitly allows them.

## Files and release state

- **Original files reviewed:** `staging/examtice/sitemap.xml`, `staging/examtice/app/sitemap.ts`, `staging/examtice/app/robots.ts`, `app/robots.ts`, `nexops-seo.yaml`, and the existing SEO CLI.
- **Modified application/SEO files:** None.
- **New file:** This report.
- **Local audit artifacts:** `.nexops/seo/milestone-1-examtice/`, `.nexops/seo/examtice-route-check/`, and `.nexops/seo/examtice-full-audit/` (gitignored).
- **Approval, export, GitHub PR, push, or deployment:** None performed or inferred.

## Senior developer review request

Technical SEO review completed. The staged sitemap and robots source, production sitemap, and sampled live HTML metadata have been analyzed. Findings and proposed corrections are ready for Senior Developer review. Please confirm the Examtice source repository, canonical policy for practice-test query variants, disposition of the staged-only routes, and the intended Cloudflare-managed robots rules before approving sitemap or robots modifications.

No production changes should be pushed or deployed until those decisions are approved and the resulting diff has been reviewed.
