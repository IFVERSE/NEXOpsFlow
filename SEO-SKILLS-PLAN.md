# Examtice SEO implementation plan

Increase completed organic registrations from the JAMB UTME journey. Use practice-start rate to measure whether the landing page helps students move forward, and track confirmed subscriptions as a downstream outcome. [Goal and measurement definitions](README.md#examtice-seo-goal)

## First 30 days

**Pilot page** [Current JAMB UTME hub](https://www.examtice.com/exams/6a03134b46e9a202c00bd461). Test “JAMB CBT practice” as the primary query hypothesis. Verify impressions, current position, and result formats before locking the target. The proposed slug migration has its own release checks.

| Days | Owner | Work and verification |
| --- | --- | --- |
| 1–7 | Development + SEO | Confirm Search Console and analytics access. On 6 December 2026, all 17 sitemap URLs returned HTTP 200, but their initial HTML lacked an H1 and canonical. The robots response lacked the sitemap directive, and the known missing-exam URL returned HTTP 200. Start with these findings. |
| 8–14 | Development + Content | In staging, render the exam heading, links, and an approved worked sample in signed-out HTML. Title candidate `JAMB UTME CBT Practice | Examtice`. H1 candidate `JAMB UTME CBT Practice`. Link from the exam directory and relevant study guides. Verify the actual sample and practice flow before publishing the copy. |
| 15–21 | Development + Product | On mobile, open the hub signed out, try the sample, start practice, and complete registration. Verify resume behavior and analytics. Check the sitemap and robots response plus redirects and real 404s. |
| 22–30 | SEO + Product | Inspect the released hub in Search Console and record clicks, practice starts, and completed registrations as data becomes available. Compare full 28-day periods once instrumentation is reliable. Review the journey before expanding to WAEC and NECO. |

Keep a sprint log with date, URL, change, evidence, and next action. Use the 30 days to ship and validate the pilot. Set a numeric growth target after the measurement baseline is available.

## 32 skill workflows

| Skill | Examtice application | When to run |
| --- | --- | --- |
| `seo-roast` | Prioritize the crawl, rendering, and registration issues that affect organic growth. | Live audit rerun and findings recorded above. |
| `on-page` | Check the initial HTML, then verify metadata, heading, links, and sample in staging. | Live HTML checked. Fixes require production source. |
| `domain-migration` | Map the JAMB ID URL to its verified slug and check the redirect, canonical, and sitemap together. | Planned. Verify equivalent content before cutover. |
| `google-search-console` | Establish query and landing-page baselines, then inspect the released hub. | Needs property access. |
| `seo-autopilot` | Maintain the sprint log and review changes, search performance, and conversion each week. | Review cadence defined. |
| `blitz-seo` | Focus the first 30 days on one JAMB hub and one primary query hypothesis. | Sprint defined above. Query selection needs search data. |
| `customer-journey` | Map search → approved sample → practice → registration → subscription. | Reflected in the preview journey and goal. |
| `understand-customers` | Validate student language and sign-up friction through interviews or approved feedback. | Needs product research inputs. |
| `ahrefs-research` | Identify competing JAMB pages and relevant editorial links. | Needs Ahrefs access or export. |
| `dataforseo-serp` | Confirm the query’s Nigerian result formats and group overlapping query variants. | Needs SERP data. |
| `internal-linking` | Point the exam directory and relevant study guides to the verified hub. | Implement in production source, then crawl to verify. |
| `proof-kb` | Record the source, approval, and coverage for public question samples and worked answers. | Needs verified catalog and editorial sign-off. |
| `seo-title-optimization` | Align the JAMB title and H1 with the pilot intent. | Drafted above. Verify in staging. |
| `blitz-copy` | Explain what students can try and make “Start practice” the primary action. | Validate the offer and access rules in staging. |
| `intro` | Open topic guides with a direct answer and a relevant worked example. | Use when drafting an approved guide. |
| `unslop-seo` | Replace generic copy with verified topics, answers, and sample details. | Apply during review of real page drafts. |
| `blog-refresher` | Refresh dated exams content against official notices and route readers to relevant practice. | Choose the first article using search data. |
| `seo-blog-images` | Add readable question walkthroughs or product screenshots with appropriate text alternatives. | Needs approved assets and a target page. |
| `scribiz` | Produce a transcript from an Examtice practice walkthrough. | Needs an owned recording. |
| `youtube-seo` | Draft discoverable titles, chapters, and an embed for the walkthrough. | Needs the video and transcript. |
| `aiseotracker` | Track Examtice citations for Nigerian exam-prep prompts. | Needs a connected tracker and prompt set. |
| `ai-seo-report` | Summarize measured mentions and cited URLs. | Run after the first tracking period. |
| `content-coverage` | Turn verified prompt gaps into editorial briefs. | Needs tracker data and approved source material. |
| `vs-and-alternatives` | Compare CBT prep options using verifiable product and access details. | Publish only when research shows distinct student intent. |
| `diff-marketing` | Draft a release update from changes shipped to the student-facing app. | Run after the pilot release. |
| `honest-link-outreach` | Draft relevant educator or publisher pitches for a useful, public free sample. | Needs a live resource and vetted prospects. |
| `reddit-serp` | Identify relevant discussions and draft answers that follow community rules. | Use when student questions match published resources. |
| `parasite-and-pr` | Prepare an approved launch story or original research for third-party publication. | Needs a publishable milestone and verified evidence. |
| `directory-submissions` | Select education directories that Examtice actually qualifies for. | Verify relevance and eligibility before submission. |
| `awesome-tools` | Check eligibility for listing the readiness test. | Run once public access and listing fit are verified. |
| `linkdr` | Assess a managed campaign if a paid backlink budget is requested. | Optional. Requires an explicit budget decision. |
| `block-ai-scrapers` | Review abuse evidence for paid question-bank and API endpoints while preserving public crawl access. | Use when logs identify a specific abuse problem. |
