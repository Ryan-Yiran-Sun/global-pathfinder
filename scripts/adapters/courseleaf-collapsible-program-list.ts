import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { allSchools } from '../../src/data/schools'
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

type Configuration = {
  schoolId: string
  schoolName: string
  catalogUrl: string
  expectedDomains: readonly string[]
  catalogAcademicYear: string
  evidenceHtmlPath: string
  evidenceJsonPath: string
  auditPath: string
  alphabeticalHeading: string
  nextHeading: string
  bachelorCredential: RegExp
  explicitExclusions?: Record<string, { reason: string; sourceUrl: string }>
}

const configurations = {
  uci: {
    schoolId: 'catalog-united-states-28',
    schoolName: 'University of California Irvine',
    catalogUrl: 'https://catalogue.uci.edu/undergraduatedegrees/',
    expectedDomains: ['catalogue.uci.edu', 'humanities.uci.edu'],
    catalogAcademicYear: '2026-27',
    evidenceHtmlPath: 'docs/catalog-evidence/uc-irvine/2026-27-undergraduate-majors-and-minors.html',
    evidenceJsonPath: 'docs/catalog-evidence/uc-irvine/2026-27-undergraduate-majors-and-minors.json',
    auditPath: 'docs/uc-irvine-undergraduate-catalog-audit.json',
    alphabeticalHeading: 'UNDERGRADUATE MAJORS AND MINORS (organized alphabetically)',
    nextHeading: 'UNDERGRADUATE MAJORS AND MINORS (organized by focus/interest)',
    bachelorCredential: /,\s*(B\.A\.|B\.S\.|B\.F\.A\.|B\.Mus\.)$/i,
    explicitExclusions: {
      'Global Middle East Studies, B.A.': {
        reason: 'Official School of Humanities program site states that the major/minor are no longer available; the central 2026-27 alphabetical index retains a stale link.',
        sourceUrl: 'https://www.humanities.uci.edu/gmes',
      },
    },
  },
} as const satisfies Record<string, Configuration>

const institutionKey = process.argv.find(argument => argument.startsWith('--institution='))?.slice('--institution='.length) as keyof typeof configurations | undefined
if (!institutionKey || !configurations[institutionKey]) {
  throw new Error(`Usage: tsx scripts/adapters/courseleaf-collapsible-program-list.ts --institution=${Object.keys(configurations).join('|')} [--refresh] [--audit-only]`)
}

const configuration: Configuration = configurations[institutionKey]
const root = process.cwd()
const checkedAt = currentHongKongDate()
const decodeHtml = (value: string) => value
  .replace(/&amp;/g, '&')
  .replace(/&quot;/g, '"')
  .replace(/&#39;|&apos;/g, "'")
  .replace(/&nbsp;/g, ' ')
  .replace(/&ndash;/g, '-')
  .replace(/&mdash;/g, '-')
  .replace(/&#(\d+);/g, (_match, code: string) => String.fromCodePoint(Number(code)))
  .replace(/\s+/g, ' ')
  .trim()

const main = async () => {
  const school = allSchools.find(record => record.id === configuration.schoolId)
  if (!school || school.name !== configuration.schoolName) {
    throw new Error(`${institutionKey}: application school identity mismatch (${configuration.schoolId} resolves to ${school?.name || 'missing'}).`)
  }

  const evidenceHtmlPath = resolve(root, configuration.evidenceHtmlPath)
  const html = await readOfficialOrEvidence(configuration.catalogUrl, evidenceHtmlPath, process.argv.includes('--refresh'))
  const startMarker = `<h2 class="tglhead">${configuration.alphabeticalHeading}</h2>`
  const endMarker = `<h2 class="tglhead">${configuration.nextHeading}</h2>`
  const start = html.indexOf(startMarker)
  const end = html.indexOf(endMarker, start + startMarker.length)
  if (start < 0 || end <= start) throw new Error(`${institutionKey}: official alphabetical catalog section markers were not found.`)

  const section = html.slice(start + startMarker.length, end)
  const discovered = [...section.matchAll(/<li>\s*<a\s+[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>\s*<\/li>/gi)].map(match => ({
    name: decodeHtml(match[2].replace(/<[^>]+>/g, '')),
    url: canonicalCatalogUrl(new URL(
      /^https?:\/\//i.test(decodeHtml(match[1])) || decodeHtml(match[1]).startsWith('/')
        ? decodeHtml(match[1])
        : `/${decodeHtml(match[1])}`,
      configuration.catalogUrl,
    ).toString()),
  }))
  const rows = [...new Map(discovered.map(row => [row.url.toLowerCase(), row])).values()]
  if (!rows.length || rows.length !== discovered.length) {
    throw new Error(`${institutionKey}: alphabetical catalog yielded ${discovered.length} rows and ${rows.length} unique official URLs.`)
  }

  const records: UndergraduateProgramIdentity[] = []
  const exclusions: CatalogExclusion[] = []
  for (const [index, row] of rows.entries()) {
    const credential = row.name.match(configuration.bachelorCredential)
    const explicitExclusion = configuration.explicitExclusions?.[row.name]
    if (!credential || explicitExclusion) {
      const reason = /,\s*Minor$/i.test(row.name)
        ? 'Minor, not a bachelor degree identity'
        : /Undeclared|Advising Program/i.test(row.name)
          ? 'Undeclared advising route, not an awarded bachelor degree identity'
          : explicitExclusion?.reason || 'Official undergraduate index row without an awarded bachelor credential'
      exclusions.push({ officialName: row.name, url: explicitExclusion?.sourceUrl || row.url, reason })
      continue
    }

    records.push({
      id: `program-${configuration.schoolId}-${catalogSlug(row.name)}-${String(index + 1).padStart(3, '0')}`,
      schoolId: configuration.schoolId,
      officialName: row.name,
      degreeType: `Bachelor degree (${credential[1]})`,
      subjectAreas: catalogSubjectAreas(row.name),
      programUrl: row.url,
      sourceUrl: configuration.catalogUrl,
      sourceName: `${configuration.schoolName} official Undergraduate Majors and Minors catalog`,
      checkedAt,
      status: 'verified-identity',
      discoveryMethod: 'official-course-catalog',
      confidence: 0.99,
      note: 'Exact bachelor-level identity retained from the complete official alphabetical undergraduate index. The separate focus/interest section repeats the same identities and is not counted a second time.',
      canonicalProgramKey: row.url,
      catalogAcademicYear: configuration.catalogAcademicYear,
      catalogSourceUrl: configuration.catalogUrl,
      campus: school.city,
      teachingLanguage: ['English'],
      attendanceMode: 'unknown',
      deliveryMode: 'on-campus',
      currentStatus: 'current',
    })
  }

  const evidence = {
    schoolId: configuration.schoolId,
    schoolName: configuration.schoolName,
    catalogUrl: configuration.catalogUrl,
    catalogAcademicYear: configuration.catalogAcademicYear,
    checkedAt,
    methodology: 'Parsed only the complete alphabetical majors/minors section. The following focus/interest section is a second navigation view over the same catalog and is excluded from the discovery denominator.',
    discoveredCount: rows.length,
    rows: rows.map(row => ({
      ...row,
      classification: configuration.bachelorCredential.test(row.name) && !configuration.explicitExclusions?.[row.name] ? 'accepted-bachelor' : 'excluded-non-bachelor',
      classificationReason: configuration.explicitExclusions?.[row.name]?.reason,
      classificationSourceUrl: configuration.explicitExclusions?.[row.name]?.sourceUrl,
    })),
  }
  const evidenceJsonPath = resolve(root, configuration.evidenceJsonPath)
  await mkdir(dirname(evidenceJsonPath), { recursive: true })
  await writeFile(evidenceJsonPath, `${JSON.stringify(evidence, null, 2)}\n`, 'utf8')

  const result: CatalogReconciliation = {
    schoolId: configuration.schoolId,
    schoolName: configuration.schoolName,
    catalogUrl: configuration.catalogUrl,
    expectedDomains: configuration.expectedDomains,
    catalogAcademicYear: configuration.catalogAcademicYear,
    platform: 'CourseLeaf collapsible Undergraduate Majors and Minors index',
    sourceUrls: [configuration.catalogUrl, ...Object.values(configuration.explicitExclusions || {}).map(item => item.sourceUrl)],
    checkedAt,
    discoveredCount: rows.length,
    records,
    exclusions,
    unresolved: [],
    methodology: 'Reconciled every unique row in the complete official alphabetical undergraduate index. Accepted records must end in an explicit bachelor credential and remain available on their exact official program page. Minors, the undeclared advising route and a centrally stale discontinued degree remain explicit exclusions. The duplicate focus/interest navigation is not double-counted.',
    note: `All ${rows.length} official alphabetical index rows were reconciled: ${records.length} exact bachelor identities and ${exclusions.length} explicit non-bachelor exclusions.`,
  }
  await writeCatalogAudit(resolve(root, configuration.auditPath), result)
  if (!process.argv.includes('--audit-only')) await importCatalogReconciliation(result)
  process.stdout.write(`${configuration.schoolName} catalog complete: ${records.length} bachelor identities + ${exclusions.length} exclusions = ${rows.length} official alphabetical rows.\n`)
}

await main()
