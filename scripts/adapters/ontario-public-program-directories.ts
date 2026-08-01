import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { canonicalCatalogUrl, catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, readOfficialOrEvidence, type CatalogExclusion, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

const root = process.cwd()
const compact = (value: string) => value.replace(/<script\b[\s\S]*?<\/script>/gi, ' ').replace(/<style\b[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&amp;|&#038;/gi, '&').replace(/&nbsp;|&#160;/gi, ' ').replace(/&rsquo;|&#8217;/gi, '’').replace(/&#8211;|&ndash;/gi, '–').replace(/&#8212;|&mdash;/gi, '—').replace(/&#39;|&apos;/gi, "'").replace(/&quot;/gi, '"').replace(/\s+/g, ' ').trim()
const cleanUrl = (value: string) => { const url = new URL(value.replace(/&amp;/g, '&')); if (url.protocol === 'http:' && /(?:^|\.)westerncalendar\.uwo\.ca$/i.test(url.hostname)) url.protocol = 'https:'; return canonicalCatalogUrl(url.toString()) }
const queensKnownRedirect = (value: string) => value.replace('/undergraduate/degrees-programs-study/major-applied-economics-apec', '/undergraduate/degree-plans-offered-department-economics/major-applied-economics-apec').replace('/undergraduate/degrees-programs-study/politics-philosophy-and-economics-ppec', '/undergraduate/degree-plans-offered-department-economics/politics-philosophy-and-economics-ppec')
const degreeFrom = (name: string, fallback = 'Undergraduate bachelor pathway') => name.match(/\b(?:B\.?A\.?|B\.?Sc\.?|BASc|BESc|BEng|BFA|BMus|BEd|BComm|BCom|BHSc|BKin|BN|BFA|BMOS|HBA|Bachelor(?: of [A-Za-z &-]+)?)(?:\b|\))/i)?.[0] || fallback
const identity = (schoolId: string, prefix: string, name: string, degreeType: string, programUrl: string, sourceUrl: string, sourceName: string, academicYear: string, note: string, checkedAt: string, index: number): UndergraduateProgramIdentity => ({ id: `program-${prefix}-${catalogSlug(name)}-${String(index + 1).padStart(3, '0')}`, schoolId, officialName: name, degreeType, subjectAreas: catalogSubjectAreas(name), programUrl, sourceUrl, sourceName, checkedAt, status: 'verified-identity', discoveryMethod: 'official-course-catalog', confidence: 0.99, note, canonicalProgramKey: programUrl, catalogAcademicYear: academicYear, catalogSourceUrl: sourceUrl, campus: 'Ontario, Canada; exact route page controls campus', teachingLanguage: ['English'], attendanceMode: 'unknown', deliveryMode: 'unknown', currentStatus: /on hold/i.test(name) ? 'teach-out' : 'current' })

export const parseMcMasterDirectory = (html: string, checkedAt = currentHongKongDate()): CatalogReconciliation => {
  const schoolId = 'catalog-canada-0', schoolName = 'McMaster University', catalogUrl = 'https://future.mcmaster.ca/programs/'
  const rows = [...html.matchAll(/<h3[^>]*class="[^"]*card-title[^"]*"[^>]*>\s*<a[^>]+href="(https:\/\/future\.mcmaster\.ca\/programs\/[^"?#]+\/?)"[^>]*>([\s\S]*?)<span\b/gi)].map((match) => ({ url: cleanUrl(match[1]), name: compact(match[2]) }))
  const unique = [...new Map(rows.map((row) => [row.url, row])).values()]
  if (unique.length !== 25) throw new Error(`${schoolName}: expected the complete 25-card official direct-entry directory; found ${unique.length}.`)
  const exclusions: CatalogExclusion[] = [], records: UndergraduateProgramIdentity[] = []
  for (const [index, row] of unique.entries()) {
    if (/^Medicine$|^Physician Assistant$/i.test(row.name)) { exclusions.push({ officialName: row.name, url: row.url, reason: 'Official future-student card is a professional medical route and not a direct-entry undergraduate bachelor identity.' }); continue }
    records.push(identity(schoolId, 'mcmaster', row.name, degreeFrom(row.name), row.url, catalogUrl, 'McMaster official complete undergraduate direct-entry program directory', '2026 live future-student directory', 'Exact current direct-entry program/gateway card. Upper-year specializations are separate academic-plan evidence and are not invented as direct-entry applications.', checkedAt, index))
  }
  return { schoolId, schoolName, catalogUrl, expectedDomains: ['future.mcmaster.ca', 'mcmaster.ca'], catalogAcademicYear: '2026 live future-student directory', platform: 'McMaster WordPress official undergraduate program cards', sourceUrls: [catalogUrl, ...unique.map((row) => row.url)], checkedAt, discoveredCount: unique.length, records, exclusions, unresolved: [], methodology: 'Parsed every card in McMaster’s official undergraduate Programs directory. Retained each direct-entry bachelor program/gateway and explicitly excluded the two professional medical routes.', note: `${unique.length} official cards = ${records.length} verified direct-entry identities + ${exclusions.length} professional-route exclusions + 0 unresolved.` }
}

export const parseQueensDirectory = (html: string, checkedAt = currentHongKongDate()): CatalogReconciliation => {
  const schoolId = 'catalog-canada-1', schoolName = 'Queen’s University', catalogUrl = 'https://www.queensu.ca/academics/programs'
  const allRows = [...html.matchAll(/<div class="row"><button[^>]*>([\s\S]*?)<\/button>([\s\S]*?)(?=<div class="row"><button|<\/div>\s*<\/div>\s*<\/div>\s*<form)/gi)].map((match) => ({ name: compact(match[1]), body: match[2] }))
  if (allRows.length !== 253) throw new Error(`${schoolName}: expected complete 253-row official all-level directory; found ${allRows.length}.`)
  const undergraduate = allRows.filter((row) => /<li>[^<]*(?:bachelor’s|bachelor's)\s*\/\s*undergraduate program[^<]*<\/li>/i.test(row.body))
  if (undergraduate.length !== 82) throw new Error(`${schoolName}: expected 82 official bachelor/undergraduate rows; found ${undergraduate.length}.`)
  const records = undergraduate.map((row, index) => {
    const links = [...row.body.matchAll(/<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)].map((match) => ({ url: cleanUrl(new URL(match[1].replace(/&amp;/g, '&'), catalogUrl).toString()), text: compact(match[2]) }))
    const selected = links.find((link) => /queensu\.ca\/academic-calendar\//i.test(link.url) && !/\/search\//i.test(link.url)) || links.find((link) => /undergraduate/i.test(link.text)) || links[0]
    if (!selected) throw new Error(`${schoolName}: no exact official route link for ${row.name}.`)
    const selectedUrl = queensKnownRedirect(selected.url)
    const record = identity(schoolId, 'queens', row.name, degreeFrom(compact(row.body)), selectedUrl, catalogUrl, 'Queen’s official complete all-level Programs directory filtered by its bachelor’s / undergraduate program label', '2026 live public Programs directory', 'Exact official bachelor/undergraduate program identity from the university-wide directory; the most specific official undergraduate or academic-calendar route is retained.', checkedAt, index)
    record.canonicalProgramKey = `${selectedUrl}#queens-program=${catalogSlug(row.name)}`
    return record
  })
  return { schoolId, schoolName, catalogUrl, expectedDomains: ['queensu.ca'], catalogAcademicYear: '2026 live public Programs directory', platform: 'Queen’s Drupal all-level Programs finder', sourceUrls: [catalogUrl, ...records.map((record) => record.programUrl)], checkedAt, discoveredCount: allRows.length, records, exclusions: allRows.filter((row) => !undergraduate.includes(row)).map((row) => ({ officialName: row.name, url: catalogUrl, reason: 'Official all-level Programs row is not labelled bachelor’s / undergraduate program by Queen’s.' })), unresolved: [], methodology: 'Reconciled every row in Queen’s official university-wide Programs directory. The publisher’s own degree classification determines inclusion; all non-bachelor rows remain explicit exclusions.', note: `${allRows.length} official all-level rows = ${records.length} bachelor/undergraduate identities + ${allRows.length - records.length} explicit non-bachelor exclusions + 0 unresolved.` }
}

type WesternProgram = { TAXONOMY: string[]; PROGRAM: string; SLUG: string; TAB1: { TEXT: string } }
export const parseWesternDirectory = (json: string, checkedAt = currentHongKongDate()): CatalogReconciliation => {
  const schoolId = 'catalog-canada-2', schoolName = 'Western University', catalogUrl = 'https://welcome.uwo.ca/what-can-i-study/undergraduate-programs/index.html', dataUrl = 'https://welcome.uwo.ca/data/program-finder.json'
  const programs = JSON.parse(json) as WesternProgram[]
  if (programs.length !== 52) throw new Error(`${schoolName}: expected 52 official finder subjects; found ${programs.length}.`)
  const discoveries = programs.flatMap((program) => [...program.TAB1.TEXT.matchAll(/<a[^>]+href="([^"]*Modules\.cfm[^"]*)"[^>]*>([\s\S]*?)<\/a>/gi)].map((match) => ({ parent: program.PROGRAM, url: cleanUrl(match[1]), name: compact(match[2]) })))
  const unique = [...new Map(discoveries.map((row) => [row.url, row])).values()]
  if (discoveries.length !== 269 || unique.length !== 262) throw new Error(`${schoolName}: expected 269 module occurrences / 262 canonical exact module URLs after HTTP/HTTPS mirror normalization; found ${discoveries.length} / ${unique.length}.`)
  const exclusions = unique.filter((row) => /\bMinor\b/i.test(row.name)).map((row) => ({ officialName: row.name, url: row.url, reason: 'Official Western module is explicitly a Minor and does not constitute a standalone undergraduate degree-plan identity.' }))
  const accepted = unique.filter((row) => !/\bMinor\b/i.test(row.name))
  const records = accepted.map((row, index) => identity(schoolId, 'western', `${row.name} — ${row.parent}`, degreeFrom(row.name), row.url, dataUrl, 'Western official undergraduate Program Finder JSON and exact Academic Calendar module routes', '2026 live program finder / SelectedCalendar=Live', 'Exact non-minor academic module linked by the current official undergraduate finder. Parent finder subject is retained to distinguish repeated printed award labels.', checkedAt, index))
  return { schoolId, schoolName, catalogUrl, expectedDomains: ['welcome.uwo.ca', 'westerncalendar.uwo.ca', 'uwo.ca'], catalogAcademicYear: '2026 live program finder / SelectedCalendar=Live', platform: 'Western official JSON program finder plus Academic Calendar modules', sourceUrls: [catalogUrl, dataUrl, ...records.map((record) => record.programUrl)], checkedAt, discoveredCount: unique.length, records, exclusions, unresolved: [], methodology: 'Loaded all 52 official undergraduate finder subjects, enumerated every linked Academic Calendar module, normalized the official Calendar’s HTTP/HTTPS mirrors, deduplicated repeated ModuleID routes, retained all non-minor plans and explicitly excluded every Minor.', note: `${discoveries.length} displayed module occurrences reconcile to ${unique.length} canonical exact module URLs = ${records.length} degree-plan identities + ${exclusions.length} minor exclusions + 0 unresolved.` }
}

type WindsorProgram = { id: number; title: string; link: string; levelsOfStudy: string[]; highlights: false | Array<{ content?: string }> }
export const parseWindsorDirectory = (html: string, checkedAt = currentHongKongDate()): CatalogReconciliation => {
  const schoolId = 'catalog-canada-16', schoolName = 'University of Windsor', catalogUrl = 'https://www.future.uwindsor.ca/programs/'
  const embedded = html.match(/window\.programsData\s*=\s*(\[[\s\S]*?\]);\s*window\.facultyData/)
  if (!embedded) throw new Error(`${schoolName}: embedded official programsData was not found.`)
  const all = JSON.parse(embedded[1]) as WindsorProgram[]
  if (all.length !== 175) throw new Error(`${schoolName}: expected 175 official all-level rows; found ${all.length}.`)
  const undergraduate = all.filter((row) => row.levelsOfStudy.includes('Undergraduate'))
  if (undergraduate.length !== 97) throw new Error(`${schoolName}: expected 97 publisher-labelled Undergraduate rows; found ${undergraduate.length}.`)
  const records = undergraduate.map((row, index) => identity(schoolId, 'windsor', compact(row.title), degreeFrom(compact(row.title)), cleanUrl(row.link), catalogUrl, 'University of Windsor official complete Programs archive embedded programsData', '2026 live Programs archive', /on hold/i.test(row.title) || (Array.isArray(row.highlights) && row.highlights.some((item) => /on hold/i.test(item.content || ''))) ? 'Official Undergraduate identity retained but marked teach-out/on-hold; it must not be recommended as an ordinary current intake.' : 'Exact publisher-labelled Undergraduate program identity from the complete official archive.', checkedAt, index))
  const exclusions = all.filter((row) => !undergraduate.includes(row)).map((row) => ({ officialName: compact(row.title), url: cleanUrl(row.link), reason: 'Official Programs archive row is not tagged Undergraduate by the publisher.' }))
  return { schoolId, schoolName, catalogUrl, expectedDomains: ['future.uwindsor.ca', 'uwindsor.ca'], catalogAcademicYear: '2026 live Programs archive', platform: 'University of Windsor WordPress embedded structured programsData', sourceUrls: [catalogUrl, ...all.map((row) => cleanUrl(row.link))], checkedAt, discoveredCount: all.length, records, exclusions, unresolved: [], methodology: 'Parsed the complete structured programsData embedded in Windsor’s official Programs archive. Retained exactly publisher-labelled Undergraduate rows; all other level tags are explicit exclusions. On-hold programs remain identities with teach-out status.', note: `${all.length} official all-level records = ${records.length} undergraduate identities + ${exclusions.length} non-undergraduate exclusions + 0 unresolved.` }
}

const configs = [
  { key: 'mcmaster', url: 'https://future.mcmaster.ca/programs/', path: 'docs/catalog-evidence/mcmaster/undergraduate-programs.official.html', parse: parseMcMasterDirectory, minLength: 70_000 },
  { key: 'queens', url: 'https://www.queensu.ca/academics/programs', path: 'docs/catalog-evidence/queens/all-programs.official.html', parse: parseQueensDirectory, minLength: 300_000 },
  { key: 'western', url: 'https://welcome.uwo.ca/data/program-finder.json', path: 'docs/catalog-evidence/western/program-finder.official.json', parse: parseWesternDirectory, minLength: 100_000 },
  { key: 'windsor', url: 'https://www.future.uwindsor.ca/programs/', path: 'docs/catalog-evidence/windsor/all-programs.official.html', parse: parseWindsorDirectory, minLength: 150_000 },
] as const

const main = async () => {
  const only = process.argv.find((arg) => arg.startsWith('--school='))?.split('=')[1]
  const selected = only ? configs.filter((config) => config.key === only) : configs
  if (!selected.length) throw new Error(`Unknown Ontario directory key: ${only}`)
  const results = await Promise.all(selected.map(async (config) => config.parse(await readOfficialOrEvidence(config.url, resolve(root, config.path), process.argv.includes('--refresh'), { minLength: config.minLength, timeoutMs: 90_000, maxAttempts: 3 }))))
  for (const result of results) await writeCatalogAudit(resolve(root, `docs/${result.schoolId}-undergraduate-catalog-audit.json`), result)
  if (!process.argv.includes('--audit-only')) for (const result of results) await importCatalogReconciliation(result)
  process.stdout.write(results.map((result) => `${result.schoolName}: ${result.discoveredCount} = ${result.records.length} verified + ${result.exclusions.length} excluded + ${result.unresolved.length} unresolved.`).join('\n') + '\n')
}

if (process.argv[1]?.endsWith('ontario-public-program-directories.ts')) await main()
