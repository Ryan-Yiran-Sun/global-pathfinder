import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { catalogSlug, currentHongKongDate, importCatalogReconciliation, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'
import { updateJsonAtomic } from '../lib/atomic-json'

type IuDegree = { name: string; degree: string; typeName: string; delivery_mode: string; diploma_badge: string; campus: string; schools: Array<{ name: string; url: string }>; interest: string[]; url: string }
type IuResponse = { status: number; pagination: { total: number; pages: number; thisPage: number }; data: IuDegree[] }
const schoolId = 'catalog-united-states-44'
const schoolName = 'Indiana University Bloomington'
const catalogUrl = 'https://academics.iu.edu/degrees/index.html?campus=bloomington&program_type=2'
const apiUrl = 'https://exdd-academics.webapps.iu.edu/api/public/v1/endpoint/degrees?campus=bloomington&program_type=2&perPage=500'
const legacyMistakenSchoolId = 'catalog-united-states-4'
const legacyMistakenProgramPrefix = 'program-indiana-'

type CatalogSnapshot = {
  records: UndergraduateProgramIdentity[]
  catalogs?: Array<{ schoolId: string }>
  unresolved: Array<{ schoolId: string }>
}

export const removeLegacyMistakenIndianaRecords = (snapshot: CatalogSnapshot) => {
  snapshot.records = snapshot.records.filter((record) => !(
    record.schoolId === legacyMistakenSchoolId
    && record.id.startsWith(legacyMistakenProgramPrefix)
  ))
  return snapshot
}

const removeLegacyMistakenImport = async () => {
  await updateJsonAtomic<CatalogSnapshot>(resolve(process.cwd(), 'src/data/program-identities.verified.json'), (snapshot) => {
    return removeLegacyMistakenIndianaRecords(snapshot)
  })
}

export const parseIndianaBloomingtonBachelors = (json: string) => {
  const data = JSON.parse(json) as IuResponse
  if (data.status !== 200 || !Array.isArray(data.data) || data.pagination.total !== data.data.length || data.pagination.pages !== 1 || data.pagination.thisPage !== data.data.length) throw new Error('Indiana Bloomington: official API pagination denominator is incomplete.')
  return data.data
}

const main = async () => {
  const rows = parseIndianaBloomingtonBachelors(await readFile(resolve(process.cwd(), 'docs/catalog-evidence/next-batch/iu-iub-bachelors.json'), 'utf8'))
  if (rows.length !== 397 || new Set(rows.map((row) => row.url)).size !== 389 || rows.some((row) => row.campus !== 'IU Bloomington' || row.diploma_badge !== "Bachelor's")) throw new Error(`${schoolName}: expected 397 Bloomington Bachelor's API rows across 389 exact URLs.`)
  const grouped = new Map<string, IuDegree[]>()
  for (const row of rows) grouped.set(row.url, [...(grouped.get(row.url) || []), row])
  const uniqueRows = [...grouped.values()].map((duplicates) => ({
    ...duplicates[0],
    interest: [...new Set(duplicates.flatMap((row) => row.interest))],
    schools: [...new Map(duplicates.flatMap((row) => row.schools).map((school) => [school.url, school])).values()],
  }))
  const checkedAt = currentHongKongDate()
  const records: UndergraduateProgramIdentity[] = uniqueRows.map((row, index) => ({
    id: `program-indiana-${catalogSlug(`${row.name}-${row.degree}`)}-${String(index + 1).padStart(3, '0')}`,
    schoolId,
    officialName: `${row.name} — ${row.degree}`,
    degreeType: row.degree,
    subjectAreas: row.interest,
    programUrl: row.url,
    sourceUrl: apiUrl,
    sourceName: 'Indiana University official Academics degrees API — Bloomington Bachelor filter',
    checkedAt,
    status: 'verified-identity',
    discoveryMethod: 'official-api',
    confidence: 0.99,
    note: `Exact Bloomington Bachelor's identity retained from the institution-maintained API. Published school: ${row.schools.map((school) => school.name).join('; ') || 'not supplied'}. Fee and application evidence are maintained separately.`,
    canonicalProgramKey: row.url,
    catalogAcademicYear: `Live official catalogue checked ${checkedAt}`,
    catalogSourceUrl: catalogUrl,
    campus: 'IU Bloomington',
    attendanceMode: 'full-time',
    deliveryMode: /online/i.test(row.delivery_mode) ? 'online' : /hybrid/i.test(row.delivery_mode) ? 'hybrid' : 'on-campus',
    currentStatus: 'current',
  }))
  const result: CatalogReconciliation = {
    schoolId,
    schoolName,
    catalogUrl,
    expectedDomains: ['iu.edu'],
    catalogAcademicYear: `Live official catalogue checked ${checkedAt}`,
    platform: 'Indiana University Academics public degrees API',
    sourceUrls: [catalogUrl, apiUrl, ...records.map((record) => record.programUrl)],
    checkedAt,
    discoveredCount: 397,
    records,
    exclusions: [...grouped.values()].flatMap((duplicates) => duplicates.slice(1).map((row) => ({ officialName: `${row.name} — ${row.degree}`, url: row.url, reason: 'Duplicate official API row for the same campus, award, name and exact degree URL; school/interest metadata is merged into the retained identity.' }))),
    unresolved: [],
    methodology: 'Used the same public degrees API referenced by Indiana University’s official Academics search page, with the official campus=bloomington and program_type=2 (Bachelor’s degrees) enumerations. Asserted the one-page API total, every campus label, every Bachelor badge and every unique exact URL.',
    note: '397 official Bloomington Bachelor API rows = 389 verified exact identities + 8 duplicate-row exclusions + 0 unresolved.',
  }
  await writeCatalogAudit(resolve(process.cwd(), 'docs/indiana-undergraduate-catalog-audit.json'), result)
  if (!process.argv.includes('--audit-only')) {
    await removeLegacyMistakenImport()
    await importCatalogReconciliation(result)
  }
  process.stdout.write(`${schoolName}: 397 = 389 verified + 8 excluded + 0 unresolved.\n`)
}

if (process.argv[1]?.endsWith('indiana-undergraduate-catalog.ts')) await main()
