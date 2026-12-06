# Examtice SEO implementation guide

**Production integration · Next.js App Router · Search visibility and conversion**

This guide tells the supervisor what to add to the actual Examtice app, how to verify the release, and how to turn organic search visits into practice starts, registrations and confirmed subscriptions.

[Interactive preview](https://examtice-seo-preview-8c508bc4c1b541.vercel.app/) · [Implementation report](IMPLEMENTATION-REPORT.md) · [URL audit](examtice_audit.csv) · [Route inventory](route-inventory.csv) · [Marketing calendar](2027-marketing-calendar.md)

> [!IMPORTANT]
> The work in this repository includes a tested preview and production integration files. App-level fixes require the actual Examtice repository, a verified catalog and a staging release. The preview uses `noindex`.

| Audit baseline on 4 December 2026 | Result |
| --- | --- |
| Production sitemap | HTTP 200 XML with 17 URLs matching the package |
| Public sitemap pages | All 17 returned HTTP 200. The audit saw no canonical, H1 or meaningful body copy in initial HTML. |
| Production crawler instructions | Cloudflare's robots response lacked the sitemap directive. |
| Route handling | An apex test preserved its path and query in a 301. `/terms-of-use` returned 404. A confirmed audit example showed “Exam Not Found” with HTTP 200. |
| Mobile performance | Exam directory LCP was 8.01 s in one lab run. Real-user Core Web Vitals were unverified. |

[Production sitemap](https://www.examtice.com/sitemap.xml) · [Production robots response](https://www.examtice.com/robots.txt) · [Lab performance details](IMPLEMENTATION-REPORT.md#core-web-vitals-and-mobile-performance)

## Contents

- [Production files](#production-files)
- [Implementation order](#implementation-order)
- [Release checklist](#release-checklist)
- [Search Console](#search-console)
- [Organic growth and lead conversion](#organic-growth-and-lead-conversion)
- [Run the preview](#run-the-preview)

## Production files

Find the production app's existing App Router directory. Use `app/` or `src/app/` consistently. Keep `public/` at the project root.

| Source in this package | Destination in the actual app | Integration |
| --- | --- | --- |
| [examtice-seo.ts](nextjs/examtice-seo.ts) | `app/examtice-seo.ts` | Reuse the route metadata, breadcrumb and slug migration helpers. |
| [sitemap.ts](nextjs/sitemap.ts) | `app/sitemap.ts` | Generate sitemap XML from the shared route list. If a production handler already exists, merge the changes there. |
| [robots.txt](robots.txt) | Existing `app/robots.ts`, `public/robots.txt`, or origin configuration | Add its Sitemap directive to the existing response. Preserve necessary rules and check what Cloudflare serves. |
| [llms.txt](llms.txt) | `public/llms.txt` | Optional plain-text site summary. |
| [sitemap.xml](sitemap.xml) | `public/sitemap.xml` | Static option if the team chooses to serve XML directly. Use a single sitemap implementation. |

Use the [preview app directory](app/) for the walkthrough. Wire the helpers into the **existing production pages** and keep the application's current components, routing and content sources. [Next.js sitemap convention](https://nextjs.org/docs/app/api-reference/file-conventions/metadata/sitemap)

## Implementation order

| Step | Owner | Work and acceptance check |
| --- | --- | --- |
| 1. Inspect and validate | Development | Identify the existing sitemap and robots handlers, deployment workflow and public route wrappers. Run the package verification script. |
| 2. Verify catalog and page access | Development + Content | Reconcile IDs, slugs, exam names, subjects and question years with an approved export, read-only API or production records. Confirm signed-out access and sample publishing rights. |
| 3. Establish the preferred host | Development | Keep `https://www.examtice.com` as the canonical origin. Verify a permanent 301 or 308 from the apex across representative routes with path and query preserved. Review sign-in and payment callbacks before making host changes. |
| 4. Fix page rendering and metadata | Development | Render a useful H1, overview, eligible samples and links in initial HTML. Add a unique title, description and absolute self-referencing canonical to each indexable page. |
| 5. Fix redirects and missing pages | Development | Redirect only verified equivalent replacements. Return actual 404 for confirmed missing resources and handle upstream failures separately. |
| 6. Align the sitemap and robots response | Development | Serve one valid XML sitemap with public canonical URLs. Verify the Cloudflare-served robots response includes the sitemap directive. |
| 7. Validate and release | Development + SEO | Run the app's normal build and tests. Complete the staging checks, deploy and repeat signed-out checks in production. |
| 8. Confirm discovery and measure results | SEO + Product | Confirm sitemap submission, inspect priority pages, and verify analytics from the landing page through registration and purchase. |

### Validate the starter package

Run this in the SEO package directory. The verifier checks the XML namespace, URL uniqueness, and agreement across the sitemap, inventory, robots directive and Next.js metadata route list.

```powershell
powershell -NoProfile -File .\verify-seo.ps1
```

The existing Python audit can check public responses and export findings for review.

```powershell
python examtice_audit.py https://www.examtice.com/sitemap.xml
```

Run the production repository's configured build and test commands after integration. Use its package manager and environment.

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

Keep current verified ID URLs until equivalent destination pages are ready. Use `examSlugRedirects` with the set of confirmed published destinations. Switch the redirect, canonical, internal links and sitemap entry in the same release. For `/terms-of-use`, confirm equivalence with `/terms-of-service` and check the app-store listing before adding a redirect. For missing exams or articles, resolve the record before streaming so a confirmed miss can return an HTTP 404. [Google canonical guidance](https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls)

Keep login, account, checkout and session URLs out of the sitemap. Protect private content with authentication. For public utility pages excluded from search, use `noindex` and allow crawling so Google can see it. Use `lastmod` only for a verified, significant change to the page. [Google sitemap guidance](https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap)

## Release checklist

Run in staging first and repeat against signed-out production responses.

- [ ] `/sitemap.xml` returns HTTP 200 and valid XML with only eligible, canonical production URLs.
- [ ] `/robots.txt` returns HTTP 200 through Cloudflare and includes `Sitemap: https://www.examtice.com/sitemap.xml`.
- [ ] Public pages are crawlable and have no unintended `noindex` directive. Private routes require authentication.
- [ ] Apex and old equivalent routes redirect permanently in one hop. Host redirects preserve path and query.
- [ ] A confirmed missing exam returns HTTP 404. Valid exams and practice landing pages return HTTP 200.
- [ ] Priority pages expose unique metadata, one self-referencing canonical, readable content and working links in signed-out HTML.
- [ ] Breadcrumbs and other structured data match what visitors see.
- [ ] Mobile visitors can start a practice session and register. Analytics record successful actions without double-counting.
- [ ] Compare mobile lab results with the recorded baseline, especially on the exam directory. Use field data for the Core Web Vitals assessment when available.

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
