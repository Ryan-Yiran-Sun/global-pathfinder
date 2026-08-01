import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { allSchools } from '../../src/data/schools'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { canonicalCatalogUrl, catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

type EvidenceSnapshot = {
  schoolId: string
  schoolName: string
  catalogUrl: string
  catalogAcademicYear: string
  checkedAt: string
  discoveredCount: number
  methodology: string
  rows: Array<{ name: string; url: string; classification: 'accepted-bachelor-major' }>
}
const configurations = {
  brandeis: {
    schoolId: 'catalog-united-states-31',
    schoolName: 'Brandeis University',
    expectedDomains: ['brandeis.edu'],
    evidencePath: 'docs/catalog-evidence/brandeis/2026-27-provisional-undergraduate-majors.json',
    auditPath: 'docs/brandeis-undergraduate-catalog-audit.json',
    platform: 'Official provisional University Bulletin undergraduate Majors section',
  },
} as const
const key = process.argv.find(argument => argument.startsWith('--institution='))?.slice('--institution='.length) as keyof typeof configurations | undefined
if (!key || !configurations[key]) throw new Error(`Usage: tsx scripts/adapters/official-major-section.ts --institution=${Object.keys(configurations).join('|')}`)
const configuration = configurations[key]
const checkedAt = currentHongKongDate()

const main = async () => {
  const evidence = JSON.parse(await readFile(resolve(process.cwd(), configuration.evidencePath), 'utf8')) as EvidenceSnapshot
  const school = allSchools.find(record => record.id === configuration.schoolId)
  if (!school || school.name !== configuration.schoolName) throw new Error(`${key}: application school identity mismatch.`)
  if (evidence.schoolId !== configuration.schoolId || evidence.schoolName !== configuration.schoolName || evidence.discoveredCount !== evidence.rows.length) throw new Error(`${key}: evidence identity/count mismatch.`)
  const identityKeys = new Set<string>()
  const records = evidence.rows.map((row, index): UndergraduateProgramIdentity => {
    if (row.classification !== 'accepted-bachelor-major') throw new Error(`${key}: unexpected row classification for ${row.name}.`)
    const url = canonicalCatalogUrl(row.url)
    const identityKey = `${catalogSlug(row.name)}::${url.toLowerCase()}`
    if (identityKeys.has(identityKey)) throw new Error(`${key}: duplicate major identity ${row.name}.`)
    identityKeys.add(identityKey)
    return {
      id: `program-${configuration.schoolId}-${catalogSlug(row.name)}-${String(index + 1).padStart(3, '0')}`,
      schoolId: configuration.schoolId,
      officialName: row.name,
      degreeType: 'Bachelor-level undergraduate major (award designation varies by program)',
      subjectAreas: catalogSubjectAreas(row.name),
      programUrl: url,
      sourceUrl: evidence.catalogUrl,
      sourceName: `${configuration.schoolName} ${evidence.catalogAcademicYear} official undergraduate Majors section`,
      checkedAt,
      status: 'verified-identity',
      discoveryMethod: 'official-course-catalog',
      confidence: 0.98,
      note: 'Exact major identity retained from the current official undergraduate Majors section. Some distinct majors intentionally share a departmental subject page; no BA/BS label is invented when the index does not publish one.',
      canonicalProgramKey: `${url}#major-${catalogSlug(row.name)}`,
      catalogAcademicYear: evidence.catalogAcademicYear,
      catalogSourceUrl: evidence.catalogUrl,
      campus: school.city,
      teachingLanguage: ['English'],
      attendanceMode: 'unknown',
      deliveryMode: 'on-campus',
      currentStatus: 'current',
    }
  })
  const result: CatalogReconciliation = {
    schoolId: configuration.schoolId,
    schoolName: configuration.schoolName,
    catalogUrl: evidence.catalogUrl,
    expectedDomains: configuration.expectedDomains,
    catalogAcademicYear: evidence.catalogAcademicYear,
    platform: configuration.platform,
    sourceUrls: [evidence.catalogUrl],
    checkedAt,
    discoveredCount: evidence.rows.length,
    records,
    exclusions: [],
    unresolved: [],
    methodology: evidence.methodology,
    note: `All ${records.length} official undergraduate Majors rows are retained as distinct exact major identities. Shared departmental URLs do not collapse separately named majors.`,
  }
  await writeCatalogAudit(resolve(process.cwd(), configuration.auditPath), result)
  if (!process.argv.includes('--audit-only')) await importCatalogReconciliation(result)
  process.stdout.write(`${configuration.schoolName} catalog complete: ${records.length}/${evidence.rows.length} exact official undergraduate majors.\n`)
}

await main()
