$ErrorActionPreference = 'Stop'

$sitemapPath = Join-Path $PSScriptRoot 'sitemap.xml'
$inventoryPath = Join-Path $PSScriptRoot 'route-inventory.csv'
$metadataPath = Join-Path $PSScriptRoot 'nextjs/examtice-seo.ts'
$robotsPath = Join-Path $PSScriptRoot 'robots.txt'
$sitemapSourcePath = Join-Path $PSScriptRoot 'nextjs/sitemap.ts'
$snapshotPath = Join-Path $PSScriptRoot 'nextjs/approved-sitemap.ts'
$origin = 'https://www.examtice.com'

[xml]$sitemap = Get-Content -Raw -Encoding UTF8 -LiteralPath $sitemapPath
if ($sitemap.DocumentElement.NamespaceURI -ne 'http://www.sitemaps.org/schemas/sitemap/0.9') {
    throw 'The XML sitemap namespace is incorrect.'
}

$urls = @($sitemap.urlset.url | ForEach-Object loc)
if ($urls.Count -eq 0 -or ($urls | Group-Object | Where-Object Count -gt 1)) {
    throw 'The XML sitemap must contain unique URLs.'
}
foreach ($url in $urls) {
    $uri = [uri]$url
    if (-not $uri.IsAbsoluteUri -or $uri.GetLeftPart([System.UriPartial]::Authority) -cne $origin -or $uri.Query -or $uri.Fragment) {
        throw "Unexpected sitemap URL $url"
    }
}

$routes = @(Import-Csv -Encoding UTF8 -LiteralPath $inventoryPath)
if ($routes.Route | Group-Object | Where-Object Count -gt 1) {
    throw 'The route inventory contains duplicate paths.'
}
$inventoryUrls = @($routes | Where-Object Status -eq 'starter-sitemap' | ForEach-Object URL)
if ($inventoryUrls.Count -ne $urls.Count -or (Compare-Object $urls $inventoryUrls -CaseSensitive)) {
    throw 'The route inventory and XML sitemap disagree.'
}

$metadataSource = Get-Content -Raw -Encoding UTF8 -LiteralPath $metadataPath
$metadata = [regex]::Match($metadataSource, '(?s)publicPageCopy = (\{.*?\}) as const')
if (-not $metadata.Success -or -not $metadataSource.Contains("examticeOrigin = '$origin'")) {
    throw 'The Next.js metadata origin or route list could not be verified.'
}
$copy = ($metadata.Groups[1].Value -replace ',\s*}$', '}') | ConvertFrom-Json
$metadataUrls = @($copy.PSObject.Properties.Name | ForEach-Object { "$origin$_" })
if ($metadataUrls.Count -ne $urls.Count -or (Compare-Object $urls $metadataUrls -CaseSensitive)) {
    throw 'The Next.js metadata routes and XML sitemap disagree.'
}

$sitemapSource = Get-Content -Raw -Encoding UTF8 -LiteralPath $sitemapSourcePath
if ($sitemapSource -notmatch 'export default function sitemap\(' -or $sitemapSource -notmatch 'approvedPaths\(sitemapSnapshot\)') {
    throw 'The Next.js sitemap entry point is missing or no longer reads the approved snapshot.'
}
$snapshot = Get-Content -Raw -Encoding UTF8 -LiteralPath $snapshotPath
$snapshotUrls = @([regex]::Matches($snapshot, "(?m)^\s+'(/[^']*)',") |
    ForEach-Object { $origin + $_.Groups[1].Value })
if ($snapshotUrls.Count -ne $urls.Count -or (Compare-Object $urls $snapshotUrls -CaseSensitive)) {
    throw 'The approved sitemap snapshot and XML sitemap disagree.'
}
if ((Get-Content -LiteralPath $robotsPath) -notcontains "Sitemap: $origin/sitemap.xml") {
    throw 'The robots.txt sitemap directive is missing or incorrect.'
}

Write-Output "Verified $($urls.Count) sitemap URLs and $($routes.Count) inventory routes."
