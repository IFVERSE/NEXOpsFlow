# Examtice SEO deployment

The live site uses Next.js behind Cloudflare. This repository contains a deployment package for the existing app. The canonical origin used by the sitemap is `https://www.examtice.com`. The site owner reports that the `examtice.com` Domain property is verified in Google Search Console.

## Submit and verify the production sitemap

1. Open the [Search Console Sitemaps report for examtice.com](https://search.google.com/search-console/sitemaps?resource_id=sc-domain%3Aexamtice.com) with the verified owner account. Select the `examtice.com` Domain property.
2. Look for `https://www.examtice.com/sitemap.xml` in **Submitted sitemaps**. If absent, paste that full URL into **Add a new sitemap** and select **Submit**. Use the production URL for this property. [Google’s submission instructions](https://support.google.com/webmasters/answer/7451001)
3. Once Google reads the sitemap, check **Status**, **Last read**, and **Discovered pages**. The signed-out recheck on 4 December 2026 returned HTTP 200 and XML with 17 URLs matching this package. Use the discovered count as a comparison with that baseline. Use the Page indexing report and URL Inspection to verify indexing and Google's selected canonical. [Google’s Sitemaps report](https://support.google.com/webmasters/answer/7451001)

The live robots.txt still lacks the Sitemap directive. Add it at the production origin and verify the Cloudflare-served response. The sitemap can be submitted in Search Console while that change is pending. Add `lastmod` only when a page has a verified significant update date. [Google’s sitemap guidance](https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap)

## Vercel static preview

The Vercel test project runs `npm run build` and serves the Next.js static export from `out`. The build copies the three public crawl files and audit CSV into the export. To review locally, install the lockfile with `npm ci`, run `npm run dev` and open the localhost URL printed by Next.js. The sitemap lists Examtice production URLs.

After deploying the preview, verify HTTP 200 at `/`, `/sitemap.xml`, `/robots.txt`, `/llms.txt` and `/examtice_audit.csv`. Check the roadmap, URL explorer and optional WebGL inspection lens. The Vercel preview sends `X-Robots-Tag: noindex`. Verify the production Next.js integration and exam routes in Examtice staging.

## Live audit on 4 December 2026

The live sitemap returned HTTP 200 and listed the same 17 URLs as this package. Every listed URL returned HTTP 200 without an observed redirect. The audit user agent received no canonical link or H1 on any page and found no body copy outside scripts, templates and noscript elements. An independent homepage spot check found a Next.js client-rendering bailout marker. Verify which layout or route boundary causes the bailout in the production app and confirm the visible heading, content and links in the initial response after fixing it. [Homepage](https://www.examtice.com/) · [Live sitemap](https://www.examtice.com/sitemap.xml)

| Live finding | Production change and acceptance check |
| --- | --- |
| Cloudflare served robots.txt without a Sitemap directive. | Add the directive at the origin and confirm it survives Cloudflare’s managed robots output. Review crawler-specific access with the site owner before changing existing policy. |
| All 17 pages lacked a canonical and an H1 in the initial HTML. | Apply route metadata at the server entry point and render a page-specific H1, core content and crawlable links. Re-run the audit and inspect a representative page in Search Console. |
| The obsolete terms path returned HTTP 404. | Confirm that the documents are equivalent, then add a permanent redirect from `/terms-of-use` to `/terms-of-service`. Verify the redirect and confirm the actual App Store listing destination. |
| The known missing exam returned HTTP 200 with an “Exam Not Found” title. | Resolve the record before streaming and verify a genuine HTTP 404 for a confirmed missing exam. |
| llms.txt returned HTTP 404. | If adopting this experiment, serve the supplied `llms.txt` from the production public directory and verify HTTP 200 and plain text. |

Run `python examtice_audit.py sitemap.xml` from this directory, or pass the live sitemap URL. The Excel-friendly CSV at [examtice_audit.csv](examtice_audit.csv) records HTTP and HTML issues in `issues` and editorial observations in `review`. Fetch duration includes the response download from this runner. Use Search Console, Rich Results Test and PageSpeed Insights for Google’s rendered view, rich result eligibility and mobile Core Web Vitals. The CSV covers the public sitemap and the script prints the additional site checks to the terminal.

The rerun using the live sitemap reproduced the canonical and heading findings across all 17 URLs. A signed-out request to the apex `/exams?seo_check=1` returned a 301 to www and preserved the path and query. The current `/terms-of-service` returned HTTP 200. Google’s public mobile PageSpeed API returned HTTP 429, so this baseline has no verified mobile performance result.

Production rollout requires the Next.js source and deployment workflow. Catalog expansion also requires a current public catalog export or data source, verified question rights and meaningful content timestamps. Search Console and Bing verification require access to the Examtice properties. Search Console issue exports, production logs and analytics access are needed to reconcile indexing errors and measure organic conversions.

## Rollout from the requirements brief

1. Fix the production issues above. Add meaningful sitemap modification dates when real content timestamps are available. Recheck the signed-out responses and confirm sitemap submission in Search Console and Bing Webmaster Tools.
2. Confirm the catalog, slug mapping, official fact sources and public sample rights. Ship each complete server-rendered exam page with an answer-first overview, verified facts, worked samples, visible FAQs and readiness links. Redirect the old ID only after its matching slug is live. Publish a dedicated readiness landing page if the production product supports the proposed flow.
3. Add page-appropriate structured data using verified entity details, article authors and dates, and exam breadcrumbs. Expand to subject, year and topic pages as approved question and explanation coverage permits. Decide on IndexNow during production integration.
4. Track indexing and organic clicks in Search Console, readiness starts and sign-ups in analytics, mobile performance, and citations for a fixed set of AI queries. Assign owners for exam fact review and reporting.

## Live recheck on 2 December 2026

The Search Console screenshot reflects data last updated on 27 November. The live sitemap now returns HTTP 200 with XML and matches all 17 URLs in this package. All 17 returned HTTP 200 with page-specific titles. The non-www `/exams` URL now redirects to its www counterpart with HTTP 301.

- **Robots** — The live response allows the default crawler group and contains no Googlebot-specific block. It is missing the Sitemap directive. Add `Sitemap: https://www.examtice.com/sitemap.xml` to the existing production robots response and verify the Cloudflare-served result.
- **Canonicals** — All 17 live sitemap pages lacked a canonical link in their HTML. Apply the supplied metadata helpers in the production routes and verify one self-referencing www canonical per page.
- **Soft 404** — `/exams/6a03134b46e9a202c00bd46e` still returns HTTP 200 with an “Exam Not Found” title. Resolve the record on the server before committing the response. Return HTTP 404 for a confirmed missing record, redirect only to a verified equivalent, and handle upstream failures separately. Verify the status with a signed-out GET after deployment.

The screenshots contain reason labels without example URLs. Export examples from each Search Console issue to identify the remaining 5xx, 404, robots, duplicate and crawled-but-not-indexed URLs. Use the live sitemap filter to prioritize public pages. Check reported 5xx URLs against origin and Cloudflare logs around the recorded crawl time. Inspect the rendered content and Google-selected canonical on important crawled-but-not-indexed pages. Submit the live sitemap if it is absent from the Sitemaps report, and validate issues after the affected URLs have been fixed.

## Live findings on 27 November 2026

- [The www sitemap endpoint](https://www.examtice.com/sitemap.xml) returned HTTP 404 with an HTML response. [robots.txt](https://www.examtice.com/robots.txt) returned HTTP 200 with Cloudflare-managed crawler rules and had no Sitemap directive.
- [The apex exam catalog](https://examtice.com/exams) returned HTTP 200 without a redirect. The www homepage, exam catalog, practice, blog and guide HTML I sampled had no canonical link. The public catalog and blog responses did not expose usable item links in raw HTML.
- [A discovered exam detail URL](https://www.examtice.com/exams/6a03134b46e9a202c00bd46e) returned HTTP 200 with an Exam Not Found title. The precise catalog IDs and subject availability require the production catalog or CMS export.
- [The subscriptions page](https://www.examtice.com/subscriptions) has a public route, but a crawled copy displayed a failed plan load. Verify the live offer and checkout before using it for a campaign.
- [The Examtice homepage](https://www.examtice.com/) and its indexed copy advertise JAMB, WAEC, NECO, BECE, ICAN, NCEE and army recruitment. The supplied SAT page was verified separately. BECE, NCEE, NDA and separate SSC/DSSC detail URLs still need catalog verification.

See [route-inventory.csv](route-inventory.csv) for exact URLs, working titles and page-by-page actions. The starter sitemap includes public ID routes for JAMB UTME, WAEC, NECO SSCE, ICAN and SAT. Each returned HTTP 200 with an exam-specific title on www while signed out. This verifies the detail routes. Subject-level URLs and question-year coverage still need a catalog check.

Use the verified ID URLs as canonicals for the current exam pages. The proposed slug routes in the inventory can replace those URLs if published as equivalent pages. In that case, permanently redirect each ID to its matching slug, update internal links and metadata, and replace the ID entry in both sitemap implementations.

## URL hierarchy and internal links

- Keep stable, descriptive paths. Use `/exams/jamb-utme` for the exam hub and `/exams/jamb-utme/chemistry` for the subject. An illustrative topic page is `/exams/jamb-utme/chemistry/topic/mole-concept`. Publish deeper pages when there is distinct, approved content. Keep the existing `/blog`, `/guide` and `/practice` entry points.
- Render real links from the directory to each exam, from the exam to its subjects, and between subjects, related topics, guides and practice. Use link text such as “Practise JAMB UTME Chemistry” and point each link to the final canonical URL. [Google’s link guidance](https://developers.google.com/search/docs/crawling-indexing/links-crawlable)
- Render visible breadcrumbs with the same names and URLs used by `breadcrumbJsonLd` in `nextjs/examtice-seo.ts`. Put the returned string in an `application/ld+json` script on the corresponding production page. [Google’s breadcrumb guidance](https://developers.google.com/search/docs/appearance/structured-data/breadcrumb)
- Merge the rules returned by `examSlugRedirects` with the app’s existing redirects. Pass only the equivalent slug destinations verified in staging. Ship the slug, redirect, internal links, canonical and production sitemap update together. Verify each old URL redirects once and each destination returns useful HTTP 200 HTML.
- Link to trusted sources editorially. Apply `rel="ugc"` to user-posted links if the product accepts them, `rel="sponsored"` to paid links, and `nofollow` when the other values do not apply and Examtice prefers Google to avoid associating with the link. [Google’s outbound link guidance](https://developers.google.com/search/docs/crawling-indexing/qualify-outbound-links)

## Supervisor handoff

- Use the Next.js option for an App Router project. Put both files in `app/` or `src/app/`, whichever the production repository uses. `sitemap.ts` is intentionally small. It reads the page URLs from `examtice-seo.ts` and Next.js serializes them as XML.
- Run `powershell -NoProfile -File .\verify-seo.ps1` from this package directory to check that the sitemap, metadata and route inventory agree. Build and test in the production repository after integration.
- Use the free account or a catalog export to verify remaining exam detail routes. Review subject names, access conditions and year availability against production data before publishing those claims.
- The Search Console owner can check sitemap submission now and use URL Inspection for the five public exam URLs. Examtice subscription access and Search Console permissions are independent.

## Integrate into production

1. Deploy **one** sitemap implementation. For the App Router, copy `nextjs/sitemap.ts` and `nextjs/examtice-seo.ts` into the same app directory. For static hosting or the Pages Router, serve `sitemap.xml` from the public directory. Ensure /sitemap.xml returns HTTP 200 with XML. When the exam catalog and blog expose server-side data, generate entries for published, public records and set lastmod only from meaningful content updates.
2. Serve the supplied robots.txt from the origin public directory or add its Sitemap line to the origin's existing robots implementation. Retain Cloudflare's managed crawler policy and verify that the merged response includes the directive. Preserve any origin rules confirmed necessary. Use authentication for private routes. Keep login, account, checkout and session URLs out of the sitemap. Use noindex on public utility pages that need exclusion, with crawling available so Google can read it.
3. At Cloudflare or the hosting layer, add a permanent 301 or 308 from the apex to www with path and query preserved. Check sign-in and payment callbacks registered against the apex before enabling the redirect. Update internal links, callback configuration as applicable, and social URLs. [Google canonicalization guidance](https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls)
4. On each public App Router page, export `publicPageMetadata('/exams')` with that page's own path, merging existing metadata as needed. On dynamic routes, call `pageMetadata(path, title, description)` from server-side generateMetadata using the public record. If a page is a client component, apply metadata in its server wrapper. Preserve existing author, timestamps and artwork for articles and set their Open Graph type to article where supported. Render a self-referencing absolute canonical on every indexable public page. Avoid setting a homepage canonical on a shared layout.
5. Resolve valid old exam IDs to their exact replacement and redirect once. Return a real 404 for missing exams or articles. Render meaningful exam and article copy and crawlable links in the initial HTML. Add links from the homepage and exam catalog to priority hubs, from hubs to real subject banks and guides, and from guides back to the matching hub and /practice. Add BreadcrumbList on hierarchical pages and BlogPosting on articles where the visible content supplies the details.
6. Follow the Search Console submission steps above. After deployment, inspect the homepage, practice page and first published priority hubs. Check HTTP status, selected canonical, rendered content and index eligibility. Track landing-page impressions and clicks in Search Console, and practice starts, paywall views and confirmed subscriptions in analytics.

## Publishing rules for exam pages

Use evergreen exam and subject URLs. Put the 2027 registration or timetable details in content with an official source, a reviewed date and a link to practice. Cover 2015–2026 where the catalog has publishable questions. Show actual available years on each bank. Keep filters inside existing pages until there is enough distinct public content for each filter URL. Separate WAEC school candidates from WAEC GCE and NECO Internal from External. For SAT, use the current Digital SAT format and label older or original material accurately. For ICAN, match the published syllabus and paper names to the correct level. Link to official exam notices for eligibility and dates.

Each priority hub should contain an exam overview, available subjects and years, a public sample with explanations where licensed, an official registration or syllabus link, and a clear practice action. Link to subscriptions when plans and checkout are working.
