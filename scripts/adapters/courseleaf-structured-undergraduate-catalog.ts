import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import {
  canonicalCatalogUrl,
  catalogSlug,
  catalogSubjectAreas,
  currentHongKongDate,
  importCatalogReconciliation,
  readOfficialOrEvidence,
  type CatalogExclusion,
  type CatalogReconciliation,
  writeCatalogAudit,
} from '../lib/catalog-reconciliation'

type Row = { name: string; credential: string; url: string }
type Configuration = {
  schoolId: string
  schoolName: string
  catalogUrl: string
  domain: string
  evidencePath: string
  auditPath: string
  sourceName: string
  mode: 'bachelors-tab' | 'filter-baccalaureate' | 'filter-undergraduate-major' | 'majors-section'
}

const configurations: Record<string, Configuration> = {
  gatech: {
    schoolId: 'catalog-united-states-11', schoolName: 'Georgia Institute of Technology',
    catalogUrl: 'https://catalog.gatech.edu/programs/', domain: 'catalog.gatech.edu',
    evidencePath: 'docs/catalog-evidence/georgia-tech/current-programs.html', auditPath: 'docs/georgia-tech-undergraduate-catalog-audit.json',
    sourceName: 'Georgia Tech official current Programs catalog, Bachelor\'s tab', mode: 'bachelors-tab',
  },
  pennstate: {
    schoolId: 'catalog-united-states-22', schoolName: 'Penn State University',
    catalogUrl: 'https://bulletins.psu.edu/programs/', domain: 'bulletins.psu.edu',
    evidencePath: 'docs/catalog-evidence/penn-state/current-undergraduate-programs.html', auditPath: 'docs/penn-state-undergraduate-catalog-audit.json',
    sourceName: 'Penn State official current Undergraduate Programs directory, Baccalaureate Degree filter', mode: 'filter-baccalaureate',
  },
  gwu: {
    schoolId: 'catalog-united-states-36', schoolName: 'George Washington University',
    catalogUrl: 'https://bulletin.gwu.edu/find-your-program', domain: 'bulletin.gwu.edu',
    evidencePath: 'docs/catalog-evidence/gwu/current-programs.html', auditPath: 'docs/gwu-undergraduate-catalog-audit.json',
    sourceName: 'GWU official current Find Your Program directory, Undergraduate + Undergraduate Major filters', mode: 'filter-undergraduate-major',
  },
  umd: {
    schoolId: 'catalog-united-states-21', schoolName: 'University of Maryland',
    catalogUrl: 'https://academiccatalog.umd.edu/undergraduate/programs/', domain: 'academiccatalog.umd.edu',
    evidencePath: 'docs/catalog-evidence/umd/current-undergraduate-programs.html', auditPath: 'docs/umd-undergraduate-catalog-audit.json',
    sourceName: 'University of Maryland official current Undergraduate Programs, Majors section', mode: 'majors-section',
  },
}

const key = process.argv.find(argument => argument.startsWith('--institution='))?.slice('--institution='.length)
if (!key || !configurations[key]) throw new Error(`Usage: tsx scripts/adapters/courseleaf-structured-undergraduate-catalog.ts --institution=${Object.keys(configurations).join('|')}`)
const configuration = configurations[key]

const decode = (value: string) => value
  .replace(/&#8203;|&ZeroWidthSpace;/gi, '')
  .replace(/&nbsp;|&#160;/gi, ' ')
  .replace(/&amp;/gi, '&')
  .replace(/&quot;/gi, '"')
  .replace(/&#39;|&apos;/gi, "'")
  .replace(/&#(\d+);/g, (_match, code: string) => String.fromCodePoint(Number(code)))
  .replace(/&#x([0-9a-f]+);/gi, (_match, code: string) => String.fromCodePoint(Number.parseInt(code, 16)))
const text = (value: string) => decode(value.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim())
const section = (html: string, start: RegExp, end: RegExp) => {
  const startMatch = start.exec(html)
  if (!startMatch) throw new Error(`${key}: official catalog start boundary not found.`)
  const rest = html.slice(startMatch.index + startMatch[0].length)
  const endMatch = end.exec(rest)
  if (!endMatch) throw new Error(`${key}: official catalog end boundary not found.`)
  return rest.slice(0, endMatch.index)
}
const link = (href: string) => canonicalCatalogUrl(new URL(decode(href), configuration.catalogUrl).toString())

const parseRows = (html: string): Row[] => {
  if (configuration.mode === 'bachelors-tab') {
    const body = section(html, /<div\s+id=["']bachelorstextcontainer["'][^>]*>/i, /<div\s+id=["']masterstextcontainer["'][^>]*>/i)
    return [...body.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi)].flatMap(match => {
      const links = [...match[1].matchAll(/<a[^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)]
      return links.map(program => ({ name: text(match[1].slice(0, program.index).replace(/[.:,]\s*$/, '')), credential: text(program[2]), url: link(program[1]) }))
    }).filter(row => row.name && row.credential && row.url)
  }
  if (configuration.mode === 'majors-section') {
    const body = section(html, /<h2[^>]*>\s*Majors\s*<\/h2>/i, /<h2[^>]*>\s*Minors\s*<\/h2>/i)
    return [...body.matchAll(/<li[^>]*>\s*<a[^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>[\s\S]*?<\/li>/gi)]
      .map(match => ({ name: text(match[2]), credential: 'Undergraduate Major', url: link(match[1]) }))
  }
  const requiredClasses = configuration.mode === 'filter-baccalaureate' ? ['filter_22'] : ['filter_28', 'filter_30']
  return [...html.matchAll(/<li[^>]+class=["']([^"']*\bitem\b[^"']*)["'][^>]*>([\s\S]*?)<\/li>/gi)].flatMap(match => {
    const classes = new Set(match[1].split(/\s+/))
    if (!requiredClasses.every(value => classes.has(value))) return []
    const anchor = match[2].match(/<a[^>]+href=["']([^"']+)["'][^>]*>[\s\S]*?<span[^>]+class=["']title["'][^>]*>([\s\S]*?)<\/span>/i)
    if (!anchor) return []
    return [{ name: text(anchor[2]), credential: configuration.mode === 'filter-baccalaureate' ? 'Baccalaureate Degree' : 'Undergraduate Major', url: link(anchor[1]) }]
  })
}

const main = async () => {
  const checkedAt = currentHongKongDate()
  const html = await readOfficialOrEvidence(configuration.catalogUrl, resolve(process.cwd(), configuration.evidencePath), process.argv.includes('--refresh'))
  if (!/courseleaf/i.test(html)) throw new Error(`${key}: official page does not expose the expected CourseLeaf catalog identity.`)
  const editionStart = Number(html.match(/var\s+editionStart\s*=\s*(20\d{2})/i)?.[1] || checkedAt.slice(0, 4))
  const catalogAcademicYear = `${editionStart}-${String(editionStart + 1).slice(-2)}`
  const parsed = parseRows(html)
  const rows = [...new Map(parsed.map(row => [row.url.toLowerCase(), row])).values()]
  if (!rows.length) throw new Error(`${key}: no rows found inside the official undergraduate catalog boundary.`)
  if (rows.length !== parsed.length) throw new Error(`${key}: ${parsed.length} official rows reduced to ${rows.length} URLs; duplicate identities require explicit review.`)

  const records: UndergraduateProgramIdentity[] = []
  const exclusions: CatalogExclusion[] = []
  for (const [index, row] of rows.entries()) {
    if (/\bdiscontinued\b/i.test(row.name)) {
      exclusions.push({ officialName: row.name, url: row.url, reason: 'Official current undergraduate catalog explicitly labels this route Discontinued.' })
      continue
    }
    const officialName = configuration.mode === 'bachelors-tab' ? `${row.name}, ${row.credential}` : row.name
    records.push({
      id: `program-${configuration.schoolId}-${catalogSlug(officialName)}-${String(index + 1).padStart(3, '0')}`,
      schoolId: configuration.schoolId,
      officialName,
      degreeType: row.credential,
      subjectAreas: catalogSubjectAreas(officialName),
      programUrl: row.url,
      sourceUrl: configuration.catalogUrl,
      sourceName: configuration.sourceName,
      checkedAt,
      status: 'verified-identity',
      discoveryMethod: 'official-course-catalog',
      confidence: .99,
      note: 'Exact current undergraduate identity retained from the official CourseLeaf undergraduate filter/section. Fee, admissions and application-field evidence remain separate program-level work.',
      canonicalProgramKey: row.url,
      catalogAcademicYear,
      catalogSourceUrl: configuration.catalogUrl,
      campus: row.name.match(/\(([^)]+)\)\s*$/)?.[1] || 'Confirm on exact program page',
      teachingLanguage: ['English'],
      attendanceMode: 'unknown',
      deliveryMode: 'unknown',
      currentStatus: 'current',
    })
  }
  const result: CatalogReconciliation = {
    schoolId: configuration.schoolId,
    schoolName: configuration.schoolName,
    catalogUrl: configuration.catalogUrl,
    expectedDomains: [configuration.domain],
    catalogAcademicYear,
    platform: `CourseLeaf ${configuration.mode}`,
    sourceUrls: [configuration.catalogUrl],
    checkedAt,
    discoveredCount: rows.length,
    records,
    exclusions,
    unresolved: [],
    methodology: `Parsed the complete official CourseLeaf ${configuration.mode} result set, asserted the named HTML boundary/filter classes, canonicalized every exact program URL and retained every current row. Discontinued rows are explicit exclusions; duplicate canonical URLs or a missing boundary fail the import instead of silently shrinking the denominator.`,
    note: `${rows.length} official undergraduate rows reconciled as ${records.length} current exact identities plus ${exclusions.length} explicit exclusions, with 0 unresolved.`,
  }
  await writeCatalogAudit(resolve(process.cwd(), configuration.auditPath), result)
  if (!process.argv.includes('--audit-only')) await importCatalogReconciliation(result)
  process.stdout.write(`${configuration.schoolName}: ${rows.length} = ${records.length} verified + ${exclusions.length} excluded + 0 unresolved (${catalogAcademicYear}).\n`)
}

await main()
