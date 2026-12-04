# Examtice SEO preview implementation report

4 December 2026

## Next.js preview redesign

The local preview is a Next.js static export with an illustrated site blueprint, eight plain-language roadmap stages, an exam URL explorer and a supervisor handoff. The blueprint is available in the initial HTML. Its custom WebGL lens loads when a visitor opens X-ray mode, follows the pointer and uses the layer buttons on touch or keyboard. Layer notes remain accessible when WebGL is unavailable.

The production build passed. Chrome verified all eight roadmap controls, 15 exam and page combinations, a WebGL draw, layer notes, reduced motion and widths of 1440, 390 and 320 pixels. The sitemap, robots file, site summary and audit CSV matched their sources byte for byte. [Vercel preview](https://examtice-seo-preview-8c508bc4c1b541.vercel.app/)

## Core Web Vitals and mobile performance

The preview now renders both default detail panels in its initial HTML and reserves the route illustration's dimensions. JavaScript updates the panels when a visitor changes the selection. The route animation starts after interaction and respects reduced motion.

Mobile Lighthouse 13.7 baseline, one run per production route.

| Route | Performance | LCP | CLS | Total Blocking Time | Transfer |
| --- | ---: | ---: | ---: | ---: | ---: |
| Homepage | 61/100 | 2.29 s | 0 | 6.27 s | 5.77 MB |
| Exam directory | 43/100 | 8.01 s | 0 | 4.28 s | 3.15 MB |
| Readiness practice | 68/100 | 1.31 s | 0 | 3.89 s | 1.05 MB |

The homepage transferred 3.46 MB of images and 1.88 MB of JavaScript. The exam directory transferred 2.08 MB of images. TBT is a lab diagnostic. Real-user INP and the site's Core Web Vitals status are unverified because the public PageSpeed API returned a quota error. [Google's measurement guide](https://web.dev/articles/vitals-tools)

The deployed preview before this change measured 0.90 s LCP and zero load CLS in Lighthouse. Local Chrome validated the revised preview's default HTML, explorer controls and reduced-motion behavior. The deployed baseline and local browser run use different conditions, so they do not establish a measured speed improvement.

Priorities for the production repository

1. Replace the eager YouTube embed with a sized poster and load the player when the visitor opens it. Review when Google, TikTok and Meta scripts run and verify attribution and consent behavior when changing their load timing.
2. Re-encode and resize the largest landing images. The audit transferred about 1.02 MB for one Cloudinary PNG and 0.99 MB for the iPad dashboard SVG. Provide responsive sources, reserve image dimensions, and lazy-load images below the fold. Keep the actual LCP image discoverable in the initial response if LCP is image-based.
3. Find the client-rendering bailout on the homepage and exam directory. Render public content on the server and reserve client code for interactive components. Use Chrome's performance trace and the production bundle analyzer to identify what can be removed from initial JavaScript.
4. Re-run mobile Lighthouse on the homepage, exam directory and readiness flow after staging changes. Compare medians across repeated runs and exercise the start-practice interaction. Use the `examtice.com` Search Console Core Web Vitals report or approved real-user monitoring to verify mobile p75 LCP ≤ 2.5 s, INP ≤ 200 ms and CLS ≤ 0.1. [Google's thresholds](https://web.dev/articles/vitals)

## Architecture explorer

The local preview includes a selectable 3D diagram of eight workflow phases. Each phase shows its inputs, current evidence and acceptance checks. The landing page also shows implemented, tested and fixed work, production issues and the steps for supervisor review. The audit CSV can be downloaded from the preview.

The static build and JavaScript syntax check passed. Chromium verified diagram selection, phase selector synchronisation, rotation, zoom and reset, and checked for horizontal overflow at widths of 1440, 390 and 320 pixels. The local SEO verifier passed for 17 sitemap URLs and 109 inventory routes.

The redesign targets the existing Vercel test project. Supervisor review and approval are pending for the production integration. The expanded audit, database integration, AI content workflow and reporting dashboard are proposed production work.

## Earlier Vercel deployment

The SEO handoff was pushed to the [GitHub repository](https://github.com/IFVERSE/EXAMTICE-SEO-SETUP) and connected to a separate Vercel test project. The initial deployment was built from the same five preview inputs in commit `c3912db`. Vercel assigned it to the new project's production environment on its generated hostname. [Vercel test URL](https://examtice-seo-preview-8c508bc4c1b541.vercel.app)

| Test | Result |
| --- | --- |
| `/sitemap.xml` | HTTP 200, application/xml, 17 canonical production URLs |
| `/robots.txt` | HTTP 200, text/plain, production sitemap directive present |
| `/llms.txt` | HTTP 200, text/plain |
| Response integrity and indexing header | All three responses matched their source files by SHA-256 and included `X-Robots-Tag: noindex` |
| Unknown preview path | HTTP 404 |
| Local consistency verifier | Passed for 17 sitemap URLs and 109 inventory routes |

The build publishes three static files. The deployed URLs are publicly reachable on the generated hostname. The live Examtice audit and the Next.js integration instructions remain in the repository for the supervisor.

Apply and verify the app-level changes in Examtice staging, including server-rendered headings and content, self-referencing canonicals, the legacy terms redirect, and the HTTP 404 for confirmed missing exams. The production robots response also needs a post-deployment check through Cloudflare. [Production handoff](README.md)
