import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { allSchools } from '../../src/data/schools'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { canonicalCatalogUrl, catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, type CatalogExclusion, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

type EvidenceSnapshot = {
  schoolId: string
  schoolName: string
  catalogUrl: string
  catalogAcademicYear: string
  checkedAt: string
  discoveredCount: number
  methodology: string
  rows: Array<{ name: string; poid: number; classification: 'accepted-bachelor' | 'excluded-non-bachelor'; reason?: string }>
}

const configurations = {
  stonybrook: {
    schoolId: 'catalog-united-states-51',
    schoolName: 'Stony Brook University',
    expectedDomain: 'catalog.stonybrook.edu',
    catalogId: 11,
    returnTo: 1134,
    evidencePath: 'docs/catalog-evidence/stony-brook/fall-2026-majors.json',
    auditPath: 'docs/stony-brook-undergraduate-catalog-audit.json',
    bachelorCredential: /,\s*(BA|BS|BE|BFA)$/,
  },
} as const

const key = process.argv.find(argument => argument.startsWith('--institution='))?.slice('--institution='.length) as keyof typeof configurations | undefined
if (!key || !configurations[key]) throw new Error(`Usage: tsx scripts/adapters/acalog-majors-directory.ts --institution=${Object.keys(configurations).join('|')}`)
const configuration = configurations[key]
const checkedAt = currentHongKongDate()

const main = async () => {
  const evidence = JSON.parse(await readFile(resolve(process.cwd(), configuration.evidencePath), 'utf8')) as EvidenceSnapshot
  const school = allSchools.find(record => record.id === configuration.schoolId)
  if (!school || school.name !== configuration.schoolName) throw new Error(`${key}: application school identity mismatch (${configuration.schoolId} resolves to ${school?.name || 'missing'}).`)
  if (evidence.schoolId !== configuration.schoolId || evidence.schoolName !== configuration.schoolName || evidence.discoveredCount !== evidence.rows.length) throw new Error(`${key}: evidence identity/count mismatch.`)
  const poids = new Set(evidence.rows.map(row => row.poid))
  if (poids.size !== evidence.rows.length) throw new Error(`${key}: duplicate Acalog poid in official Majors evidence.`)
  const records: UndergraduateProgramIdentity[] = []
  const exclusions: CatalogExclusion[] = []
  for (const [index, row] of evidence.rows.entries()) {
    const programUrl = canonicalCatalogUrl(`https://${configuration.expectedDomain}/preview_program.php?catoid=${configuration.catalogId}&poid=${row.poid}&returnto=${configuration.returnTo}`)
    const credential = row.name.match(configuration.bachelorCredential)
    if (row.classification !== 'accepted-bachelor' || !credential) {
      exclusions.push({ officialName: row.name, url: programUrl, reason: row.reason || 'Official Majors row without an awarded bachelor credential' })
      continue
    }
    records.push({
      id: `program-${configuration.schoolId}-${catalogSlug(row.name)}-${String(index + 1).padStart(3, '0')}`,
      schoolId: configuration.schoolId,
      officialName: row.name,
      degreeType: `Bachelor degree (${credential[1]})`,
      subjectAreas: catalogSubjectAreas(row.name),
      programUrl,
      sourceUrl: evidence.catalogUrl,
      sourceName: `${configuration.schoolName} official ${evidence.catalogAcademicYear} Majors directory`,
      checkedAt,
      status: 'verified-identity',
      discoveryMethod: 'official-course-catalog',
      confidence: 0.99,
      note: 'Exact bachelor-level identity retained from every unique row in the current official Acalog Majors page. The separate Minors directory is outside this bachelor-degree denominator.',
      canonicalProgramKey: programUrl,
      catalogAcademicYear: evidence.catalogAcademicYear,
      catalogSourceUrl: evidence.catalogUrl,
      campus: school.city,
      teachingLanguage: ['English'],
      attendanceMode: 'unknown',
      deliveryMode: /Online/i.test(row.name) ? 'online' : 'on-campus',
      currentStatus: 'current',
    })
  }
  const result: CatalogReconciliation = {
    schoolId: configuration.schoolId,
    schoolName: configuration.schoolName,
    catalogUrl: evidence.catalogUrl,
    expectedDomains: [configuration.expectedDomain],
    catalogAcademicYear: evidence.catalogAcademicYear,
    platform: 'Acalog current Undergraduate Catalog Majors directory',
    sourceUrls: [evidence.catalogUrl],
    checkedAt,
    discoveredCount: evidence.rows.length,
    records,
    exclusions,
    unresolved: [],
    methodology: evidence.methodology,
    note: `All ${evidence.rows.length} official Majors rows were reconciled: ${records.length} exact bachelor identities and ${exclusions.length} explicit non-degree exclusions.`,
  }
  await writeCatalogAudit(resolve(process.cwd(), configuration.auditPath), result)
  if (!process.argv.includes('--audit-only')) await importCatalogReconciliation(result)
  process.stdout.write(`${configuration.schoolName} catalog complete: ${records.length} bachelor identities + ${exclusions.length} exclusions = ${evidence.rows.length} official Majors rows.\n`)
}

await main()
