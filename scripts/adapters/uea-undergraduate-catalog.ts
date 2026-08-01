import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import {
  catalogSlug,
  catalogSubjectAreas,
  currentHongKongDate,
  importCatalogReconciliation,
  readOfficialJsonPostOrEvidence,
  type CatalogReconciliation,
  writeCatalogAudit,
} from '../lib/catalog-reconciliation'

type UeaHit = {
  url?: string
  title?: string
  primaryCategory?: string[]
  secondaryCategory?: string[]
  department?: string[]
  entryPoints?: string[]
  ucasCode?: string
  year?: string
  objectID?: string
}
type UeaResponse = { nbHits?: number; hits?: UeaHit[] }

export const UEA_CATALOG_CONFIG = {
  schoolId: 'catalog-united-kingdom-25',
  schoolName: 'University of East Anglia',
  directoryUrl: 'https://www.uea.ac.uk/search/courses?primaryCategory%5B0%5D=Undergraduate',
  apiUrl: 'https://ceb2jycr23-dsn.algolia.net/1/indexes/crawler_courses/query',
  evidencePath: resolve(process.cwd(), 'docs/catalog-evidence/uea/2026-27-undergraduate-algolia.official.json'),
} as const

const degreeType = (title: string) => title.match(/^(?:B[A-Za-z]+|LLB|M[A-Za-z]+|Dip\s*HE)\s*(?:\(Hons\))?/i)?.[0].replace(/\s+/g, ' ').trim() || 'Undergraduate degree'
const canonical = (value: string) => new URL(value).toString().replace(/\/$/, '')

export const parseUeaCatalog = (json: string, checkedAt = currentHongKongDate()): CatalogReconciliation => {
  const payload = JSON.parse(json) as UeaResponse
  if (!Array.isArray(payload.hits) || payload.nbHits !== payload.hits.length) throw new Error(`${UEA_CATALOG_CONFIG.schoolName}: incomplete official Algolia response.`)
  const discovered = payload.hits.filter((hit) => hit.year === '2026/27' && hit.primaryCategory?.includes('Undergraduate'))
  if (discovered.length !== 375) throw new Error(`${UEA_CATALOG_CONFIG.schoolName}: expected 375 official 2026/27 undergraduate rows, received ${discovered.length}.`)
  const invalid = discovered.filter((hit) => !hit.title || !hit.url || !hit.objectID || !hit.entryPoints?.length)
  if (invalid.length) throw new Error(`${UEA_CATALOG_CONFIG.schoolName}: ${invalid.length} official rows lack a required identity field.`)
  const duplicateUrls = discovered.map((hit) => canonical(hit.url!)).filter((url, index, values) => values.indexOf(url) !== index)
  if (duplicateUrls.length) throw new Error(`${UEA_CATALOG_CONFIG.schoolName}: duplicate exact programme URLs in official index.`)

  const exclusions = discovered.filter((hit) => /^Dip\s*HE\b/i.test(hit.title!)).map((hit) => ({
    officialName: hit.title!,
    url: canonical(hit.url!),
    reason: 'Official directory row is a Diploma of Higher Education, not a bachelor or integrated undergraduate degree.',
  }))
  const accepted = discovered.filter((hit) => !/^Dip\s*HE\b/i.test(hit.title!))
  const records: UndergraduateProgramIdentity[] = accepted.map((hit) => {
    const programUrl = canonical(hit.url!)
    const code = hit.ucasCode?.trim()
    return {
      id: `program-uea-${catalogSlug(`${hit.objectID}-${code || hit.title}`)}`,
      schoolId: UEA_CATALOG_CONFIG.schoolId,
      officialName: `${hit.title!.trim()}${code ? ` — ${code}` : ''}`,
      degreeType: degreeType(hit.title!),
      subjectAreas: catalogSubjectAreas(`${hit.department?.join(' ') || ''} ${hit.title}`),
      programUrl,
      sourceUrl: UEA_CATALOG_CONFIG.apiUrl,
      sourceName: 'University of East Anglia official public course-search index',
      checkedAt,
      status: 'verified-identity',
      discoveryMethod: 'official-course-catalog',
      confidence: 0.99,
      note: `Exact 2026/27 course identity retained from the same public index used by UEA's official course finder${code ? ` with UCAS code ${code}` : ''}. Fee and admissions evidence remain project-page fields and are not inferred from the search card.`,
      canonicalProgramKey: programUrl,
      catalogAcademicYear: '2026/27',
      catalogSourceUrl: UEA_CATALOG_CONFIG.directoryUrl,
      campus: 'Norwich; confirm exceptions on exact programme page',
      teachingLanguage: ['English'],
      attendanceMode: 'full-time',
      deliveryMode: 'on-campus',
      currentStatus: hit.entryPoints?.some((entry) => /2027/.test(entry)) ? 'current' : 'current',
    }
  })

  return {
    schoolId: UEA_CATALOG_CONFIG.schoolId,
    schoolName: UEA_CATALOG_CONFIG.schoolName,
    catalogUrl: UEA_CATALOG_CONFIG.directoryUrl,
    expectedDomains: ['uea.ac.uk', 'algolia.net'],
    catalogAcademicYear: '2026/27',
    platform: 'UEA official Next.js course finder backed by its public Algolia crawler_courses index',
    sourceUrls: [UEA_CATALOG_CONFIG.directoryUrl, UEA_CATALOG_CONFIG.apiUrl, ...records.map((record) => record.programUrl), ...exclusions.map((item) => item.url)],
    checkedAt,
    discoveredCount: discovered.length,
    records,
    exclusions,
    unresolved: [],
    methodology: 'Queried the exact public search index and undergraduate facet used by UEA’s official Find your course interface. Reconciled every 2026/27 row, asserted unique exact URLs and required identity fields, retained bachelor and integrated-master routes, and excluded only the non-degree DipHE row.',
    note: `${discovered.length} official 2026/27 undergraduate search rows = ${records.length} exact degree identities + ${exclusions.length} explicit non-degree exclusion + 0 unresolved.`,
  }
}

const main = async () => {
  const refresh = process.argv.includes('--refresh')
  const json = await readOfficialJsonPostOrEvidence(
    UEA_CATALOG_CONFIG.apiUrl,
    UEA_CATALOG_CONFIG.evidencePath,
    { query: '', hitsPerPage: 1000, filters: 'primaryCategory:Undergraduate' },
    refresh,
    {
      headers: {
        'x-algolia-application-id': 'CEB2JYCR23',
        'x-algolia-api-key': '5a7f8c37938396f582c8eb005bdc963a',
      },
      minLength: 100_000,
    },
  )
  const result = parseUeaCatalog(json)
  await writeCatalogAudit(resolve(process.cwd(), 'docs/uea-undergraduate-catalog-audit.json'), result)
  if (!process.argv.includes('--audit-only')) await importCatalogReconciliation(result)
  process.stdout.write(`${result.schoolName}: ${result.discoveredCount} = ${result.records.length} verified + ${result.exclusions.length} excluded + 0 unresolved.\n`)
}

if (process.argv[1]?.endsWith('uea-undergraduate-catalog.ts')) await main()
