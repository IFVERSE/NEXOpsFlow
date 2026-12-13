# Examtice developer handoff

Add this link to the authenticated staff dashboard in the private Examtice repository.

```html
<a href="https://nexopsflow.vercel.app/seo-review?view=report" target="_blank" rel="noopener noreferrer">
  Review Examtice SEO
</a>
```

The link carries no credentials. NEXOpsFlow requires a confirmed account with reviewer or admin access to Examtice Engineering (workspace-7). The sign-in return destination is fixed. Keep the report, source files and approval controls inside NEXOpsFlow.

## Release procedure

1. Read the live metadata report and the separate file comparisons. Open each technical file and compare the upload, current revision and public response.
2. Verify which private application routes generate the sitemap and crawler rules. Preserve managed edge policies. Resolve template-level findings and run the private build.
3. Save corrections in NEXOpsFlow. A second reviewer approves an edited version after fresh checks pass. Download its ZIP and verify the approved digest against the extracted file.
4. Use the private handoff workflow linked on the file screen, or make a reviewed PR against the correct source generator. Inspect the preview before merging. Never copy a static file over a generated route without checking the routing.
5. Record the commit URL and independently verify the public endpoints. Run the read-only CLI again and import fresh evidence. A recorded commit does not confirm a deployment.

## Importing a completed audit

From a trusted operator machine, generate a fresh CLI report in a new directory. Import only exit 0 or 1 results. The importer records the original report file's modification time and SHA-256, stores selected evidence, and checks the inserted row. Keep the original JSON. Use the existing private Supabase environment and never distribute the secret key.

```powershell
nexops-seo validate metadata --routes /,/exams/waec,/exams/ielts,/exams/ican,/exams/sat,/exams/fcsc,/exams/nda --fail-on critical,high,medium --format html --output .nexops/seo/examtice-release
if ($LASTEXITCODE -in 0,1) {
  node --env-file=.env.local scripts/import-seo-report.mjs .nexops/seo/examtice-release/report.json
}
```
