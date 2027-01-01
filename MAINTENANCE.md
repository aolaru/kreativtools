# Maintenance Review

Kreativ Tools is a static utility library in maintenance mode except for targeted development approved below. Do not add unrelated tools, articles, monetization, or workflows.

## Approved exceptions

On December 31, 2026, the maintainer authorized a targeted QA Package Builder workflow that composes synthetic datasets, registration boundary cases and upload fixtures within Test Lab. This does not authorize deployment, release packaging or unrelated catalogue additions.

On December 29, 2026, the maintainer authorized the next targeted AI Context Builder workflow enhancement: local DOCX extraction, custom source exclusions, task presets and portable templates, heuristic redaction and context-budget fitting. This does not authorize unrelated catalogue additions, offline packaging, a version bump or deployment.

On December 28, 2026, the maintainer also authorized **Phase 2 — Kreativ AI Tools**: local HTML/PDF to Markdown, document text extraction, approximate token counting, splitting and AI Context Builder with source review. No AI API, backend, new tracking, offline product changes or deployment is authorized. See [AI-TOOLS.md](AI-TOOLS.md).

On December 28, 2026, the maintainer authorized implementing **Kreativ Test Lab Phase 1**: Test File Generator, Test Data Generator, File Inspector, sample-library integration, navigation and tests. This is a focused restart, not general catalogue expansion; Subsequent targeted development is described below. Preserve local processing, existing products, existing analytics, and the deployment quality gates. See [TEST-LAB.md](TEST-LAB.md).

On December 20, 2026, the maintainer requested launch preparation for the EUR 24 Offline PRO bundle. This covers combining existing offline tools, packaging, testing and prelaunch information. It does not enable checkout, publish the paid archive or change the free toolkit's availability.

On October 28, 2026, the maintainer requested PDF Page Organizer and PDF to Images as targeted additions using the existing local PDF libraries. This exception covers those two tools and their offline packaging and tests, not a general catalogue expansion.

On October 31, 2026, the maintainer requested targeted additions to four existing tools: optional image compression resizing, selected-page PDF export, per-file PDF merge ranges, and batch image resize/conversion. The exception includes their offline packaging and tests.

## Review date

Review the project on **November 27, 2026**. This is a 60-day observation window from the simplified tool-directory rollout on September 28, 2026.

## Evidence to check

- Cloudflare Web Analytics: visits, page views, top landing pages, referrers, and repeat use of the focused tools.
- Google Search Console: non-branded impressions, clicks, indexing errors, and the pages that receive search traffic.
- Referral traffic from the three related Kreativ sites.

Set up Search Console as a `kreativtools.com` Domain property with the TXT record supplied by Google. Domain properties require DNS verification and cover all protocols and subdomains.

## Decision rule

Keep the site unchanged if it has a clear strategic use for another Kreativ product or shows meaningful non-branded search or referral traffic. Otherwise, freeze it permanently: keep the domain and repository online, apply only security or compatibility fixes, and do not resume unrelated catalogue expansion. The explicitly approved Test Lab work is exempt.

## Cross-link checklist

Apply these links only after the current unrelated work in the destination repositories is committed or otherwise resolved:

- Kreativ WP: link ecommerce and site-performance content to Image Compress, Image Resize, Image to WebP, and Font to Webfont.
- Kreativ Sound: link audio export or sharing content to Audio to MP3 and Audio Trim.
- Made by Kreativ: link practical file-preparation references to PDF Fill & Sign, PDF Merge, and PDF Split.

Use outcome-focused anchor text such as "compress product images" or "merge PDF handoff files". Link to the specific tool, not the Kreativ Tools homepage.
