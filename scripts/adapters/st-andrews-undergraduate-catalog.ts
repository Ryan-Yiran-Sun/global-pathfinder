import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, readOfficialOrEvidence, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

const schoolId = 'catalog-united-kingdom-20'
const schoolName = 'University of St Andrews'
const directoryUrl = 'https://www.st-andrews.ac.uk/subjects/course-search/?mod=false&form=master&num.ranks=500&profile=_default&query=!null&collection=standrews~sp-web-course--search&sort=metatitle&f.tabs%7Ctype=Undergraduate'
const endpointUrl = 'https://standrews-search.funnelback.squiz.cloud/s/search.html?collection=standrews~sp-web-course--search&profile=_default&form=master_js_loader&start_rank=1&num_ranks=500&query=%21null&sort=metatitle&f.tabs%7Ctype=Undergraduate'
const evidencePath = resolve(process.cwd(), 'docs/catalog-evidence/st-andrews/undergraduate-funnelback.official.html')
const text = (value: string) => value.replace(/<[^>]+>/g, ' ').replace(/&(?:nbsp|#160);/gi, ' ').replace(/&amp;/gi, '&').replace(/&rsquo;|&#39;/gi, "'").replace(/\s+/g, ' ').trim()

type Row = { name: string; url: string; code: string; duration: string }
export const parseStAndrewsDirectory = (html: string, checkedAt = currentHongKongDate()): CatalogReconciliation => {
  const denominator = Number(html.match(/([\d,]+) results found/i)?.[1].replace(/,/g, ''))
  const rows: Row[] = [...html.matchAll(/<li class="search-result">([\s\S]*?)<\/li>/gi)].map((match) => {
    const block = match[1]
    return {
      url: block.match(/<a href="([^"]+)"[^>]*class="search-result__link"/i)?.[1] || '',
      name: text(block.match(/<h2 class="search-result__heading">([\s\S]*?)<\/h2>/i)?.[1] || ''),
      code: text(block.match(/UCAS code<\/dt>\s*<dd[^>]*>([\s\S]*?)<\/dd>/i)?.[1] || ''),
      duration: text(block.match(/Duration<\/dt>\s*<dd[^>]*>([\s\S]*?)<\/dd>/i)?.[1] || ''),
    }
  })
  if (denominator !== 152 || rows.length !== denominator) throw new Error(`${schoolName}: expected official denominator 152, parsed ${rows.length}.`)
  if (rows.some((row) => !row.name || !row.url || !row.duration || !new URL(row.url).hostname.endsWith('st-andrews.ac.uk'))) throw new Error(`${schoolName}: invalid official result row.`)
  if (new Set(rows.map((row) => row.url)).size !== rows.length) throw new Error(`${schoolName}: duplicate exact course URL.`)
  const records: UndergraduateProgramIdentity[] = rows.map((row) => ({
    id: `program-st-andrews-${row.code ? row.code.toLowerCase() : catalogSlug(row.url)}-${catalogSlug(row.name)}`,
    schoolId,
    officialName: `${row.name}${row.code ? ` — ${row.code}` : ''}`,
    degreeType: row.name.match(/\b(BA|BSc|MA|MArts|MBChB|MChem|MGeol|MMath|MPhys|MTheol)\b/i)?.[1] || 'Undergraduate degree',
    subjectAreas: catalogSubjectAreas(row.name),
    programUrl: row.url.replace(/\/$/, ''),
    sourceUrl: endpointUrl,
    sourceName: 'University of St Andrews official Funnelback undergraduate course search',
    checkedAt,
    status: 'verified-identity',
    discoveryMethod: 'official-course-catalog',
    confidence: 0.99,
    note: `Exact official course-search identity${row.code ? ` with UCAS code ${row.code}` : ' for a route where the official search publishes no UCAS code'} and published duration ${row.duration}. Scottish MA undergraduate honours awards are retained as undergraduate because the official result explicitly classifies them as Undergraduate.`,
    canonicalProgramKey: row.url.replace(/\/$/, ''),
    catalogAcademicYear: 'Live undergraduate search; results reference September 2026',
    catalogSourceUrl: directoryUrl,
    campus: 'St Andrews',
    teachingLanguage: ['English'],
    attendanceMode: 'full-time',
    deliveryMode: 'on-campus',
    currentStatus: 'current',
  }))
  return { schoolId, schoolName, catalogUrl: directoryUrl, expectedDomains: ['st-andrews.ac.uk', 'standrews-search.funnelback.squiz.cloud'], catalogAcademicYear: 'Live undergraduate search; September 2026 reference', platform: 'St Andrews official Funnelback course search', sourceUrls: [directoryUrl, endpointUrl, ...records.map((record) => record.programUrl)], checkedAt, discoveredCount: 152, records, exclusions: [], unresolved: [], methodology: 'Queried the official public course search with the Undergraduate facet and a 500-result page size. Asserted the publisher-displayed 152-result denominator, exact course URLs, UCAS codes and durations.', note: '152 official undergraduate results = 152 verified exact identities + 0 exclusions + 0 unresolved.' }
}

const main = async () => {
  const html = await readOfficialOrEvidence(endpointUrl, evidencePath, process.argv.includes('--refresh'), { minLength: 400_000 })
  const result = parseStAndrewsDirectory(html)
  await writeCatalogAudit(resolve(process.cwd(), 'docs/st-andrews-undergraduate-catalog-audit.json'), result)
  if (!process.argv.includes('--audit-only')) await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: 152 = 152 verified + 0 excluded + 0 unresolved.\n`)
}

if (process.argv[1]?.endsWith('st-andrews-undergraduate-catalog.ts')) await main()
