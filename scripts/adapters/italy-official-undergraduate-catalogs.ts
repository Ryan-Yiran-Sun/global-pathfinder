import { createHash } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import {
  catalogSlug,
  catalogSubjectAreas,
  currentHongKongDate,
  importCatalogReconciliations,
  readOfficialOrEvidence,
  writeCatalogAudit,
  type CatalogExclusion,
  type CatalogReconciliation,
} from '../lib/catalog-reconciliation'

type InstitutionConfig = {
  schoolId: string
  schoolName: string
  catalogUrl: string
  evidencePath: string
  auditPath: string
  expectedDomains: string[]
  platform: string
  parse: (html: string, checkedAt: string) => CatalogReconciliation
}

const decode = (value: string) => value
  .replace(/&amp;/gi, '&').replace(/&quot;/gi, '"').replace(/&#0?39;|&apos;/gi, "'")
  .replace(/&nbsp;/gi, ' ').replace(/&ndash;/gi, '–').replace(/&mdash;/gi, '—')
  .replace(/&lt;/gi, '<').replace(/&gt;/gi, '>')
  .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
const compact = (value: string) => decode(value.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim()
const shortHash = (value: string) => createHash('sha1').update(value).digest('hex').slice(0, 12)
const absolute = (value: string, base: string) => new URL(decode(value), base).toString()
const languageList = (value: string) => {
  const normalized = compact(value).toUpperCase()
  const languages: string[] = []
  if (/\b(?:IT|ITA|ITALIAN)\b/.test(normalized)) languages.push('Italian')
  if (/\b(?:EN|ENG|ENGLISH)\b/.test(normalized)) languages.push('English')
  return languages.length ? languages : undefined
}

const identity = (input: {
  idPrefix: string
  schoolId: string
  officialName: string
  degreeType: string
  programUrl: string
  catalogUrl: string
  checkedAt: string
  catalogAcademicYear: string
  language?: string
  campus?: string
  note: string
}): UndergraduateProgramIdentity => ({
  id: `program-${input.idPrefix}-${catalogSlug(input.programUrl).slice(0, 72)}-${shortHash(input.programUrl)}`,
  schoolId: input.schoolId,
  officialName: input.officialName,
  degreeType: input.degreeType,
  subjectAreas: catalogSubjectAreas(input.officialName),
  programUrl: input.programUrl,
  sourceUrl: input.catalogUrl,
  sourceName: `${input.schoolId} official degree catalogue`,
  checkedAt: input.checkedAt,
  status: 'verified-identity',
  discoveryMethod: 'official-course-catalog',
  confidence: 0.995,
  note: input.note,
  canonicalProgramKey: input.programUrl,
  catalogAcademicYear: input.catalogAcademicYear,
  catalogSourceUrl: input.catalogUrl,
  campus: input.campus,
  teachingLanguage: input.language ? languageList(input.language) : undefined,
  attendanceMode: 'full-time',
  deliveryMode: 'on-campus',
  currentStatus: 'current',
})

const polimiUrl = 'https://www.polimi.it/formazione/corsi-di-laurea'
export const parsePolimiUndergraduateDirectory = (html: string, checkedAt = currentHongKongDate()): CatalogReconciliation => {
  const stated = Number(html.match(/counter_number">\s*(\d+)\s*<\/span>\s*Corsi di laurea disponibili/i)?.[1])
  const blocks = [...html.matchAll(/<li class="list-group-item[^>]*>([\s\S]*?)<\/li>/gi)].map((match) => match[1])
  const rows = blocks.map((block) => {
    const href = block.match(/<a[^>]+href="([^"]*\/dettaglio-corso\/[^"]+)"/i)?.[1]
    const name = compact(block.match(/<p class="strong">([\s\S]*?)<\/p>/i)?.[1] || '')
    const campus = compact(block.match(/class="campusName">([\s\S]*?)<\/span>/i)?.[1] || '')
    const language = compact(block.match(/info-label--internet[\s\S]*?<span>([\s\S]*?)<\/span>/i)?.[1] || '')
    return href && name ? { url: absolute(href, polimiUrl), name, campus, language } : null
  }).filter((row): row is NonNullable<typeof row> => Boolean(row))
  const unique = [...new Map(rows.map((row) => [row.url, row])).values()]
  if (stated !== 29 || unique.length !== stated) throw new Error(`Politecnico di Milano: expected the publisher's 29 Laurea rows, found ${unique.length}.`)
  const records = unique.map((row) => identity({ idPrefix: 'polimi', schoolId: 'catalog-italy-0', officialName: row.name, degreeType: /edile.architettura|medtec/i.test(row.name) ? 'Laurea magistrale a ciclo unico (single-cycle)' : 'Laurea (first-cycle)', programUrl: row.url, catalogUrl: polimiUrl, checkedAt, catalogAcademicYear: '2026-2027', language: row.language, campus: row.campus, note: 'Accepted from the complete official Laurea directory. Single-cycle routes retained where the university itself includes them in this undergraduate-entry catalogue.' }))
  return { schoolId: 'catalog-italy-0', schoolName: 'Politecnico di Milano', catalogUrl: polimiUrl, expectedDomains: ['polimi.it'], catalogAcademicYear: '2026-2027', platform: 'Polimi TYPO3 Didattica Laurea directory', sourceUrls: [polimiUrl, ...records.map((record) => record.programUrl)], checkedAt, discoveredCount: 29, records, exclusions: [], unresolved: [], methodology: 'Reconciled the publisher-stated 29 available Laurea programmes against 29 unique exact-detail routes; retained first-cycle and explicitly listed single-cycle entry routes.', note: '29 official rows = 29 verified + 0 excluded + 0 unresolved.' }
}

const politoUrl = 'https://www.polito.it/en/education/bachelor-s-degree-programmes'
export const parsePolitoUndergraduateDirectory = (html: string, checkedAt = currentHongKongDate()): CatalogReconciliation => {
  const blocks = [...html.matchAll(/<article[^>]*class="pol-courses--list-item"([^>]*)>([\s\S]*?)<\/article>/gi)]
  const rows = blocks.map((match) => {
    const attributes = match[1], block = match[2]
    const link = block.match(/<a[^>]+href="([^"]*\/bachelor-s-degree-programmes\/[^"]+)"[^>]+data-course-searcheable/i)
    const name = compact(link?.[0].match(/>([\s\S]*)$/)?.[1] || block.match(/<h3>[\s\S]*?<a[^>]*>([\s\S]*?)<\/a>/i)?.[1] || '')
    const campus = compact(block.match(/pol-course-data--site[\s\S]*?<dd[^>]*>([\s\S]*?)<\/dd>/i)?.[1] || '')
    return link?.[1] && name ? { url: absolute(link[1], politoUrl), name, campus, language: attributes.match(/data-course-languages="([^"]*)"/i)?.[1] || '' } : null
  }).filter((row): row is NonNullable<typeof row> => Boolean(row))
  const unique = [...new Map(rows.map((row) => [row.url, row])).values()]
  if (unique.length !== 24) throw new Error(`Politecnico di Torino: expected 24 official bachelor rows, found ${unique.length}.`)
  const records = unique.map((row) => identity({ idPrefix: 'polito', schoolId: 'catalog-italy-3', officialName: row.name, degreeType: "Bachelor's degree / Laurea", programUrl: row.url, catalogUrl: politoUrl, checkedAt, catalogAcademicYear: '2026-2027', language: row.language, campus: row.campus, note: 'Accepted from the complete official bachelor-degree directory; publisher language and location metadata retained.' }))
  return { schoolId: 'catalog-italy-3', schoolName: 'Politecnico di Torino', catalogUrl: politoUrl, expectedDomains: ['polito.it'], catalogAcademicYear: '2026-2027', platform: 'Polito Drupal official degree directory', sourceUrls: [politoUrl, ...records.map((record) => record.programUrl)], checkedAt, discoveredCount: 24, records, exclusions: [], unresolved: [], methodology: 'Enumerated every unique exact programme card in the official Bachelor’s degree programmes directory and retained publisher language/location metadata.', note: '24 official rows = 24 verified + 0 excluded + 0 unresolved.' }
}

const sapienzaUrl = 'https://corsidilaurea.uniroma1.it/en'
const singleCycleClasses = new Set(['LM-4 C.U.', 'LM-13', 'LM-41', 'LM-42', 'LM-46', 'LM-85 BIS', 'LMG/01'])
const sapienzaUndergraduateClass = (degreeClass: string) => degreeClass.toUpperCase().startsWith('L-') || degreeClass.toUpperCase().startsWith('L/') || singleCycleClasses.has(degreeClass.toUpperCase())
export const parseSapienzaDegreeDirectory = (html: string, checkedAt = currentHongKongDate()): CatalogReconciliation => {
  const blocks = [...html.matchAll(/<li class="corso-card">([\s\S]*?)<\/li>/gi)].map((match) => match[1])
  const rows = blocks.map((block) => {
    const href = block.match(/href="([^"]*\/course\/(\d+))"/i)
    const headingName = compact(block.match(/<h5[^>]*>[\s\S]*?<a[^>]*>([\s\S]*?)<\/a>/i)?.[1] || '')
    const imageName = compact(block.match(/<img[^>]+(?:alt|title)="([^"]+)"/i)?.[1] || '')
    const name = headingName || imageName || `Programme ${href?.[2] || ''}`
    const displayedCode = compact(block.match(/Programme code<\/span>\s*([^<]+)/i)?.[1] || '')
    const code = href?.[2] || displayedCode
    const degreeClass = compact(block.match(/corso--tipologia"><span[^>]*><\/span>\s*([^<]+)/i)?.[1] || '')
    const language = compact(block.match(/corso--languages[\s\S]*?<\/span>([\s\S]*?)<\/div>/i)?.[1] || '')
    const admission = compact(block.match(/Admission procedure<\/span>([\s\S]*?)<\/div>/i)?.[1] || '')
    return href?.[1] && name && degreeClass ? { url: absolute(href[1], sapienzaUrl), name, code, degreeClass, language, admission } : null
  }).filter((row): row is NonNullable<typeof row> => Boolean(row))
  const unique = [...new Map(rows.map((row) => [row.code, row])).values()]
  if (blocks.length !== 350 || unique.length !== 319) throw new Error(`Sapienza: expected 350 thematic-area card occurrences reconciling to 319 unique current 2026/27 programme codes, found ${blocks.length} cards / ${unique.length} unique codes.`)
  const undergraduate = unique.filter((row) => sapienzaUndergraduateClass(row.degreeClass))
  const excluded = unique.filter((row) => !sapienzaUndergraduateClass(row.degreeClass))
  const records = undergraduate.map((row) => identity({ idPrefix: `sapienza-${row.code}`, schoolId: 'catalog-italy-1', officialName: `${row.name} — ${row.code}`, degreeType: singleCycleClasses.has(row.degreeClass.toUpperCase()) ? `${row.degreeClass} single-cycle master's degree` : row.degreeClass.toUpperCase() === 'L-P01' ? 'L-P01 Professional Orientation Degree (first-cycle)' : `${row.degreeClass} Bachelor / Laurea`, programUrl: row.url, catalogUrl: sapienzaUrl, checkedAt, catalogAcademicYear: '2026-2027', language: row.language, note: `Official programme code ${row.code}; admission procedure published in catalogue: ${row.admission || 'not stated'}.` }))
  const exclusions: CatalogExclusion[] = excluded.map((row) => ({ officialName: `${row.name} — ${row.code}`, url: row.url, reason: `Official degree class ${row.degreeClass} is a second-cycle master's programme, not an undergraduate-entry Laurea or legally defined single-cycle programme.` }))
  return { schoolId: 'catalog-italy-1', schoolName: 'Sapienza University of Rome', catalogUrl: sapienzaUrl, expectedDomains: ['corsidilaurea.uniroma1.it', 'uniroma1.it'], catalogAcademicYear: '2026-2027', platform: 'Sapienza Drupal 7 official course catalogue', sourceUrls: [sapienzaUrl, ...unique.map((row) => row.url)], checkedAt, discoveredCount: 319, records, exclusions, unresolved: [], methodology: 'Reconciled 350 thematic-area card occurrences to 319 unique programme-code routes in the 2026/27 official catalogue. Accepted Italian first-cycle L-* / L/* classes and legally defined single-cycle LM-4 c.u., LM-13, LM-41, LM-42, LM-46, LM-85 bis and LMG/01 routes; explicitly excluded all other second-cycle LM routes.', note: `350 thematic display occurrences reconcile to 319 exact programmes = ${records.length} verified undergraduate-entry routes + ${exclusions.length} second-cycle exclusions + 0 unresolved.` }
}

const luissSitemapRoot = 'https://www.luiss.it/sitemap.xml'
export const parseLuissSitemaps = (xml: string, checkedAt = currentHongKongDate()): CatalogReconciliation => {
  const urls = [...xml.matchAll(/<loc>(https:\/\/www\.luiss\.it\/en\/university\/about-us\/quality-assurance\/teaching\/educational-offerings\/academic-year-2026-2027\/bachelors-degree-[^<]+)<\/loc>/gi)].map((match) => decode(match[1]))
  const unique = [...new Set(urls)]
  if (unique.length !== 7) throw new Error(`LUISS: expected seven 2026/27 official bachelor's programme records, found ${unique.length}.`)
  const names: Record<string, string> = {
    'bachelors-degree-program-business-administration': 'Business Administration',
    'bachelors-degree-program-economics-and-business': 'Economics and Business',
    'bachelors-degree-program-economics-and-management': 'Economics and Management',
    'bachelors-degree-program-global-law': 'Global Law',
    'bachelors-degree-program-management-and-artificial-intelligence': 'Management and Artificial Intelligence',
    'bachelors-degree-program-political-science': 'Political Science',
    'bachelors-degree-program-politics-philosophy-and-economics': 'Politics, Philosophy and Economics',
  }
  const records = unique.map((url) => {
    const slug = url.split('/').at(-1) || ''
    const officialName = names[slug]
    if (!officialName) throw new Error(`LUISS: unrecognised 2026/27 bachelor route ${url}`)
    return identity({ idPrefix: 'luiss', schoolId: 'catalog-italy-5', officialName, degreeType: "Bachelor's degree / Laurea", programUrl: url, catalogUrl: luissSitemapRoot, checkedAt, catalogAcademicYear: '2026-2027', language: /global-law|management-and-artificial-intelligence|politics-philosophy-and-economics|economics-and-business|business-administration/.test(slug) ? 'English' : 'Italian English', campus: 'Rome', note: 'Current programme identity taken from LUISS official 2026/27 quality-assurance educational-offering record.' })
  })
  return { schoolId: 'catalog-italy-5', schoolName: 'LUISS University', catalogUrl: luissSitemapRoot, expectedDomains: ['luiss.it'], catalogAcademicYear: '2026-2027', platform: 'LUISS Drupal official sitemap + quality-assurance educational offering', sourceUrls: [luissSitemapRoot, ...records.map((record) => record.programUrl)], checkedAt, discoveredCount: 7, records, exclusions: [], unresolved: [], methodology: 'Read all official sitemap pages and selected every record under the exact academic-year-2026-2027 bachelor-degree programme path. Older cycles and student-service pages are excluded before discovery counting.', note: '7 current 2026/27 bachelor programme records = 7 verified + 0 excluded + 0 unresolved.' }
}

const configs: InstitutionConfig[] = [
  { schoolId: 'catalog-italy-0', schoolName: 'Politecnico di Milano', catalogUrl: polimiUrl, evidencePath: 'docs/catalog-evidence/italy/polimi-laurea-2026-27.official.html', auditPath: 'docs/polimi-undergraduate-catalog-audit.json', expectedDomains: ['polimi.it'], platform: 'TYPO3', parse: parsePolimiUndergraduateDirectory },
  { schoolId: 'catalog-italy-3', schoolName: 'Politecnico di Torino', catalogUrl: politoUrl, evidencePath: 'docs/catalog-evidence/italy/polito-bachelors-2026-27.official.html', auditPath: 'docs/polito-undergraduate-catalog-audit.json', expectedDomains: ['polito.it'], platform: 'Drupal', parse: parsePolitoUndergraduateDirectory },
  { schoolId: 'catalog-italy-1', schoolName: 'Sapienza University of Rome', catalogUrl: sapienzaUrl, evidencePath: 'docs/catalog-evidence/italy/sapienza-course-catalogue-2026-27.official.html', auditPath: 'docs/sapienza-undergraduate-catalog-audit.json', expectedDomains: ['corsidilaurea.uniroma1.it'], platform: 'Drupal 7', parse: parseSapienzaDegreeDirectory },
]

const main = async () => {
  const refresh = process.argv.includes('--refresh')
  const selected = configs.filter((config) => !process.argv.some((argument) => argument.startsWith('--school=')) || process.argv.includes(`--school=${config.schoolId}`))
  const results = await Promise.all(selected.map(async (config) => {
    const html = await readOfficialOrEvidence(config.catalogUrl, resolve(process.cwd(), config.evidencePath), refresh, { minLength: 5_000, timeoutMs: 90_000 })
    const result = config.parse(html, currentHongKongDate())
    await writeCatalogAudit(resolve(process.cwd(), config.auditPath), result)
    return result
  }))
  const stageDirectory = resolve(process.cwd(), 'docs/import-staging/italy/catalogs')
  await mkdir(stageDirectory, { recursive: true })
  await Promise.all(results.map((result) => writeFile(resolve(stageDirectory, `${result.schoolId}.json`), `${JSON.stringify(result, null, 2)}\n`, 'utf8')))
  if (!process.argv.includes('--audit-only')) await importCatalogReconciliations(results)
  for (const result of results) process.stdout.write(`${result.schoolName}: ${result.discoveredCount} = ${result.records.length} verified + ${result.exclusions.length} excluded + ${result.unresolved.length} unresolved.\n`)
}

if (process.argv[1]?.endsWith('italy-official-undergraduate-catalogs.ts')) await main()
