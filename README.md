# Examtice SEO implementation guide

**NEXOPS FLOW · Production integration · Next.js App Router**

This guide tells the supervisor what to add to the actual Examtice app, how to verify the release, and how to turn organic search visits into practice starts, registrations and confirmed subscriptions.

[Interactive preview](https://examtice-seo-preview-8c508bc4c1b541.vercel.app/#handoff) · [Implementation report](IMPLEMENTATION-REPORT.md) · [Route inventory](route-inventory.csv)

## Start here

| Action | Open | Result |
| --- | --- | --- |
| Review the evidence | [December 4 baseline](examtice_audit.csv) and [December 7 re-audit](audits/2026-12-07-production.csv) | Confirm the issue and the affected URL before changing production. |
| Copy or merge production helpers | [File-to-destination map](#production-files) | Work in the Examtice app repository. Use its existing catalogue and App Router structure. |
| Apply the immediate fixes | [Production fixes](#production-fixes-for-robotstxt-and-soft-404s) | Publish the sitemap directive and return a 404 for confirmed missing exams. Verify the existing 301. |
| Stage the JAMB pilot | [JAMB pilot](#implement-the-jamb-pilot-in-staging) and [release checklist](#release-checklist) | Confirm signed-out HTML, redirects, sitemap, mobile behavior and event tracking before release. |
| Release and monitor | [Deployment and rollback](#deployment-and-rollback) and [Search Console](#search-console) | Retest the public responses through Cloudflare and track discovery and conversions. |

The `nextjs/` folder contains the files to copy selectively. Run `scripts/` and `verify-seo.ps1` from this checkout to verify staging or production. The `app/` folder and Vercel configuration belong to the handoff preview.

> [!IMPORTANT]
> The work in this repository includes a tested preview and production integration files. App-level fixes require the actual Examtice repository, a verified catalog and a staging release. The preview uses `noindex`.

| Audit baseline on 4 December 2026 | Result |
| --- | --- |
| Production sitemap | HTTP 200 XML with 17 URLs matching the package |
| Public sitemap pages | All 17 returned HTTP 200. The audit saw no canonical, H1 or meaningful body copy in initial HTML. The inventory contained 109 routes. |
| Production crawler instructions | Cloudflare's robots response lacked the sitemap directive. |
| Route handling | An apex test preserved its path and query in a 301. `/terms-of-use` returned 404. A confirmed audit example showed “Exam Not Found” with HTTP 200. |
| Mobile performance | Exam directory LCP was 8.01 s in one lab run. Real-user Core Web Vitals were unverified. |

[Production sitemap](https://www.examtice.com/sitemap.xml) · [Production robots response](https://www.examtice.com/robots.txt) · [Lab performance details](IMPLEMENTATION-REPORT.md#core-web-vitals-and-mobile-performance)

The signed-out re-audit on 7 December 2026 found 17 of 17 HTTP 200 responses. The auditor detected zero canonicals, H1s or body words across those responses. The sitemap still matched all 17 starter URLs. The public robots response omitted the sitemap directive, `/llms.txt` and `/terms-of-use` returned 404, and the checked missing exam returned 200 with an “Exam Not Found” title. The tested apex redirect returned 301 and preserved its path and query. The 8.01 s LCP figure remains the December 4 lab baseline. [Raw audit CSV](audits/2026-12-07-production.csv)

## Contents

- [Production files](#production-files)
- [Implementation order](#implementation-order)
- [Production fixes for robots.txt and soft 404s](#production-fixes-for-robotstxt-and-soft-404s)
- [Release checklist](#release-checklist)
- [Search Console](#search-console)
- [Organic growth and lead conversion](#organic-growth-and-lead-conversion)
- [Run the preview](#run-the-preview)

## Production files

Find the production app's existing App Router directory. Use `app/` or `src/app/` consistently. Keep `public/` at the project root.

| Source in this package | Destination in the actual app | Integration |
| --- | --- | --- |
| [examtice-seo.ts](nextjs/examtice-seo.ts) | `app/examtice-seo.ts` | Reuse the route metadata, breadcrumb and slug migration helpers. |
| [routing.ts](nextjs/routing.ts), [require-record.ts](nextjs/require-record.ts) | `app/routing.ts`, `app/require-record.ts` | Call the 301 helper from an existing Next.js Proxy for page requests. Resolve published records before streaming. |
| [Breadcrumbs.tsx](nextjs/Breadcrumbs.tsx), [schema.ts](nextjs/schema.ts) | `app/Breadcrumbs.tsx`, `app/schema.ts` | Render accessible breadcrumbs and serialize structured data from the records rendered on the page. |
| [discovery.ts](nextjs/discovery.ts) | `app/discovery.ts` | Filter an approved route snapshot, compare sitemap proposals, build an index and generate optional `llms.txt`. |
| [sitemap.ts](nextjs/sitemap.ts), [approved-sitemap.ts](nextjs/approved-sitemap.ts) | `app/sitemap.ts`, `app/approved-sitemap.ts` | Serve the reviewed route snapshot. If a production handler already exists, merge the changes there. |
| [robots.ts](nextjs/robots.ts) | `app/robots.ts` | Merge with the existing rules and verify Cloudflare's public response. |
| [analytics.ts](nextjs/analytics.ts) | `app/analytics.ts` | Validate and shape eight events for the existing consent-aware analytics integration. |
| [Release and performance scripts](scripts/), [Lighthouse CI](lighthouserc.cjs) | `scripts/`, `lighthouserc.cjs`, or run from this workspace | Check signed-out HTML, internal links and performance. |
| [llms.txt](llms.txt) | `public/llms.txt` | Optional plain-text site summary. |
| [sitemap.xml](sitemap.xml) | `public/sitemap.xml` | Static option if the team chooses to serve XML directly. Use a single sitemap implementation. |

Use the [preview app directory](app/) for the walkthrough. Wire the helpers into the **existing production pages** and keep the application's current components, routing and content sources. [Next.js sitemap convention](https://nextjs.org/docs/app/api-reference/file-conventions/metadata/sitemap)

## Implementation order

| Step | Owner | Work and acceptance check |
| --- | --- | --- |
| 1. Inspect and validate | Development | Identify the existing sitemap and robots handlers, deployment workflow and public route wrappers. Run the package verification script. |
| 2. Verify catalog and page access | Development + Content | Reconcile IDs, slugs, exam names, subjects and question years with an approved export, read-only API or production records. Confirm signed-out access and sample publishing rights. |
| 3. Establish the preferred host | Development | Keep `https://www.examtice.com` as the canonical origin. Verify HTTP 301 from the apex across representative routes with path and query preserved. Review sign-in and payment callbacks before making host changes. |
| 4. Fix page rendering and metadata | Development | Render a useful H1, overview, eligible samples and links in initial HTML. Add a unique title, description and absolute self-referencing canonical to each indexable page. |
| 5. Fix redirects and missing pages | Development | Redirect only verified equivalent replacements. Return actual 404 for confirmed missing resources and handle upstream failures separately. |
| 6. Align the sitemap and robots response | Development | Serve one valid XML sitemap with public canonical URLs. Verify the Cloudflare-served robots response includes the sitemap directive. |
| 7. Validate and release | Development + SEO | Run the app's normal build and tests. Complete the staging checks, deploy and repeat signed-out checks in production. |
| 8. Confirm discovery and measure results | SEO + Product | Confirm sitemap submission, inspect priority pages, and verify analytics from the landing page through registration and purchase. |

### Validate the starter package

Run this in the SEO package directory. The verifier checks the XML namespace, URL uniqueness, and agreement across the sitemap, inventory, robots directive and Next.js metadata route list.

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File ./verify-seo.ps1
npm run typecheck
npm run lint
npm test
npm run build
```

The existing Python audit can check public responses and export findings for review.

```powershell
python examtice_audit.py sitemap.xml --output audits/current-production-audit.csv
```

Use Node 22.18 or later for package tests. The verifier should report 17 sitemap URLs and 109 inventory routes for the starter files. Lint checks unused TypeScript declarations and JavaScript module syntax. The static build generates the preview home and not-found pages. Run the production repository's build and tests after integration.

### Apply metadata at each server entry point

For a public route with copy in the helper, merge the return value into the existing metadata as needed.

```tsx
import { publicPageMetadata } from '../examtice-seo';

export const metadata = publicPageMetadata('/exams');
```

For a dynamic route, resolve the published record on the server and call `pageMetadata(path, title, description)` from `generateMetadata`. Keep metadata in a server page or wrapper when the interactive page body uses a Client Component. Add approved sharing images where available. Preserve article authors, timestamps, images and article-specific Open Graph fields. Apply `BlogPosting`, `BreadcrumbList`, `Organization` or `WebSite` where supported by the visible content. [Next.js metadata API](https://nextjs.org/docs/app/api-reference/functions/generate-metadata) · [Google breadcrumb guidance](https://developers.google.com/search/docs/appearance/structured-data/breadcrumb)

### Implement the JAMB pilot in staging

1. In the production exam route, resolve the JAMB catalog entry on the server. For that entry, return `jambPilotMetadata(false)` from `generateMetadata` and render `jambPilotHeading` as the page's main heading. The metadata helper keeps the current ID URL canonical during the pilot.
2. Below the heading, show the verified exam overview and an approved worked question in the signed-out HTML. Link to the existing practice flow. Verify on mobile that registration can return a student to practice.
3. Inspect the signed-out response for HTTP 200, a self-referencing canonical, a single H1, and a working practice link. Confirm that the practice-start and completed-registration events fire at the appropriate steps before collecting a baseline.
4. After the team verifies the replacement slug, use `jambPilotMetadata(true)` on `/exams/jamb-utme`, activate the permanent ID redirect, and switch internal links and the sitemap in the same release. Check both URLs after release.

### Publish descriptive routes and useful links

A proposed journey is **Exam directory → JAMB UTME → Chemistry → Mole concept → Practice**. Use stable paths such as `/exams/jamb-utme/chemistry`. Add a year or topic page when it has distinct, approved content. Link priority exams from the homepage, link subjects from their exam hubs, and link related guides and topics back to appropriate practice. Use link text like **Practise JAMB UTME Chemistry** and normal `<a href>` links. Link to trusted official exam sources where they support the content. [Google’s link guidance](https://developers.google.com/search/docs/crawling-indexing/links-crawlable)

Keep current verified ID URLs until equivalent destination pages are ready. Pass approved destination paths to `seoRedirect(request, publishedPaths)` from the existing Next.js Proxy. Continue existing handling when it returns `undefined`. The legacy `examSlugRedirects` config helper yields Next.js 308 redirects. Keep the verified Cloudflare apex rule coordinated with slug redirects to avoid two hops. Switch redirects, canonicals, internal links and the sitemap in one release. Confirm equivalence and app-store links before redirecting `/terms-of-use`. Resolve exam, subject and topic records above streaming boundaries and call `requireRecord(null)` for a confirmed miss. Let upstream failures propagate to the existing error handling. [Google canonical guidance](https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls) · [Next.js notFound](https://nextjs.org/docs/app/api-reference/functions/not-found)

Keep login, account, checkout and session URLs out of the sitemap. Protect private content with authentication. For public utility pages excluded from search, use `noindex` and allow crawling so Google can see it. Use `lastmod` only for a verified, significant change to the page. [Google sitemap guidance](https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap)

## Production fixes for robots.txt and soft 404s

Apply these changes in the production Examtice repository. This workspace contains the handoff files and the verification manifest.

### Publish the sitemap directive

1. In the production repository, locate the active `app/robots.ts`, `src/app/robots.ts`, or `public/robots.txt`. If there is an existing Next.js metadata route, merge the `sitemap` field from [robots.ts](nextjs/robots.ts) into its returned object. If production uses a static file, append this line to that file while preserving its existing crawler rules.

   ```text
   Sitemap: https://www.examtice.com/sitemap.xml
   ```

2. Deploy the change and check the response from the approved origin or deployment URL, then through the public Cloudflare hostname. Expect HTTP 200 and the exact sitemap line in both places. If the origin has the line and the public response omits it, review any Cloudflare Worker, rewrite, or cache rule handling `/robots.txt`. Cloudflare's managed robots feature can prepend directives to an origin robots file served with HTTP 200. Verify the combined response while preserving the site's crawler policies. [Cloudflare robots.txt settings](https://developers.cloudflare.com/bots/additional-configurations/managed-robots-txt/)

### Return HTTP 404 for a missing exam

In the production exam page's server-rendered route, put the existing catalogue lookup before the page can stream. Import [require-record.ts](nextjs/require-record.ts) using the production project's path. The following example uses `findExamByPath` as a placeholder for the existing catalogue loader.

```tsx
export default async function ExamPage({
  params,
}: {
  params: Promise<{ exam: string }>;
}) {
  const { exam } = await params;
  const record = requireRecord(await findExamByPath(exam));
  return <ExamView exam={record} />;
}
```

Have the loader return `null` for a confirmed catalogue miss and let timeouts, permission errors, and upstream failures propagate to the app's error handling. Keep the lookup outside any Suspense boundary that can send a fallback first. Check the route and its parent segments for `loading.tsx` or Suspense boundaries. If signed-out staging still returns 200 for a confirmed miss, move the existence check above the boundary that streams first or reorganize that boundary. Apply the same check to subject and topic lookups using their parent catalogue records. A custom `not-found.tsx` can render the message, and the status is determined by whether streaming has started. [Next.js not-found status behavior](https://nextjs.org/docs/app/api-reference/file-conventions/not-found)

### Verify signed out after deployment

Run these GET requests from PowerShell. On staging, substitute the staging origin and use a confirmed missing fixture if its catalogue differs.

```powershell
$www = 'https://www.examtice.com'
curl.exe -fsS "$www/robots.txt" | Select-String -SimpleMatch "Sitemap: $www/sitemap.xml"
curl.exe -sS -o NUL -w "%{http_code}`n" "$www/sitemap.xml"
curl.exe -sS -o NUL -w "%{http_code}`n" "$www/exams/6a03134b46e9a202c00bd46e"
curl.exe -sS -o NUL -w "%{http_code}`n" "$www/exams"
curl.exe -sS -D - -o NUL 'https://examtice.com/exams?seo-check=1'
```

Expect the sitemap directive, then status codes **200**, **404**, and **200** in that order. If the audited exam ID has become a real catalogue record or an approved redirect, use another confirmed missing ID. Also check a known existing exam detail URL for HTTP 200. Keep the current apex redirect and use the last command as a regression check. Expect **301** with `Location: https://www.examtice.com/exams?seo-check=1`.

## Release checklist

Copy [the release manifest](scripts/release.production.json) for staging. Set `origin` to the signed-out staging URL, `canonicalOrigin` to the intended canonical host, and `paths` to the complete expected sitemap. Supply confirmed missing routes for exam, subject and topic, actual redirect source and destination pairs, and `privatePaths` entries with `path` and `loginPath`. Use a controlled candidate deployment with production-equivalent headers while testing indexability. Keep public preview deployments protected from indexing.

```powershell
node scripts/check-release.mjs scripts/release.staging.json
node scripts/check-release.mjs scripts/release.production.json --audit
```

Use Python 3 for XML parsing. Set `SEO_PYTHON` to the executable path when `python` is unavailable. The release runner returns a nonzero exit code for failed or pending checks. It checks an XML URL set or index, host and slug redirects, actual 404 statuses, and signed-out raw HTML. In normal mode it checks directly linked internal URLs and identifies approved pages unreachable from the homepage. Audit mode skips those extra requests. Add `evidence.mobileAndPerformance` and `evidence.analytics` to the manifest after recording the actual test results. The shared runner returns 14 named results for the future application to consume.

- [ ] `/sitemap.xml` returns HTTP 200 and valid XML with only eligible, canonical production URLs.
- [ ] `/robots.txt` returns HTTP 200 through Cloudflare and includes `Sitemap: https://www.examtice.com/sitemap.xml`.
- [ ] Public pages are crawlable and have no unintended `noindex` directive. Private routes require authentication.
- [ ] Apex and old equivalent routes redirect permanently in one hop. Host redirects preserve path and query.
- [ ] A confirmed missing exam returns HTTP 404. Valid exams and practice landing pages return HTTP 200.
- [ ] Priority pages expose unique metadata, one self-referencing canonical, readable content and working links in signed-out HTML.
- [ ] Breadcrumbs and other structured data match what visitors see.
- [ ] Mobile visitors can start a practice session and register. Analytics record successful actions without double-counting.
- [ ] Compare mobile lab results with the recorded baseline, especially on the exam directory. Use field data for the Core Web Vitals assessment when available.

### Sitemap, structured data and answer-first content

Use `slugCollisions` separately for exam names, subjects within an exam, and topics within a subject. Use `examPaths` to generate the JAMB route family and `reconcileRoutes` to compare the intended indexable inventory, metadata and sitemap. During an occasional regeneration, verify candidate URLs signed out, compare their self-referencing canonicals and indexability, review the additions and removals from `sitemapDiff`, and update the snapshot in the release commit. A page can have metadata and stay out of the sitemap.

For a partitioned sitemap, replace the root sitemap entry with an `app/sitemap.xml/route.ts` handler returning `sitemapIndex` with the approved child paths. Serve child URL sets separately and keep the root URL in robots. Keep a single active root handler. Test Cloudflare's public robots response because it can differ from the origin. Keep dashboard authentication enforced independently of crawler directives.

Use `Breadcrumbs` with the actual trail. Use `serializeSchema` with Organization, WebSite, Article or BlogPosting and Course or EducationalOrganization only where the page supports that description. Build FAQPage and Quiz nodes from the same visible approved question-and-answer records. The validator checks JSON-LD syntax and common required values and compares supported fields with page text. Review semantics and rich-result eligibility separately. [Google structured data guidelines](https://developers.google.com/search/docs/appearance/structured-data/sd-policies)

For the JAMB pilot, put the verified exam overview directly under the H1. Use each subsequent heading to introduce a student question, answer it in the first paragraph, then cite the approved source and link to the related subject or practice route. Use `llmsText` to publish the optional public summary from the reviewed snapshot. Treat it as best-effort discovery support. [Claims for Info Team review](CONTENT_CLAIMS_TO_VERIFY.md)

### Performance and GA4

```powershell
$env:SEO_STAGING_ORIGIN = 'https://your-staging-host.example'
npx --package @lhci/cli lhci autorun
node scripts/pagespeed.mjs "$env:SEO_STAGING_ORIGIN/exams"
```

Set `PAGESPEED_API_KEY` in your environment for the PageSpeed command. Lighthouse checks median lab LCP and CLS across three mobile runs. PageSpeed queries mobile and desktop separately and reports URL-level p75 LCP, INP and CLS when Google has sufficient data. Aim for field p75 LCP ≤ 2.5 s, INP ≤ 200 ms and CLS ≤ 0.1. Missing field data appears as `null`. [PageSpeed API](https://developers.google.com/speed/docs/insights/v5/reference/pagespeedapi/runpagespeed) · [Core Web Vitals](https://web.dev/articles/vitals)

- Size the LCP image to its rendered breakpoints, prefer WebP or AVIF where appropriate, reserve dimensions, and give the actual LCP image priority. Lazy-load below-fold media.
- Replace eager video embeds with a sized poster and load the player on interaction. Test consent and attribution after changing third-party script timing.
- Render the exam directory and crawlable links on the server. Defer client bundles for interactive panels and inspect their size in a production build.
- Subset fonts and preload only those used above the fold. Measure server response time and cache public assets or data with an invalidation policy tied to content changes.
- Re-run the same staging routes after each change. Use the production trace to identify transfer, server response or rendering delays.

Send the eight event names from `analyticsEvents` on the corresponding landing or confirmed user-action transitions. Derive `exam` and `subject` from the approved catalogue, and use controlled values for `landing_page_type` and `source`. Send completion events once after the relevant operation succeeds. Confirm event values and counts in GA4 DebugView and mark the agreed completion events as key events. Keep payment and identity data out of this event payload.

### Deployment and rollback

Record the previous production deployment and export any Cloudflare redirect or robots rules before release. Deploy the approved JAMB routes and their metadata, links, redirects and sitemap changes together. Repeat signed-out checks through the public host, then submit the sitemap and inspect the pilot URLs. If the release breaks public routing, restore the last known-good deployment and its matching edge rules and sitemap. Check the old ID, new slug, sitemap, robots response and confirmed 404 again. Plan around clients that have already cached permanent redirects.

The package tests run in this workspace. Production rendering, Lighthouse CI, PageSpeed field results and analytics still need staging, a measurement key or access to the relevant properties. The supervisor should confirm the preferred host configuration, approved catalogue and permission to publish sample questions before applying the pilot.

## Search Console

1. Open the [Sitemaps report for the examtice.com Domain property](https://search.google.com/search-console/sitemaps?resource_id=sc-domain%3Aexamtice.com) with the verified owner account.
2. Check **Submitted sitemaps**. If it is absent, submit the full URL `https://www.examtice.com/sitemap.xml`. Check **Status**, **Last read**, and **Discovered pages** after Google processes it.
3. Inspect the homepage, `/practice`, and the verified JAMB UTME, WAEC and NECO production URLs. Test the live URLs and review Google’s rendered HTML. For indexed pages, compare Google’s selected canonical with the intended URL.
4. Track Page indexing issues and request indexing for priority URLs after meaningful updates where appropriate. Sitemap submission helps discovery. Google decides whether to index and show a page.

Search Console ownership and an Examtice subscription are separate. The November Search Console screenshots showed issue categories without example URLs. Export current examples to trace remaining 5xx, soft 404, duplicate and crawling issues. [Google’s Sitemaps report guide](https://support.google.com/webmasters/answer/7451001)

## Organic growth and lead conversion

### Examtice SEO goal

Increase completed registrations from organic JAMB visits by helping students find the JAMB UTME hub, try an approved question, and start practice. Track confirmed subscriptions as a downstream outcome. Start with the existing [JAMB UTME URL](https://www.examtice.com/exams/6a03134b46e9a202c00bd461). Move to `/exams/jamb-utme` once the replacement passes staging checks and the permanent redirect is ready.

Use the first complete 28 days of reliable measurement as the baseline. Compare the next 28 days for organic JAMB registrations and practice-start rate. Report counts and rates by device and note exam-season changes. Set a numeric growth target after reviewing the baseline. Expand to WAEC and NECO when the JAMB journey passes release checks and those catalogs have approved public samples.

[30-day sprint and all 32 skill workflows](SEO-SKILLS-PLAN.md)

[Explore the animated JAMB journey](https://examtice-seo-preview-8c508bc4c1b541.vercel.app/#organic-growth)

Start with **one complete JAMB journey**. Expand to WAEC and NECO once each exam has verified inventory, useful public content and reliable measurement.

```mermaid
flowchart LR
  A["Student searches"] --> B["Exam or subject page"]
  B --> C["Try a public question"]
  C --> D["Start practice or readiness check"]
  D --> E["Complete registration"]
  D --> F["Continue practice"]
  E --> F
  F --> G["View plan or subscribe"]
```

### What to ship first

| Search intent | Proposed landing experience | Next action |
| --- | --- | --- |
| JAMB past questions and answers | JAMB UTME hub with available subjects, confirmed years and worked samples | Choose a subject |
| JAMB Chemistry past questions | Chemistry page with approved questions and explanations | Start Chemistry practice |
| How to solve mole concept questions | Topic guide with a concise explanation and a worked example | Try related questions |
| Free WAEC CBT practice | Signed-out landing page with an actual sample and clear free access terms | Start WAEC practice |
| Am I ready for NECO? | Readiness landing page explaining what is measured and how to use the result | Start the readiness check |

### Weekly workflow

| Activity | What to do | How to judge it |
| --- | --- | --- |
| Find opportunities | Filter Search Console by page, query, device and country. Group queries by exam, subject and intent. Prioritise demand the catalog can serve. | Relevant impressions, clicks and average position trends. |
| Improve the page | Match the title and introduction to the real student task. Add original worked examples, verified answers and useful next links. Give each page one prominent action. | CTR for comparable queries and impressions, plus practice or readiness starts from the landing page. |
| Remove friction | Let signed-out visitors try an approved sample. State what is free and what requires an account. Test whether visitors keep their place when registering. | Start rate, completed registration rate and drop-off on mobile. |
| Earn relevant reach | Share useful verified guides and samples through Examtice channels, educators and student communities where appropriate. Give partners a clear resource to cite. | Referral traffic quality, engaged sessions and qualified organic registrations. |
| Review and expand | Compare matched 28-day periods. Segment by device, exam and branded versus non-branded demand. Annotate releases and exam-season changes before drawing conclusions. | Growth in relevant clicks and conversions without new indexing or mobile regressions. |

Use answer-first headings and real explanations. Keep the number of pages tied to verified, distinct content. AI can help with drafts and link suggestions, with academic or editorial review before publication. [Search Console Performance report](https://support.google.com/webmasters/answer/7576553) · [Google Search content policies](https://developers.google.com/search/docs/essentials/spam-policies)

### Conversion scorecard

Reuse existing analytics event names where available. These are proposed event definitions. Validate them in staging before using them as success measures.

| Signal | Count when | Measure |
| --- | --- | --- |
| Search click | Google reports a click for the landing page | Clicks, impressions, CTR and average position in Search Console |
| Practice or readiness start | A practice session or readiness check actually begins | Organic sessions with a start ÷ organic landing sessions |
| Registration | Account creation succeeds | Organic sessions with a completed registration ÷ organic landing sessions |
| Paywall view | The student actually sees the plans or paywall | Organic sessions with a paywall view ÷ organic landing sessions |
| Confirmed subscription | The backend confirms a successful subscription | Converted organic sessions ÷ organic landing sessions, using an agreed attribution window |

Keep Google Search clicks and analytics sessions as separate measures. Compare cohorts at the landing-page level and deduplicate confirmed conversion events. Segment by exam and device. If impressions rise without clicks, review the search intent and snippet. If clicks rise without starts, improve the sample and the main action. If starts rise without registrations, inspect the registration steps and the return to practice.

## Run the preview

```bash
npm ci
npm run dev
```

Open the localhost URL Next.js prints. For a deployable static export, run `npm run build`. Vercel serves the output in `out/` with `X-Robots-Tag: noindex`. The preview exposes copies of the crawl files and the audit CSV. Submit the production sitemap to Search Console. [Next.js static export guide](https://nextjs.org/docs/app/guides/static-exports)
