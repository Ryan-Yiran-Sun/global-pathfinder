# Institution data schema and update policy

The application separates institution identity from program facts:

- `reviewedSchools`: source-linked planning seeds that may support research candidates. Their category and cost values remain estimates and display their academic year and review date.
- `catalogSchools`: deduplicated institution records whose legal/operating identity, country, city and official homepage are registry-checked. They do not contain fabricated program, cost, requirement or deadline claims and remain excluded from formal recommendations until exact `ProgramRecord` data is added.

Formal recommendations now use a third and stricter layer:

- `reviewedPrograms`: exact undergraduate program records linked to a reviewed institution. A school cannot enter a formal recommendation merely because it has a broad `creative`, `business` or `engineering` tag.

The broad undergraduate catalog uses a separate identity layer:

- `undergraduateProgramIdentities`: exact official undergraduate program name and official URL discovered from the institution's own course page/catalog. This layer proves program identity only and is never scored by the recommendation engine until promoted to a complete `ProgramRecord`.
- `ProgramDiscoverySummary`: discovery-only evidence for institutions where exact official program pages are known but the complete directory has not been enumerated. It must never be displayed or counted as `ProgramCatalogCoverage`.
- `ProgramCatalogCoverage`: institution-level catalog governance with the official catalog URL, catalog year, platform, discovered/verified/excluded counts, check date, methodology and an explicit `complete`, `partial`, `not-started` or `failed` state. One exact program page can never make an institution catalog complete.

## Required fields

| Field | Meaning |
| --- | --- |
| `id`, `name`, `aliases` | Stable identity and multilingual/search aliases |
| `country`, `region`, `city`, `type` | Location and institution classification |
| `strengths`, `curricula`, `tags` | Structured matching attributes |
| `academicThreshold`, `languageThreshold` | Descriptive planning references, never admission promises |
| `tuition`, `living` | Min/max, original currency and stated academic year |
| `deadlines` | Official timing when verified, otherwise explicit pending text |
| `source` | Source label, official URL, check date and exact verification scope |
| `verification` | `verified`, `estimate`, or `needs-review` |
| `institutionIdentity` | OpenAlex/ROR-linked identity, homepage, city, check result and date |
| `programDataStatus` | Whether exact program-level data is verified, partial or not present |
| `disclaimer` | Record-level limitations |

`institutionIdentity.status = verified` means only that the institution and official entry point were confirmed. It must never be presented as proof that tuition, admissions thresholds, deadlines, rankings, visa routes or every program are current. Those claims belong to separate program fields with their own sources and dates.

## Required program fields

Each `ProgramRecord` keeps the exact official name and URL, degree level, campus, duration, intakes, subject areas, specializations, formal `focusProfiles`, curriculum highlights, teaching features, career outcomes, industry/WIL evidence, portfolio and prerequisite status, academic and language requirements, sourced tuition, living-cost estimate, verification date, confidence and caveats.

`reputation.institution` and `reputation.subject` are deliberately separate. Each ranking item stores publisher, edition, rank or band, official/reproducible source URL, check date, confidence and a caveat. Missing or non-reproducible ranks receive no positive signal. Rankings are evidence about reputation or research visibility, not proof of undergraduate teaching quality or admission probability.

The publisher-ranking evidence layer is versioned independently from manually reviewed program records. `institution-rankings.verified.json` stores one row per institution, publisher, ranking, dimension, subject and edition. QS, THE and ARWU must never be blended into one synthetic historical rank; overall, subject, employability and regional tables must also remain distinct. A missing page match is not automatically written as `not-ranked`. That status requires an explicit publisher release table or publisher-provided download proving the institution is absent from that edition.

The current QS overall import covers editions 2023–2027. THE covers complete publisher tables for 2022–2026 via the public `json/ranking_tables/world_university_rankings/{year}` endpoint. U.S. News covers every page of the current 2026–2027 Best Global Universities table and preserves edition-specific historical evidence recovered from original archived publisher tables or institution profiles for 2024–2025, 2022–2023, 2022 and 2021. A historical profile is accepted only when its publisher edition and stable entity ID match the target record; a missing profile remains missing evidence and is never backfilled from the current value. Imports preserve publication/edition, exact/tied/band/not-ranked status, score when published, source URL and check date. Every accepted row must also preserve the publisher's displayed institution name, canonical publisher entity URL/ID, match method and match confidence. This prevents normalized-name collisions such as Queensland University of Technology versus The University of Queensland. `countryRank` is optional and may only be populated when the same publisher record explicitly supplies it. `scripts/import-institution-rankings.ts` validates and merges manifests without deleting other publishers. QS, THE and U.S. News Global drive independent chart tabs; missing editions render as missing evidence, not inferred ranks. Subject rankings use the same schema but set `dimension: subject` and a canonical subject name so the recommendation engine can weight institution brand and discipline strength separately.

The matcher applies hard constraints before scoring: selected/excluded destination, undergraduate level, exact specialization relevance, verified official program link, portfolio/prerequisite eligibility and hard budget. It then evaluates exact specialization, subject strength, institution brand, academic/English eligibility, learning method, career/industry fit and cost feasibility. The student's brand/subject/cost trade-off changes the weights. Rejected candidates are retained as a report audit trail.

## Program identity import

Run `npm run data:discover-programs` to inspect same-domain official sitemaps/course pages. The generic discoverer no longer truncates institutions to 20 records, but it remains a discovery fallback rather than proof that an institution catalog is complete. A discovered record must have an exact bachelor-level title, a readable official HTTPS page, a source date and a school link. It does not inherit any fee, language or admissions assumption. Promote it to `reviewedPrograms` only after those fields have their own official sources.

For a usable recommendation candidate pool, import the institution's full official undergraduate directory rather than a representative page. A catalog import must reconcile the official total or complete listing, canonicalize duplicate URLs, distinguish single/double/vertical awards, retain campus/language/mode when available, and record exclusions with reasons. Use `docs/undergraduate-catalog.example.json` and run `npm run data:import-program-catalog -- --input=...`.

The matcher may use catalog identities to find exact research candidates and prioritize which programs need detailed verification. It still cannot formally score those identities until each exact program has field-level fee, academic/English requirement, curriculum, career and source evidence in a `ProgramRecord`.

For CourseLeaf/Acalog-style catalogs, preserve the complete official index as evidence and reconcile every unique row into one of three states: accepted bachelor identity, explicit exclusion with reason, or unresolved. `complete` is valid only when `discoveredCount === verifiedCount + excludedCount` and unresolved is zero. Page titles such as “Undergraduate Programs List” are not sufficient evidence by themselves because some institutional indexes mix minors, certificates, pre-major paths, graduate degrees and professional programs.

Electron runtime refresh creates a separate `ProgramRuntimeVerification` audit. Current page text may confirm identity, tuition, English, duration or intake. A parser mismatch never silently overwrites the reviewed record; it keeps the dated verified value and flags review. Browser CORS limitations are shown as `not-refreshed`, never as current.

## Safe import workflow

1. Prepare institution records matching `SchoolRecord` and program records matching `ProgramRecord` in `src/types.ts`.
2. Run `npm run data:verify-institutions` to country-match the institution against OpenAlex/ROR-linked metadata and check its official homepage. Resolve any report failures manually before accepting the snapshot.
3. Do not add placeholder fees or generic IELTS claims to institution-only records.
4. Verify admissions, fee and program facts against the exact university program, application-system or government source. Record the exact scope and date.
5. Promote a program to `estimate` or `verified` only after the exact program page, applicant route, fee basis and requirement sources are present.
6. Run `npm run data:validate`, `npm run typecheck`, and review the record in the School Data screen.

Automated collection must respect site terms and robots policies. This project does not include bypasses, protected-site scraping or a claim of live global coverage.
