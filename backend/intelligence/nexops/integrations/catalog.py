from __future__ import annotations

import os

from ..toolkit.models import ToolCategory


def category_catalog() -> list[dict]:
    return [
        {"id": ToolCategory.TECHNICAL_SEO.value, "name": "Technical SEO Intelligence", "status": "Implemented", "details": "Robots-aware crawler, URL inventory, metadata, indexability, internal links, canonical and schema diagnostics."},
        {"id": ToolCategory.AI_SEARCH.value, "name": "AI Search, GEO and AEO Intelligence", "status": "Partial", "details": "Grok web-search observations with citations and repeat history; other answer engines are Incoming development."},
        {"id": ToolCategory.GENERATORS.value, "name": "SEO Generators and Structured Data", "status": "Partial", "details": "Existing structured-data and sitemap CLI validation; reusable registered web generators are Incoming development."},
        {"id": ToolCategory.KEYWORD_SERP.value, "name": "Keyword and SERP Intelligence", "status": "Partial", "details": "First-party Search Console CSV analysis is available; licensed SERP providers are Incoming development."},
        {"id": ToolCategory.PROGRAMMATIC_SEO.value, "name": "Programmatic SEO Engineering", "status": "Incoming development", "details": "No approved data-to-page compiler or publishing workflow is registered."},
        {"id": ToolCategory.CONTENT.value, "name": "Content Intelligence and Editorial Engineering", "status": "Implemented", "details": "On-demand public-page pattern analysis, original drafts, review and manual publishing evidence."},
        {"id": ToolCategory.PRODUCT_SEO.value, "name": "Product-Led SEO and Conversion Intelligence", "status": "Incoming development", "details": "Requires authorized conversion analytics and attribution models."},
        {"id": ToolCategory.AUTHORITY.value, "name": "Backlink and Digital Authority Intelligence", "status": "Incoming development", "details": "Requires licensed or authorized backlink data provider."},
        {"id": ToolCategory.ANALYTICS.value, "name": "Search Performance and Growth Analytics", "status": "Partial", "details": "GSC CSV analysis and CrUX field query; GA4, direct GSC OAuth and Bing integrations are Incoming development."},
        {"id": ToolCategory.ENGINEERING.value, "name": "SEO Software Engineering and Automated Implementation", "status": "Partial", "details": "Reviewable SEO suggestions and regression checks exist; GitHub app integration and automatic branch/PR operations are Incoming development."},
        {"id": ToolCategory.MONITORING.value, "name": "Website Monitoring and Autonomous Maintenance", "status": "Partial", "details": "On-demand scans and scheduled queue foundation exist; continuous anomaly detection and autonomous recovery are Incoming development."},
        {"id": ToolCategory.STRATEGY.value, "name": "Strategic Growth and Business Intelligence", "status": "Partial", "details": "Evidence-qualified opportunity scoring exists; causal graph, cross-source attribution and simulation are Incoming development."},
    ]


def provider_catalog() -> list[dict]:
    entries = [
        ("technical_crawler", "Technical SEO crawler and diagnostics", ToolCategory.TECHNICAL_SEO, "Available", "Existing guarded crawler and diagnostics."),
        ("gsc_csv", "Google Search Console CSV analysis", ToolCategory.ANALYTICS, "Available", "First-party export analysis; direct OAuth API sync is Incoming development."),
        ("crux", "Chrome UX Report field metrics", ToolCategory.ANALYTICS, "Available" if os.getenv("CRUX_API_KEY") else "Available, configuration required", "Requires server-side CRUX_API_KEY; no record means eligibility is unknown."),
        ("xai_visibility", "Grok AI answer observation", ToolCategory.AI_SEARCH, "Available" if os.getenv("XAI_API_KEY") else "Available, configuration required", "Grok API web-search observation; uses grok-4.7 unless configured, requires admin consent, and may incur provider charges."),
        ("pagespeed", "PageSpeed Insights", ToolCategory.TECHNICAL_SEO, "Available, partial", "Existing PSI lab results and returned loadingExperience field data; direct CrUX query is separate and preferred for field metrics."),
    ]
    incoming = [
        ("ga4", "Google Analytics 4 Data API", ToolCategory.ANALYTICS),
        ("bing_webmaster", "Bing Webmaster Tools REST API", ToolCategory.ANALYTICS),
        ("serp_providers", "Licensed SERP data providers", ToolCategory.KEYWORD_SERP),
        ("backlink_providers", "Licensed backlink intelligence providers", ToolCategory.AUTHORITY),
        ("other_answer_engines", "Other AI answer engine observation adapters", ToolCategory.AI_SEARCH),
        ("github_app", "Workspace GitHub repository and pull request integration", ToolCategory.ENGINEERING),
        ("deployment_providers", "Workspace deployment provider verification", ToolCategory.ENGINEERING),
        ("programmatic_seo", "Programmatic SEO compiler and publishing approvals", ToolCategory.PROGRAMMATIC_SEO),
        ("untrusted_sandbox", "Isolated untrusted code execution sandbox", ToolCategory.ENGINEERING),
        ("causal_graph", "SEO causal intelligence graph and change simulator", ToolCategory.STRATEGY),
    ]
    return ([{"id": ident, "name": name, "category": category.value, "status": status, "details": details}
             for ident, name, category, status, details in entries] +
            [{"id": ident, "name": name, "category": category.value, "status": "Incoming development",
              "details": "Provider credentials, integration contract, and end-to-end verification are not implemented."}
             for ident, name, category in incoming])
