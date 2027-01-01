# Kreativ Test Lab — Phase 1

Phase 1 was authorized on 2026-12-28 as targeted development within the existing static site. It adds three locally processed tools; it does not change paid or free offline product contents, introduce a backend, or add tracking. The existing website release/version is unchanged pending a verified release.

## Implementation

- `/test-lab/`: landing page and sample library link.
- `/test-lab/file-generator/`: TXT, binary, CSV, JSON, XML, Markdown, HTML, PDF, PNG, SVG, and ZIP fixtures. TXT and binary accept an exact byte size (0–25 MiB per file); other formats create small valid fixtures. Up to 20 files, 50 MiB total raw data. Individual downloads, ZIP for batches, SHA-256 manifest, deterministic seed and identical-copy option. Even with different seeds, fixed repeated patterns and zero-length files may be identical. PDF and ZIP use existing bundled libraries, PNG is a 32×32 generated RGB image.
- `/test-lab/test-data-generator/`: visual schema editor, 11 templates, 20 field types, field names, order, ranges, nullable/unique non-null settings, seeds, 1–5,000 records, maximum 20 fields and 10 MiB output. JSON, CSV, XML and JSON Lines. XML uses `<field name="...">` elements, nested objects are serialized as JSON outside JSON exports; CSV applies basic spreadsheet formula mitigation to text fields. Synthetic names, reserved domains and fictional phone ranges only. This is a test dataset generator, not a population-statistics or real-person data model.
- `/test-lab/file-inspector/`: size, extension, browser MIME, known signatures, possible mismatches, SHA-256, modification time, bounded hex/text previews and JSON report, up to 50 MiB. The limited format detection does not prove validity or safety. No archive extraction, full document parsing, OCR, font table validation or media decoding. Report exports may contain the filename and text preview, so review before sharing.
- Navigation includes the Test Lab tools under Developer & QA, plus a landing page in QA resources. Tools appear in directory, search, favorites and recents; sample pages link to the new tools, offer direct inspection of catalogued public fixtures, and offer generation of new valid fixtures in supported formats. Direct sample inspection fetches only the explicitly selected same-origin public sample and compares its SHA-256 against the existing manifest. No user file is uploaded. Single generated files and datasets can be sent in memory to File Inspector, and JSON/XML datasets can be handed to the existing validators. The original 45 sample files and download URLs are unchanged.

## Architecture and privacy

`test-lab/engine.mjs` contains pure deterministic generation and detection functions, plus local Web Crypto checksums. `test-lab/worker.mjs` handles jobs in a module worker, loads existing local PDF/ZIP libraries only when necessary, and runs all major operations off the UI thread; `test-lab/ui.mjs` owns local form and export state. Cancellation terminates the worker. A generated artifact becomes downloadable only once a successful job returns. Changing settings invalidates existing results. No user file, seed, schema or generated content is transmitted or stored persistently. Only the existing site analytics and tool identifiers for favorites/recent use remain.

The engines require a modern browser with module workers and secure-context Web Crypto (HTTPS or localhost). No backend, remote tokenization or added dependencies. Phase 1 did not alter offline packaging; modules may be reused in future offline, CLI or MCP releases after testing. No claim is made that the new tools already run from `file://`.

## Roadmap

- Phase 0: repository audit, reusable modules, baseline tests and targeted scope — completed.
- Phase 1: generation, inspection, sample/discovery integration and tests — implemented; browser CI verification required before release.
- Phase 2: local AI file preparation — implemented; see [AI-TOOLS.md](AI-TOOLS.md).
- Phase 3: connected workflows — AI Context Builder enhancements and an initial QA Package Builder are implemented. The package builder generates a registration schema with configurable name/age limits, synthetic JSON/CSV data, separately indexed boundary cases and small valid upload fixtures. Remaining potential work: customizable schemas, standalone Data Anonymizer, JSON Compare, Boundary Test Generator, Mock API Generator, controlled file corruption and Markdown Cleaner.
- Phase 4: quality, cross-tool workflows and verified offline packaging evaluation.

## Verification

Run `npm run sync:site`, `npm run samples:validate`, `npm run test:smoke`, `npm run test:unit`, and `npx playwright test tests/e2e/test-lab.spec.js`, then `npm test` before release. Browser tests include downloads, deterministic checksums, multiple formats, local file handoff, privacy and mobile layouts. No product release or deployment is part of this phase.

### Phase 1 verification record

- Baseline unit suite: 25 passing; after implementation: 29 passing.
- Site generation, smoke checks, and all 45 existing public sample validations pass.
- A separate Chromium browser session verified real PDF, PNG, ZIP, SVG and TXT generation; downloaded ZIP file contents matched their manifest and SHA-256 values; custom synthetic data, inspection, local handoffs and public sample checksum comparison worked.
- Browser checks at 390px found no horizontal overflow on the new pages. Axe scans found no WCAG A/AA violations on the Test Lab pages, tool directory, and sample PDF listing in light/dark themes.
- The local automated Playwright launcher was blocked by macOS process permissions in Chromium, Firefox, and WebKit. New and updated test specs are present, but the complete automated browser suite still needs to run in CI or an unrestricted local environment before release.

### QA Package Builder

The first workflow defines required name, age and email fields for a synthetic registration record. Name length (1–100 Unicode code points), integer age range (0–999), record count (1–1,000), seed, upload formats and invalid cases are configurable. The generated ZIP includes the declared rules, reproducible seeded JSON/CSV data, separate boundary/invalid JSON fixtures and case index, small TXT/JSON/PNG/PDF upload files, a README and a manifest of SHA-256 values for each other member. Email validation is a basic syntax check. Expected valid/invalid outcomes derive exclusively from those declared assumptions; they are not claims about a user's system or HTTP responses. The tool does not run tests, accept a custom schema, or produce corrupt upload files. Generation occurs in a cancellable local worker using existing vendor libraries.

Verification: unit tests inspect the complete ZIP, independently validate each expected classification, check hashes and seeded output, and reject invalid inputs. A Chromium browser session built and downloaded a package with all four file formats; actual ZIP members and checksums were verified and the PDF opened with one page. The populated page fit a 390px mobile viewport and axe WCAG A/AA reported no violations in light and dark themes. Run the full cross-browser Playwright suite in CI before release.

### Release-readiness review — December 31, 2026

- Sample validation, smoke checks, all 47 unit tests and `git diff --check` passed. Re-running site synchronization left all 567 checked repository files byte-for-byte unchanged; vendor regeneration introduced no tracked changes. A local scan found no missing local links in the site's HTML pages.
- A separate Chromium session checked all 38 directory entries and category filters, the new routes at mobile width, and a Test Data Generator → File Inspector handoff. A separate WebKit 27.2 session checked mobile layouts on all 12 new Test Lab and AI Tools pages, DOCX extraction, Context Builder redaction, and QA Package Builder generation. Axe WCAG A/AA checks found no violations on those 12 pages in light and dark themes in that WebKit session.
- The project Playwright runner could not start any of the three local browsers: Chromium reported a macOS Mach-port permission denial, while Firefox and WebKit aborted during startup. The independent browser tool's Firefox session was unusable. These targeted browser checks are not a full Playwright run; Firefox and automated cross-browser CI remain release gates. Lighthouse and offline-package release checks have not been completed in this review.
- The new source directories, documentation, and tests are still untracked; they must be included deliberately in a future commit. An unrelated local `.codex/config.toml` is also untracked and should be reviewed separately rather than added accidentally.
