import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, readOfficialJsonPostOrEvidence, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

type Entry = { entryTitle?: string; summary?: string; studyType?: { entryTitle?: string }; location?: { entryTitle?: string }; sys?: { id?: string; versionStatus?: string }; programme?: { entryTitle?: string; sys?: { id?: string; uri?: string } } }
type Response = { totalCount?: number; items?: Entry[] }
export const LSE_CONFIG = {
  schoolId: 'catalog-united-kingdom-1', schoolName: 'London School of Economics', directoryUrl: 'https://www.lse.ac.uk/programmes/search-courses',
  apiUrl: 'https://api-lse.cloud.contensis.com/api/delivery/projects/website/entries/search?accessToken=BA8L4mz1j3YcQ3D37nW3fHiTdaid7cXw4GTlG3l3Nr3J455jJ&pageSize=1000&pageIndex=0&language=en-GB&versionStatus=published',
  evidencePath: resolve(process.cwd(), 'docs/catalog-evidence/lse/all-published-programme-search-data.official.json'),
} as const
const body = { where: [{ field: 'sys.contentTypeId', equalTo: 'programmeSearchData' }], fields: ['entryTitle', 'location', 'studyType', 'summary', 'sys.id', 'sys.uri', 'programme'], pageSize: 1000, pageIndex: 0 }

export const parseLseCatalog = (json: string, checkedAt = currentHongKongDate()): CatalogReconciliation => {
  const payload = JSON.parse(json) as Response
  if (!Array.isArray(payload.items)) throw new Error(`${LSE_CONFIG.schoolName}: official delivery API did not return items.`)
  const undergraduateRows = payload.items.filter((entry) => entry.studyType?.entryTitle === 'Undergraduate')
  const published = undergraduateRows.filter((entry) => entry.sys?.versionStatus === 'published')
  if (undergraduateRows.length !== 86 || published.length !== 43) throw new Error(`${LSE_CONFIG.schoolName}: expected 86 published/latest undergraduate rows representing 43 exact programmes.`)
  const invalid = published.filter((entry) => !entry.entryTitle || !entry.programme?.sys?.id || !entry.programme.sys.uri)
  if (invalid.length) throw new Error(`${LSE_CONFIG.schoolName}: ${invalid.length} published undergraduate rows lack exact programme identity.`)
  if (new Set(published.map((entry) => entry.programme!.sys!.id)).size !== published.length) throw new Error(`${LSE_CONFIG.schoolName}: duplicate published programme IDs.`)
  const records: UndergraduateProgramIdentity[] = published.map((entry) => {
    const name = entry.entryTitle!.trim(); const programUrl = new URL(entry.programme!.sys!.uri!, 'https://www.lse.ac.uk').toString().replace(/\/$/, '')
    return { id: `program-lse-${catalogSlug(entry.programme!.sys!.id!)}`, schoolId: LSE_CONFIG.schoolId, officialName: name, degreeType: name.match(/^(BA|BSc|LLB|BASc)\b/i)?.[0] || 'Undergraduate degree', subjectAreas: catalogSubjectAreas(`${name} ${entry.summary || ''}`), programUrl, sourceUrl: LSE_CONFIG.apiUrl, sourceName: 'LSE official public Contensis programme-search delivery API', checkedAt, status: 'verified-identity', discoveryMethod: 'official-course-catalog', confidence: .99, note: 'Exact published undergraduate programme entity retained from LSE’s official course-search delivery API. The paired latest-version row is deduplicated by official programme entity ID; fees and requirements remain exact-page evidence.', canonicalProgramKey: programUrl, catalogAcademicYear: 'Current published catalogue', catalogSourceUrl: LSE_CONFIG.directoryUrl, campus: entry.location?.entryTitle || 'Houghton Street, London', teachingLanguage: ['English'], attendanceMode: 'full-time', deliveryMode: 'on-campus', currentStatus: 'current' }
  })
  return { schoolId: LSE_CONFIG.schoolId, schoolName: LSE_CONFIG.schoolName, catalogUrl: LSE_CONFIG.directoryUrl, expectedDomains: ['lse.ac.uk', 'cloud.contensis.com'], catalogAcademicYear: 'Current published catalogue', platform: 'LSE Contensis public delivery API', sourceUrls: [LSE_CONFIG.directoryUrl, LSE_CONFIG.apiUrl, ...records.map((record) => record.programUrl)], checkedAt, discoveredCount: records.length, records, exclusions: [], unresolved: [], methodology: 'Queried LSE’s official programmeSearchData delivery collection, selected the Undergraduate study-type entity, accepted only published records, paired/deduplicated the API’s published and latest representations by official programme entity, and asserted exact programme IDs and URIs.', note: '43 official published undergraduate programme entities = 43 exact identities + 0 exclusions + 0 unresolved. The API also returns 43 matching latest-version representations; they are version duplicates, not additional programmes.' }
}

const main = async () => {
  const json = await readOfficialJsonPostOrEvidence(LSE_CONFIG.apiUrl, LSE_CONFIG.evidencePath, body, process.argv.includes('--refresh'), { minLength: 500_000 })
  const result = parseLseCatalog(json); await writeCatalogAudit(resolve(process.cwd(), 'docs/lse-undergraduate-catalog-audit.json'), result)
  if (!process.argv.includes('--audit-only')) await importCatalogReconciliation(result)
  process.stdout.write(`${result.schoolName}: 43 = 43 verified + 0 excluded + 0 unresolved.\n`)
}
if (process.argv[1]?.endsWith('lse-undergraduate-catalog.ts')) await main()
