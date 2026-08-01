# Global PathFinder Agent

Global PathFinder Agent is a privacy-first, multi-country undergraduate planning workspace for international K12 students and families. It uses a local rules engine—not a simulated AI call—to run a dynamic Socratic interview, build a typed student profile, compare sourced institution records and produce an actionable strategy report.

`codebuddy-chat-web` was not available in the execution environment, so the project uses the requested equivalent stack: React, TypeScript, Vite, Tailwind CSS and Electron.

## Run

Requires Node.js 20+ and npm.

```bash
npm install
npm run dev
```

Open the Vite URL (normally `http://localhost:5173`).

`npm run dev` belongs to the current terminal session. To keep the local URL available after closing or restarting Codex, use the detached local server:

```bash
npm run app:start
npm run app:status
```

It serves `http://127.0.0.1:5173/` independently and can be stopped with `npm run app:stop`. After a full computer reboot, run `npm run app:start` again. The packaged Electron application loads its bundled files and does not depend on localhost.

Electron development:

```bash
npm run electron:dev
```

Production web build and preview:

```bash
npm run build
npm run preview
```

### Evidence delivery architecture

The verified program, fee, requirement and ranking snapshots remain the auditable source of truth in `src/data/*.verified.json`, but they are never imported into the browser bundle. `npm run data:generate-shards` deterministically joins them by canonical `schoolId` and writes deployment assets under `public/data/evidence/schools/`, plus a small coverage manifest under `src/data/generated/`.

- The welcome page and interview load no institution evidence payloads.
- Report generation preloads every institution in the student's selected destinations before the local matcher runs. Data coverage is therefore not used as a shortcut for omitting less familiar candidates.
- The school explorer uses the lightweight manifest for counts and catalog status, then fetches only the selected institution's shard.
- Browser and Electron builds use the same relative asset paths, so packaged desktop use remains offline-capable.
- The largest generated shard is checked during build and currently remains below Cloudflare's 25 MiB single-asset limit. The production JavaScript bundle no longer contains the roughly 170 MiB evidence snapshots.

Any update to the source snapshots is included automatically by `npm run dev`, `npm run build`, and Electron scripts through `data:prepare-runtime`. Do not edit generated shards directly.

Desktop packaging:

```bash
npm run electron:pack   # unpacked application for local verification
npm run electron:dist   # DMG/ZIP on macOS, NSIS on Windows, AppImage on Linux
```

Electron is pinned to `43.2.0`, the version used for the verified unpacked macOS ARM64 build, rather than resolving `latest` during every package run.

Quality checks:

```bash
npm run lint
npm run typecheck
npm run test
npm run data:validate
```

Data maintenance commands:

```bash
npm run data:verify-institutions  # ROR identity + official-domain access snapshot
npm run data:discover-programs    # cache-first exact undergraduate names/links; skips saved schools
npm run data:discover-programs:refresh # explicitly refresh saved discovery pages
npm run data:import-program-catalog -- --input=docs/your-school-catalog.json
npm run data:catalog:qut          # QUT recursive fixed-point catalog; reuses 244 saved exact pages
npm run data:catalog:uq           # UQ filtered official program finder adapter
npm run data:catalog:anu          # ANU official API + exact program fee/status adapter
npm run data:catalog:batch -- --country=Australia --concurrency=3
npm run data:catalog:batch -- --retry-failed-only
npm run data:catalog:batch -- --school=catalog-united-states-49 --reimport-complete
npm run data:audit-pages:batch -- --workers=3 --request-concurrency=4 # replay cached exact pages across institutions; add --refresh only when official pages must be reread
npm run data:identify-platforms   # parallel platform identification; saved successes are never reread
npm run data:identify-platforms:retry # retry only unresolved platform pages with official-URL render fallback
npm run data:cost:qut             # import saved exact official QUT fee evidence only
npm run data:cost:qut:refresh     # retry only unresolved exact QUT fee pages
npm run data:coverage-ledger      # rebuild the 284-school unresolved work ledger
npm run data:acquisition-queue    # rebuild the persistent catalog/fee/requirements/ranking queue
npm run data:platform-batches     # group pending institutions by reusable official-site/data family
npm run data:catalog:polyu        # reconcile all four PolyU applicant-route directories from cache (add -- --refresh to refresh all 16 official pages)
npm run data:catalog:adelaide     # reconcile Adelaide University's complete official Degree search from 13 cached pages
npm run data:fetch-priority-catalogs # fetch six official directory entry pages concurrently; cache hits skip network unless -- --refresh is supplied
npm run data:catalog:trinity      # reconcile Trinity's official 121-row undergraduate A-Z
npm run data:catalog:sfu          # reconcile SFU's official single-page Undergraduate Admission A-Z
npm run data:catalog:loughborough # reconcile Loughborough's complete 2027-entry undergraduate course cards
npm run data:catalog:stirling     # reconcile Stirling's active server-rendered undergraduate listing
npm run data:catalog:exeter       # reconcile Exeter's complete 2027-entry subject-grouped A-Z
npm run data:catalog:tu-dublin    # classify all TU Dublin A-Z rows by exact-page Award and NFQ level
npm run data:catalog:ontario-tech # reconcile the complete official programs.json-backed undergraduate view
npm run data:catalog:binghamton  # reconcile every Undergraduate-linked row in Binghamton's official finder
npm run data:catalog:ucalgary    # reconcile UCalgary's complete Undergraduate / All-results finder
npm run data:cache-pages:ontario-tech -- --concurrency=8 # fetch only missing current exact pages; cache hits make reruns offline-fast
npm run data:audit-pages:ontario-tech # offline-replay the 142 cached exact pages into field-review candidates
npm run data:audit-pages:exeter   # cache and audit every retained Exeter exact course page
npm run data:fetch-shared:exeter  # cache Exeter language profiles and application guidance once
npm run data:fields:exeter        # import exact Exeter fees and five application-field slots
npm run data:import-rankings -- --input=docs/verified-ranking-file.json
npm run data:rankings:the:build # cache-first, concurrent reconciliation of THE 2022–2026 complete tables
npm run data:rankings:the:refresh # explicitly refresh all five THE publisher tables
npm run data:rankings:the       # import the generated THE manifest
npm run data:rankings:usnews:build # refresh the complete current table and resume four archived publisher editions
npm run data:rankings:usnews    # import only edition-specific U.S. News evidence; no historical backfill
```

## What works without an API key

The default `LocalPlanningEngine` is the complete product path:

- typed `StudentProfile` with unknown / inferred / confirmed states plus raw evidence, confidence and source;
- a professional interview bank covering more than 40 variables, with a strict 28-variable report gate and conditional curriculum / prerequisite follow-ups;
- multi-intent free-text parsing that can update countries, exclusions, budget and scope, curriculum, subject-by-subject results, tests, majors and goals from one answer; recent Mathematics/Physics/English and other key results remain structured evidence instead of disappearing inside a transcript summary;
- no invented fallback budget or score: ambiguous critical inputs remain unresolved and are asked again;
- exact-program matching: broad institution tags never substitute for a verified degree name, curriculum and official program URL;
- curriculum-aware academic positioning, prerequisite/portfolio checks and separate institution-brand, subject-strength, exact-specialisation, learning-model, career and cost-feasibility evidence;
- `priorityTradeoffs` is a real ranking control: brand-first, subject-fit-first, cost-first and balanced portfolios use different weights and produce different orders;
- structured competition, research, summer-school, internship, leadership and portfolio evidence, evaluated by application system rather than treated as universally valuable;
- grade-specific planning: Grades 9–10 receive next-year IB/A-Level course decisions tied to real school options, subject-level attainment, teacher judgment and exact-program prerequisites, plus term reviews and evidence-based competition/summer/community planning; Grade 11 and later receive an exact school × program × route × requirements × official-timing execution matrix;
- every named Grade 11 target is a mandatory execution check: matching exact programs enter the deadline worklist, while an unresolved program creates a visible owner/action item rather than silently dropping the university;
- official application evidence can expose multiple dated milestones from one program record while internal workback windows remain separately labelled planning targets;
- counselor workflow: transcript, teacher assessment, counselor assessment, course-option sheets and activity records can be added locally, while the report surfaces a dedicated counselor verification checklist instead of hiding evidence gaps;
- a five-part student evidence audit separates academic records, subject fit, activity outcomes, school-context evaluation and family constraints, then states the planning impact, next evidence action and the next decision gate before a shortlist can be frozen;
- destination-constrained portfolio construction: every selected country receives coverage when reviewed data permits, excluded countries never appear, and hard-budget options cannot be padded with infeasible schools;
- a 6–12 month action plan and Markdown report generation.

The automated regression suite specifically covers the earlier failure modes: Australia mentioned inside another answer, "Australia only / exclude the UK", unknown budgets, premature report readiness, 28/28 displaying as 100%, excluded-country leakage, QUT appearing for a matching Australia-media profile, exact program URLs, generic-tag suppression and hard-budget no-result audits.

`CodeBuddyProvider` and `OpenAICompatibleProvider` are deliberately inactive adapters. They do not make network calls or block the core experience. Credentials entered in Settings are stored locally; a production deployment should add encrypted OS credential storage before enabling a provider.

## Internationalization and currencies

Simplified Chinese, Traditional Chinese and English cover navigation, questions, choices, explanations, reports, states and settings. The display currency can be CNY, USD, GBP, CAD, AUD, HKD, SGD or EUR; source amounts remain in their original currency.

Exchange rates refresh automatically on application startup and immediately before report generation from Frankfurter's current versioned public endpoint (`api.frankfurter.dev/v1`, ECB reference-rate based). The exact rate snapshot used by a generated report is saved with that report, including source, status and ECB business-day date. If the request fails, it visibly uses the dated cache or the bundled `2026-07-22` ECB reference snapshot. ECB reference rates are latest-business-day estimates, not intraday trading or payment quotes. Endpoint migrations must be treated as refresh failures and updated in code; the application never labels a silently retained cache as live.

## Institution data and provenance

The initial dataset has three layers:

- 45 source-linked, program-category seed institutions across the US, UK, Canada, Australia, Hong Kong, Singapore and continental Europe. Fee figures are clearly labelled estimates for 2025–26 and each record links to the institution's official admissions surface.
- a deduplicated global directory whose institution identities, locations and official homepages are checked through OpenAlex metadata with linked ROR identifiers, plus a dated homepage reachability audit. Institution-level records contain no invented fee, deadline, IELTS or program claims and are excluded from formal recommendations.
- a program-level reviewed layer used by the formal matcher. The current high-detail tranche covers QUT, UTS, RMIT, Deakin, Macquarie and the University of Melbourne Australian communication/media pathways, checked on `2026-07-23`, including exact course/major hierarchy, URLs, campuses, duration, intakes, curriculum, requirements, tuition basis, industry/WIL evidence, formal specialisation profiles, institution-brand evidence, subject-strength evidence and caveats.
- a broad undergraduate identity layer generated from official course pages and catalogs. These records expand what families can browse by exact degree name and link and now participate in subject retrieval and the report's exact-program research queue. They are promoted to the fully scored comparison only after fee, requirement, curriculum and evidence fields are completed.
- a separate program-fee evidence layer. Each record is joined to one exact catalog URL and stores audience, original currency, amount/range or official non-monetary status, academic year, study-load basis, verbatim statement, source URL and check date. Institution averages are never used as a missing program fee.
- a publisher-specific ranking evidence layer. QS contains 2023–2027 publisher rows; THE contains complete 2022–2026 publisher-table reconciliation for every one of the 284 institutions; U.S. News contains the complete 2026–2027 table reconciliation plus 696 institution/edition records recovered from the original 2024–2025, 2022–2023, 2022 and 2021 publisher pages. Exact/tied/band/not-ranked state, publisher entity identity, source and check date are preserved. A partial badge describes only that institution's edition-history coverage. Different methodologies stay independently visible and are never presented as one synthetic rank.

Program coverage is governed at institution-catalog level. One or more exact pages without institution-wide enumeration are `discovery-only`, never `partial` catalog coverage and never a catalog denominator. `ProgramCatalogCoverage` stores the official catalog, catalog year, platform, discovered/verified/excluded totals, method and a `complete | partial | not-started | failed` state. Use `docs/undergraduate-catalog.example.json` as the import manifest shape; `complete` is accepted only when the manifest reconciles the official result total or full listing.

Current catalog passes checked through `2026-07-29` (`Asia/Hong_Kong`):

- Monash: 152 official current records, reconciled against 56 undergraduate single-degree results and 96 double/vertical-degree results. This result set is marked complete.
- Deakin: all 112 results across the 10-page official undergraduate search were reconciled to 112 unique exact course URLs. This result set is marked complete.
- RMIT: all 122 results across the official 13-page Undergraduate degree filter were reconciled to 122 unique exact program URLs, including the diploma and online routes returned inside that filter. This result set is marked complete.
- UTS: the official course API returned 445 all-level records. Its Undergraduate study-level subset contains 190 results; 154 current Bachelor URLs were retained and 36 non-Bachelor undergraduate pathways were explicitly excluded. This result set is marked complete.
- QUT: recursive fixed-point traversal reconciles 251 official exact-course URLs as 244 current unique bachelor identities plus 7 explicit invalid/retired/alias exclusions, with 0 unresolved. All 244 current pages are cached; fee coverage is 244/244 and the five application fields are 1,220/1,220. Parent/choice pages with no independent fee or requirement publication preserve that official non-publication state instead of inheriting a child specialisation.
- UQ: 157/157 exact 2027 international undergraduate program cards across all six official filtered result pages.
- ANU: all 96 rows returned by the 2026 official Undergraduate catalogue API are reconciled. All 96 exact program pages also have an official international fee amount or an explicit official non-applicable rule; exit-only awards and student-visa-ineligible concurrent diplomas receive no invented fee.
- Swinburne: the five current official Funnelback bachelor/double/honours facets are fetched in parallel, then reconciled into 243 canonical award/specialisation identities with 0 unresolved. Local/international audience mirror URLs are collapsed, while `CourseSubtitle` is retained as the exact direction (for example `Bachelor of Media and Communication (Social Media)`, `Journalism`, and `Cinema and Screen Studies`).
- UNSW: all 21 pages of the official live Undergraduate-filter result set are cached and reconciled. The published 203 rows resolve to 195 exact Bachelor identities plus 8 explicit diploma/preparation exclusions, with zero unresolved. Campus-distinct routes retain distinct URLs; the broader 484 view-all value is explicitly not treated as the Undergraduate denominator.
- Flinders: the server-rendered official All study areas directory publishes all six category groups in one response. All 453 displayed rows are reconciled as 147 Bachelor identities, 29 named undergraduate majors and 277 explicit non-bachelor or exact-repeat exclusions, with zero unresolved. Shared parent pages use distinct canonical major keys rather than collapsing different named specialisations.
- UNBC: the official directory provides independent Degree-grouped and alphabetical Program views. Both are fetched concurrently and must agree exactly on all 50 program names, degrees, campuses and URLs before import; any divergence fails the run.
- Harvard College: the current official Concentrations page has a live 49-result counter and 49 rendered accordion rows. All names, B.A./B.S. options, divisions and exact targets are retained. A stale meta description that still says 50 is documented but never used to invent a concentration.
- Audencia: the official Undergraduate page's named Our Bachelor Programs section currently exposes Bachelor In Management and Global BBA. Both cards and exact destination URLs are retained; graduate, executive and short-course menus outside that section do not enter the undergraduate denominator.
- NEOMA: the official Undergraduate Programmes page states a three-program denominator and renders matching cards for Global BBA, TEMA and Bachelor in Services Management. Track labels remain attached to their parent award instead of being inflated into separate degrees.
- Erasmus University Rotterdam: all three pages of the official bachelor finder are fetched concurrently and cached. Its published 28-result denominator reconciles to 28 exact bachelor identities, 0 exclusions and 0 unresolved.
- Radboud University: all three pages of the official bachelor finder are fetched concurrently and cached. Its published 52-result denominator reconciles to 52 exact bachelor identities, 0 exclusions and 0 unresolved; same-name Dutch/English routes remain distinct because their official URLs and teaching languages differ.
- EPFL: the official Bachelor’s programs page contains 13 unique exact programme links in one complete listing. All 13 are retained without inferring teaching language, fees or admission requirements from institution-level information.
- University of Glasgow: the official 2027 Degree programmes A-Z page reconciles 139 unique exact course pages. Official multi-award labels such as BSc/MSci stay attached to one course identity instead of being duplicated into synthetic programmes.
- University of Cambridge: the official Courses for 2027 entry directory reconciles 32 degree courses from 33 Subject A-to-Z rows. The separately labelled pre-degree Foundation Year is an explicit exclusion; navigation outside that course list never enters the denominator.
- University of Liverpool: all 252 server-rendered cards in the official Undergraduate Courses A-Z are reconciled. Each identity preserves the official award label and, when published, UCAS code and full-time duration; the standalone postgraduate MArch card is explicitly excluded.
- University of Strathclyde: the official page contains 260 unique `/courses/undergraduate/` cards. The 258 cards explicitly labelled Undergraduate become exact identities; two summer-project cards sharing the route prefix are explicit non-degree exclusions. UCAS codes are retained only when published.
- University of Sussex: the live subject accordion contains 375 rows spanning September 2026 and eight explicitly labelled 2027-entry routes. These reconcile to 176 exact project URLs; 199 cross-subject repeats are explicit duplicate-row exclusions, while award, placement, foundation and integrated variants stay attached to their exact official URL.
- Trinity College Dublin: the official A-Z publishes a complete `Results 1–121 of 121` denominator. It reconciles to 120 exact undergraduate course identities plus one explicit Diploma exclusion, with published duration and places retained only as context rather than admission probability.
- Simon Fraser University: the official Undergraduate Admission A-Z contains 207 unique exact program routes. It reconciles to 205 program identities and two explicit certificate exclusions; combined, dual and accelerated routes remain separate only where SFU publishes separate names and URLs.
- Loughborough University: all 124 cards in the dedicated 2027-entry undergraduate A-Z are retained with their printed BSc/BEng/integrated-master qualification and unique exact URL.
- University of Stirling: the dedicated active undergraduate listing contains 63 exact current/future-intake cards with start date, study mode and delivery metadata. Withdrawn links that survive only in navigation do not enter the active denominator.
- University of Exeter: all 279 official 2027-entry subject rows reconcile to 223 unique undergraduate-entry degree pages, 54 cross-subject duplicate rows and two explicit pathway exclusions. Its exact-page audit is cache-first, uses bounded concurrency, prints resumable progress and supports `--limit` / `--match` probes before a full run. All 223 exact page identities, fees and five application fields are closed: annual and total-program fees are kept separate, 20 UK-only routes are explicitly international-inapplicable, three ZJUT routes retain official non-publication where Exeter prints no fee, and seven selection exceptions come only from the admissions section. Keyword hits remain triage rather than verified evidence.
- Technological University Dublin: all 214 official Undergraduate A-Z rows have cached exact pages. Exact Award and NFQ fields reconcile them to 202 Level 7/8 bachelor or formal add-on/advanced-entry degree identities plus 12 explicit NFQ Level 6, higher-certificate, foundation or special-purpose exclusions, with zero unresolved. Qualification level is never inferred from the URL or course name.
- Ontario Tech University: the official `programs.json`-backed finder is the denominator, not navigation links. All 147 rows for official program types `1,3` are retained in one cacheable snapshot and reconciled to 142 current bachelor identities plus five explicit exclusions: two pending-ministry-approval future programs, two undergraduate diplomas and the one-semester Pre-Engineering transition route. Bachelor-awarding college-transfer, bridge, GAS-transfer and advanced-entry routes remain separate exact identities. Exact-page fees and application fields are still independent closures.
- Binghamton University: the complete official Academic Program Finder exposes 73 distinct cards with exact Undergraduate detail links. Structured degree labels reconcile them to 53 current BA/BS/BFA/BSW/MusB program identities plus 20 explicit minor/certificate/graduate-only exclusions, with no inference from page names or URLs.
- University of Calgary: the official Undergraduate finder is captured with `Items per page = All`, producing a 100-row denominator. It reconciles to 92 bachelor-awarding named programs plus the formal Undeclared (Arts) BA entry route; seven MArch/MEDes/MLA/MPlan/JD/MD/DVM rows are explicit non-bachelor exclusions.
- Dublin City University: every one of the 86 rows in the official faculty-grouped Undergraduate Course Listings tab is reconciled. The current result contains 79 exact degree or formal bachelor-entry identities and 7 explicit exclusions for foundation, certificate, higher-diploma, single-module, unavailable-2026-entry and exact-duplicate rows.
- Existing institutions with exact program-page discoveries but no complete enumeration remain `discovery-only`. Those records prove the named programs exist; they do not imply catalog coverage.

In Electron, report generation re-fetches the shortlisted official program pages through a restricted HTTPS allowlist. Browser development mode uses the same allowlist through a Vite same-origin development proxy, so it can perform the same read-only pre-report check without bypassing browser CORS. It records the fetch time and only marks fields confirmed when current page text can be detected reliably. A parse mismatch never silently overwrites reviewed data; it retains the last verified value and flags the record for review. Static production hosting must provide an equivalent controlled server-side proxy or use the Electron shell; it must not claim that a browser-only fetch succeeded when it did not.

Institution identity verification and program verification are deliberately separate. An official homepage and registry identity do not prove current tuition, admission requirements, subject rankings, deadlines or visa outcomes. Other regions still need the same program-level verification before they can produce formal program recommendations; when coverage is absent, the report shows a data gap rather than falling back to generic schools. Institution seeds retain their stored review dates, while each program has its own source check date. See `docs/SCHOOL_DATA_SCHEMA.md`, rerun `npm run data:verify-institutions` for a fresh identity snapshot, then run `npm run data:validate` before accepting an update.

Recommended maintenance cadence:

1. Recheck admissions routes and program prerequisites before each application cycle.
2. Recheck tuition, housing and living estimates at least annually.
3. Recheck deadlines and visa/post-study policy only against official university, application-system or government pages.
4. Preserve the original currency, academic year, exact source scope and check date.

The workflow respects official catalogs and bounded public reads. When an official page blocks automated text retrieval, the maintenance adapter may use a read-only rendering of the same official URL, preserves the official URL as the source, records failures, and never upgrades an incomplete pass to `complete`.

Fee coverage uses an equally strict invariant: `catalog programs = fee evidence + explicit exclusions + unresolved`. A school is fee-complete only when its undergraduate catalog is complete and unresolved is zero. Discovery-only fees remain useful evidence but do not create an institution-wide percentage. QUT, UQ, Exeter and the other field-complete institutions preserve exact official amounts or explicit official non-publication/non-applicability state; none use an institution average to fill a missing program fee.

Ranking maintenance is similarly resumable. The checked QS 2023–2027 manifest lives in `docs/qs-world-rankings-2023-2027.verified.json`. The THE adapter caches each complete publisher JSON table for 2022–2026, fetches only missing years in a bounded parallel batch, and replays parser or entity-matching fixes entirely from disk; use the explicit refresh command only when a publisher edition must be reread. It reconciles all 284 institutions, so an absent institution can be stored explicitly as `not-ranked` rather than guessed from a partial page. The U.S. News adapter reads all 261 pages / 2,604 rows of the current 2026–2027 table, then resolves earlier evidence by stable U.S. News entity ID against archived original edition tables and institution pages. Each historical page must declare the expected publisher edition and matching entity ID before its world rank, country rank, tie status or score is accepted. The current cache-backed rebuild contains 696 historical institution/edition records across the 2024–2025, 2022–2023, 2022 and 2021 releases. The historical adapter resumes complete archived pagination, rejects pages whose edition count proves they belong to another release, understands both current page-context payloads and legacy publisher result markup, and can target an edition/page range without discarding other imported editions. Missing historical pages remain missing evidence—not `not-ranked` and never a copied current value. Cached page/entity files make reruns resume from unresolved rows. Import is an authoritative replacement for the publisher/ranking/dimension/target-year scope, so corrected manifests remove stale rows instead of leaving them behind. Unique institution names and publisher entity IDs are checked before write and again by full validation, preventing cross-institution rank reuse. The report and school detail expose selectable QS / THE / U.S. News history charts, edition nodes, world rank, local rank when published, source drawers and original links. Add ARWU and subject manifests through the same typed importer as independent series.

Hong Kong remains the canonical admissions destination key in the planning model, but every school location is rendered with sovereign context: `香港 · 中国`, `香港 · 中國`, or `Hong Kong · China`. This prevents the former duplicated `Hong Kong · Hong Kong` label without collapsing Hong Kong-specific admissions, fee, visa and destination logic into mainland-China rules.

New project/detail adapters should reuse `scripts/lib/resumable-program-evidence.ts`: it imports saved official pages first, selects only unresolved canonical program URLs, caches a successfully fetched page before parsing, and preserves explicit failure reasons. Parser improvements therefore replay local evidence without another request. Shared official reads are request-deduplicated in process, written atomically, and retry only transient network/HTTP failures (408/425/429/5xx), respecting `Retry-After`; permanent 4xx responses are not repeatedly hammered. `data:fetch-priority-catalogs` batches independent official catalogue entry pages with `Promise.allSettled`, preserves successful atomic caches when one site fails, and is cache-only on ordinary reruns; `--refresh` is the explicit network path. `data:audit-pages:batch` replays several completed exact-page caches concurrently, while preserving a separate bounded per-institution request limit for explicit refreshes. Multi-page directory adapters fetch independent official pages concurrently, assert every published range/total and cache each page atomically. `data:catalog:batch` now runs those adapters in staging mode: each worker writes one already-validated reconciliation file, then the parent performs one bulk transaction against the ~31 MB catalog snapshot. This avoids reparsing and rewriting the whole snapshot once per school while preserving each institution's audit and strict denominator invariant. It skips complete snapshots by default; `--reimport-complete` exists for cache-only regression/benchmark runs, and `--school=<id>` targets one registered adapter. `data:fields:batch` independently skips field-complete institutions and uses locked atomic writes. `data:identify-platforms` adds a separate platform dispatch layer: it reads official pages with global concurrency and per-domain throttling, persists direct/rendered evidence, identifies CourseLeaf, Acalog, Coursedog, Drupal, AEM, Funnelback, Terminalfour and custom families, and outputs adapter-ready or review-required batches. A platform signature never establishes completeness; the full catalog still needs `discovered = verified + excluded + unresolved` with `unresolved = 0`. `docs/program-evidence-platforms.example.json` defines the intended shared platform families.

`data:platform-batches` is the throughput layer above individual adapters. It regenerates `docs/catalog-platform-work-batches.json`, excludes every completed institution, and groups the remaining queue by reusable official platform/data family. This prevents the former one-school-at-a-time ordering while preserving institution-specific denominators and audit records. Exact-page retrieval remains cache-first and reports cache hits versus network fetches so repeated work is visible rather than silently repeated. Ontario Tech validates the accelerated sequence end to end: one structured directory response closes the denominator, one bounded-concurrency pass caches every retained exact page, and all later parser/audit iterations replay those files offline.

Institution-domain identity is checked before any platform evidence enters an automated batch. This guard exposed a legacy entity error where University of South Australia had been matched to Flinders University. Current UniSA admissions are now treated as part of Adelaide University following the official 2026 merger; legacy UniSA publisher rankings remain historical evidence and are not transferred to Flinders or presented as Adelaide University's current rank.

## Privacy and persistence

Profiles, conversations, settings, cached rates and reports are stored in browser `localStorage` by default. Nothing is uploaded by the application. Clearing browser/app data removes records that have not been exported. Markdown export and browser/Electron PDF export are available; Electron uses `webContents.printToPDF`, while browser export uses a dedicated A4 print stylesheet.

The sample report is an isolated, read-only demonstration. Opening or leaving it does not replace the active student profile, current question, conversation, or saved session.

## Project layout

```text
src/features/onboarding     Welcome journey
src/features/conversation   Socratic interview UI
src/features/profile        Live student profile radar
src/features/report         Report preview, charts and exports
src/features/schools        Search, governance and source details
src/features/history        Local report archive
src/features/settings       Locale, theme, currency, rates and providers
src/services                Local engine, parser, rates and persistence
src/data                    Interview bank and institution records
src/i18n                    Complete application messages
electron                    Secure desktop main/preload processes
docs                        Data schema and import sample
```

## Current boundaries

- Recommendation-grade detail is currently deepest for the Australian communication/media tranche. Catalog identities are much broader but are not silently promoted to full recommendations until exact fees, requirements, curriculum, outcomes and field-level sources are present.
- Formally matched deep-program costs retain their program-level source and academic year. Catalog-only research candidates show “fee pending” until exact evidence exists; the app does not substitute the school's planning range. Living costs and personal/one-time expenses remain estimates unless separately sourced.
- Reach / Match / Safer tiers are portfolio heuristics, not admission probabilities or guarantees.
- Visa, work and residence information is intentionally general; current government policy controls.
- Browser PDF export depends on the system print dialog. Electron can save PDF directly.
- External LLM adapters need user-supplied credentials and implementation of the chosen provider's current API contract; they are optional enhancements, not missing core functionality.
- Public desktop distribution still requires the publisher's macOS/Windows code-signing and notarization credentials. The verified unpacked macOS ARM64 application is intentionally unsigned.
