import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { allSchools } from '../../src/data/schools'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { canonicalCatalogUrl, catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

const schoolId = 'catalog-united-states-10'
const schoolName = 'University of Michigan'
const catalogUrl = 'https://admissions.umich.edu/academics-majors/majors-degrees/'
const evidencePath = resolve(process.cwd(), 'docs/catalog-evidence/michigan/current-majors-degrees.md')
const auditPath = resolve(process.cwd(), 'docs/michigan-undergraduate-catalog-audit.json')
const checkedAt = currentHongKongDate()

const main = async () => {
  const school = allSchools.find(record => record.id === schoolId)
  if (!school || school.name !== schoolName) throw new Error(`Michigan application identity mismatch (${school?.name || 'missing'}).`)
  const markdown = await readFile(evidencePath, 'utf8')
  const section = markdown.slice(markdown.indexOf('### List of Majors & Degrees'))
  const rows = [...section.matchAll(/^\| \[([^\]]+)\]\(([^)]+)\) \| ([^|]+) \|$/gm)].map(match => ({ name: match[1], url: canonicalCatalogUrl(match[2]), school: match[3].trim() }))
  const keys = new Set(rows.map(row => `${row.name}::${row.school}`))
  if (rows.length !== 156 || keys.size !== 156) throw new Error(`Michigan denominator drift: expected 156 unique official rows, received ${rows.length}/${keys.size}.`)
  const exclusions = rows.filter(row => row.name === 'Secondary Mathematics Teaching Certificate (Sub-major of Mathematics)').map(row => ({ officialName: row.name, url: row.url, reason: 'Teaching certificate row; not an awarded bachelor major or degree' }))
  const records = rows.filter(row => row.name !== 'Secondary Mathematics Teaching Certificate (Sub-major of Mathematics)').map((row, index): UndergraduateProgramIdentity => ({
    id: `program-${schoolId}-${catalogSlug(`${row.name}-${row.school}`)}-${String(index + 1).padStart(3, '0')}`,
    schoolId,
    officialName: row.name,
    degreeType: 'Undergraduate major or degree',
    subjectAreas: catalogSubjectAreas(row.name),
    programUrl: row.url,
    sourceUrl: catalogUrl,
    sourceName: `${schoolName} Office of Undergraduate Admissions official Majors & Degrees list`,
    checkedAt,
    status: 'verified-identity',
    discoveryMethod: 'official-course-catalog',
    confidence: 0.99,
    note: `Exact identity from the complete official undergraduate admissions Majors & Degrees list. School/college: ${row.school}. The directory includes direct-entry, preferred-admission, upper-level, major and sub-major routes and explains those pathways on the same page; no unprinted award credential is inferred.`,
    canonicalProgramKey: `${row.name}::${row.school}`,
    catalogAcademicYear: 'Live official directory checked 2026-07-31',
    catalogSourceUrl: catalogUrl,
    campus: school.city,
    teachingLanguage: ['English'],
    attendanceMode: 'unknown',
    deliveryMode: 'unknown',
    currentStatus: 'current',
  }))
  const result: CatalogReconciliation = {
    schoolId,
    schoolName,
    catalogUrl,
    expectedDomains: ['admissions.umich.edu', 'umich.edu', 'docs.google.com'],
    catalogAcademicYear: 'Live official directory checked 2026-07-31',
    platform: 'University of Michigan official undergraduate admissions Majors & Degrees directory',
    sourceUrls: [catalogUrl],
    checkedAt,
    discoveredCount: rows.length,
    records,
    exclusions,
    unresolved: [],
    methodology: 'Reconciled every unique Program + School/College row in the Office of Undergraduate Admissions complete Majors & Degrees table. All listed undergraduate majors, degrees and sub-majors were retained as exact identities, including separately governed same-name routes; the one explicitly named teaching certificate was excluded.',
    note: `${rows.length} official rows = ${records.length} verified undergraduate identities + ${exclusions.length} explicit exclusion + 0 unresolved.`,
  }
  await writeCatalogAudit(auditPath, result)
  if (!process.argv.includes('--audit-only')) await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName} catalog complete: ${records.length} verified + ${exclusions.length} excluded + 0 unresolved = ${rows.length} official rows.\n`)
}

await main()
