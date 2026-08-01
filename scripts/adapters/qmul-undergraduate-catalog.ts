import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { catalogSlug, importCatalogReconciliation, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

type Evidence = { checkedAt: string; catalogUrl: string; entryYear: number; discoveredCount: number; records: Array<{ name: string; award: string; url: string }> }
const schoolId = 'catalog-united-kingdom-13'
const schoolName = 'Queen Mary University of London'
const evidencePath = resolve(process.cwd(), 'docs/catalog-evidence/qmul/2027-course-finder.official.json')
const excludedAwards = new Set(['Certhe', 'GradDip'])

export const parseQmulCatalogEvidence = (json: string): CatalogReconciliation => {
  const evidence = JSON.parse(json) as Evidence
  if (evidence.entryYear !== 2027 || evidence.discoveredCount !== 121 || evidence.records.length !== 121 || new Set(evidence.records.map((row) => row.url)).size !== 121) throw new Error(`${schoolName}: official 2027 denominator must remain 121 unique course URLs.`)
  const accepted = evidence.records.filter((row) => !excludedAwards.has(row.award))
  const excluded = evidence.records.filter((row) => excludedAwards.has(row.award))
  if (accepted.length !== 118 || excluded.length !== 3) throw new Error(`${schoolName}: expected 118 undergraduate degree awards and three non-degree exclusions.`)
  const records: UndergraduateProgramIdentity[] = accepted.map((row, index) => ({
    id: `program-qmul-${catalogSlug(row.name)}-${catalogSlug(row.award)}-${String(index + 1).padStart(3, '0')}`,
    schoolId,
    officialName: `${row.name} — ${row.award}`,
    degreeType: row.award,
    subjectAreas: catalogSlug(row.name).split('-').filter((term) => term.length > 2),
    programUrl: row.url.replace(/\/$/, ''),
    sourceUrl: evidence.catalogUrl,
    sourceName: 'Queen Mary University of London official 2027 Undergraduate Course Finder',
    checkedAt: evidence.checkedAt,
    status: 'verified-identity',
    discoveryMethod: 'official-course-catalog',
    confidence: 0.99,
    note: 'Exact 2027 course-finder identity and award retained. Foundation-year, year-abroad, intercalated and joint-honours options remain included when the official result is itself a degree award. Fees and application requirements remain separate evidence chains.',
    canonicalProgramKey: row.url.replace(/\/$/, ''),
    catalogAcademicYear: '2027 entry',
    catalogSourceUrl: evidence.catalogUrl,
    campus: 'London; confirm clinical or overseas placements on exact page',
    teachingLanguage: ['English'],
    attendanceMode: 'full-time',
    deliveryMode: 'on-campus',
    currentStatus: 'current',
  }))
  return {
    schoolId,
    schoolName,
    catalogUrl: evidence.catalogUrl,
    expectedDomains: ['qmul.ac.uk'],
    catalogAcademicYear: '2027 entry',
    platform: 'QMUL official Undergraduate Course Finder',
    sourceUrls: [evidence.catalogUrl, ...evidence.records.map((row) => row.url)],
    checkedAt: evidence.checkedAt,
    discoveredCount: 121,
    records,
    exclusions: excluded.map((row) => ({ officialName: `${row.name} — ${row.award}`, url: row.url, reason: `${row.award} is a certificate/graduate-diploma award, not an undergraduate bachelor, integrated-master, medicine or dentistry degree.` })),
    unresolved: [],
    methodology: 'Traversed all thirteen result pages in the official 2027 course finder and asserted the published 121-result denominator. Retained bachelor, integrated-master, medicine, dentistry and intercalated degree awards; explicitly excluded only CertHE and Graduate Diploma results by their published award type.',
    note: '121 official 2027 results = 118 verified degree identities + 3 explicit non-degree exclusions + 0 unresolved.',
  }
}

const main = async () => {
  const result = parseQmulCatalogEvidence(await readFile(evidencePath, 'utf8'))
  await writeCatalogAudit(resolve(process.cwd(), 'docs/qmul-undergraduate-catalog-audit.json'), result)
  if (!process.argv.includes('--audit-only')) await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: 121 = 118 verified + 3 excluded + 0 unresolved.\n`)
}

if (process.argv[1]?.endsWith('qmul-undergraduate-catalog.ts')) await main()
