# Playwright against protected Vercel deployments

Local Playwright runs use `http://127.0.0.1:13780` and do not require a Vercel secret. The remote smoke-test mode targets a protected Vercel deployment and uses the official `VERCEL_AUTOMATION_BYPASS_SECRET` value as the `x-vercel-protection-bypass` header. It also requests the bypass cookie so browser navigations and follow-up requests remain authenticated.

## Create the Vercel secret

1. Open the NEXOpsFlow project in Vercel.
2. Go to **Settings → Deployment Protection → Protection Bypass for Automation**.
3. The earlier Vercel CLI live check created an additional automation bypass. Remove that one if it is not the secret you intend to use.
4. Create a named secret (for example, `Playwright remote smoke tests`) and copy its value when Vercel shows it.
5. Keep the value in a password manager. Do not commit it or put it in a public URL.

Vercel automatically makes a selected automation secret available to deployments as the system environment variable `VERCEL_AUTOMATION_BYPASS_SECRET`. If the selected value is changed or revoked, redeploy so the deployment uses the updated value.

## Use it from local PowerShell

Set the copied value only in the current PowerShell session, then run the remote smoke test:

```powershell
$env:PLAYWRIGHT_BASE_URL = 'https://nexopsflow.vercel.app'
$env:VERCEL_AUTOMATION_BYPASS_SECRET = '<paste-the-secret-value>'
npm.cmd run test:e2e:remote
Remove-Item Env:VERCEL_AUTOMATION_BYPASS_SECRET
Remove-Item Env:PLAYWRIGHT_BASE_URL
```

The default remote test checks that the protected deployment serves the NEXOpsFlow landing page. You may pass a specific Playwright spec after the script if it is safe to run against the remote target.

## Use it in GitHub Actions

For remote smoke tests in GitHub Actions, add the copied value under **Repository → Settings → Secrets and variables → Actions → New repository secret**, named `VERCEL_AUTOMATION_BYPASS_SECRET`. Then run **Actions → Protected Vercel smoke test → Run workflow**. The workflow defaults to `https://nexopsflow.vercel.app` and accepts a different deployment URL. Do not add this value to `requirements`, `.env.example`, or source code.

Revoke the automation secret in Vercel when the remote test integration is no longer needed. Any bypass secret can access protected deployments in the project until revoked.
