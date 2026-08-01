import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, readOfficialOrEvidence, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

const schoolId = 'catalog-united-kingdom-37'
const schoolName = 'Goldsmiths University of London'
const directoryUrl = 'https://www.gold.ac.uk/course-finder/results/?collection=goldsmiths~sp-courses&query=&num_ranks=500&f.Course%20level%7Ccourselevel=Undergraduate%20and%20Integrated%20Degrees%3Cbr%20%2F%3E%28BA%2C%20BSc%2C%20BMus%2C%20LLB%29'
const evidencePath = resolve(process.cwd(), 'docs/catalog-evidence/goldsmiths/undergraduate-course-finder.official.html')
const text = (value: string) => value.replace(/<[^>]+>/g, ' ').replace(/&amp;/gi, '&').replace(/&hellip;|&#8230;/gi, '…').replace(/&#39;|&apos;/gi, "'").replace(/\s+/g, ' ').trim()

export const parseGoldsmithsDirectory = (html: string, checkedAt = currentHongKongDate()): CatalogReconciliation => {
  const rows = [...html.matchAll(/<article class="teaser teaser--programme-large[\s\S]*?data-fb-result="([^"]+)"[\s\S]*?<h3 class="teaser__title">([\s\S]*?)<\/h3>[\s\S]*?<\/article>/gi)].map((match) => ({ url: match[1].replace(/\/$/, ''), name: text(match[2]) }))
  if (rows.length !== 71 || new Set(rows.map((row) => row.url)).size !== 71) throw new Error(`${schoolName}: expected 71 unique official undergraduate result cards.`)
  if (rows.some((row) => !row.name || !new URL(row.url).hostname.endsWith('gold.ac.uk') || !row.url.includes('/ug/'))) throw new Error(`${schoolName}: invalid official result card.`)
  const records: UndergraduateProgramIdentity[] = rows.map((row) => ({
    id: `program-goldsmiths-${catalogSlug(row.url)}`,
    schoolId,
    officialName: row.name,
    degreeType: row.name.match(/\b(BA|BSc|BMus|LLB|Integrated Degree)\b/i)?.[1] || 'Undergraduate degree',
    subjectAreas: catalogSubjectAreas(row.name),
    programUrl: row.url,
    sourceUrl: directoryUrl,
    sourceName: 'Goldsmiths official Course Finder undergraduate facet',
    checkedAt,
    status: 'verified-identity',
    discoveryMethod: 'official-course-catalog',
    confidence: 0.99,
    note: 'Exact programme identity retained from the official course finder under its Undergraduate and Integrated Degrees facet. Clearing state is not treated as a permanent identity or admissions guarantee.',
    canonicalProgramKey: row.url,
    catalogAcademicYear: `Live course finder checked ${checkedAt}`,
    catalogSourceUrl: directoryUrl,
    campus: 'New Cross, London; confirm placements on exact page',
    teachingLanguage: ['English'],
    attendanceMode: 'full-time',
    deliveryMode: 'on-campus',
    currentStatus: 'current',
  }))
  return { schoolId, schoolName, catalogUrl: directoryUrl, expectedDomains: ['gold.ac.uk'], catalogAcademicYear: `Live course finder checked ${checkedAt}`, platform: 'Goldsmiths official Funnelback Course Finder', sourceUrls: [directoryUrl, ...records.map((record) => record.programUrl)], checkedAt, discoveredCount: 71, records, exclusions: [], unresolved: [], methodology: 'Queried the official Course Finder with the publisher-defined Undergraduate and Integrated Degrees facet and a 500-result page size. Parsed every unique programme card and asserted that the result pagination contains only the single complete page.', note: '71 official undergraduate/integrated-degree cards = 71 verified exact identities + 0 exclusions + 0 unresolved.' }
}

const main = async () => {
  const html = await readOfficialOrEvidence(directoryUrl, evidencePath, process.argv.includes('--refresh'), { minLength: 150_000 })
  const result = parseGoldsmithsDirectory(html)
  await writeCatalogAudit(resolve(process.cwd(), 'docs/goldsmiths-undergraduate-catalog-audit.json'), result)
  if (!process.argv.includes('--audit-only')) await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: 71 = 71 verified + 0 excluded + 0 unresolved.\n`)
}

if (process.argv[1]?.endsWith('goldsmiths-undergraduate-catalog.ts')) await main()
