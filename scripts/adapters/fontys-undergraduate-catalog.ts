import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, readOfficialOrEvidence, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

const schoolId = 'catalog-netherlands-12'
const schoolName = 'Fontys University of Applied Sciences'
export const fontysDirectoryUrl = 'https://www.fontys.nl/en/Programmes.htm?page=all'
const evidencePath = resolve(process.cwd(), 'docs/catalog-evidence/fontys/all-programmes.official.html')
const compact = (value: string) => value.replace(/<[^>]+>/g, ' ').replace(/&amp;/gi, '&').replace(/&nbsp;/gi, ' ').replace(/&eacute;/gi, 'é').replace(/&[a-z#0-9]+;/gi, ' ').replace(/\s+/g, ' ').trim()

type Card = { url: string; name: string; body: string; mode: 'full-time' | 'part-time' | 'dual' | 'other'; language: string[]; campus: string }

export const parseFontysDirectory = (html: string, checkedAt = currentHongKongDate()): CatalogReconciliation => {
  const allCards = [...html.matchAll(/<a class="card card-detail--ska" href="([^"]+)">([\s\S]*?)<\/a>/gi)]
  if (allCards.length !== 351) throw new Error(`${schoolName}: expected 351 official all-programme cards.`)
  const bachelorCards = allCards.filter(match => /<span class="chip chip--medium chip--primary">\s*Bachelor\b/i.test(match[2]))
  if (bachelorCards.length !== 144) throw new Error(`${schoolName}: expected 144 bachelor cards in the official unpaginated finder.`)
  const rows: Card[] = bachelorCards.map(match => {
    const body = compact(match[2])
    const name = compact(match[2].match(/<h4>([\s\S]*?)<\/h4>/i)?.[1] || '')
    const url = new URL(match[1], 'https://www.fontys.nl').toString()
    const mode = /\bPart-time\b/i.test(body) ? 'part-time' : /\bDual\b/i.test(body) ? 'dual' : /\bFull-time\b/i.test(body) ? 'full-time' : 'other'
    const language = [/(?:^|\s)English(?:\s|$)/i.test(body) ? 'English' : '', /(?:^|\s)Dutch(?:\s|$)/i.test(body) ? 'Dutch' : ''].filter(Boolean)
    const afterName = body.slice(body.indexOf(name) + name.length)
    const campus = [...new Set(['Eindhoven', 'Tilburg', 'Venlo', 'Sittard', 'Den Bosch'].filter(city => new RegExp(`\\b${city}\\b`, 'i').test(afterName)))].join('; ') || 'Exact official page controls campus'
    if (!name) throw new Error(`${schoolName}: bachelor card lacks a programme name (${url}).`)
    return { url, name, body, mode, language, campus }
  })
  if (new Set(rows.map(row => row.url)).size !== rows.length) throw new Error(`${schoolName}: duplicate bachelor URL in official catalogue.`)

  const records: UndergraduateProgramIdentity[] = rows.map(row => ({
    id: `program-fontys-${catalogSlug(new URL(row.url).pathname)}`,
    schoolId,
    officialName: row.mode === 'other' ? row.name : `${row.name} — ${row.mode}`,
    degreeType: 'Bachelor',
    subjectAreas: catalogSubjectAreas(row.name),
    programUrl: row.url,
    sourceUrl: fontysDirectoryUrl,
    sourceName: 'Fontys official unpaginated programme finder',
    checkedAt,
    status: 'verified-identity',
    discoveryMethod: 'official-course-catalog',
    confidence: 0.995,
    note: 'Exact official finder card retained as a distinct route; attendance mode and language are publisher-labelled.',
    canonicalProgramKey: row.url,
    catalogAcademicYear: '2026-2027',
    catalogSourceUrl: fontysDirectoryUrl,
    campus: row.campus,
    teachingLanguage: row.language,
    attendanceMode: row.mode === 'part-time' ? 'part-time' : 'full-time',
    deliveryMode: 'on-campus',
    currentStatus: 'current',
  }))
  const exclusions = allCards.filter(match => !/<span class="chip chip--medium chip--primary">\s*Bachelor\b/i.test(match[2])).map(match => ({ officialName: compact(match[2].match(/<h4>([\s\S]*?)<\/h4>/i)?.[1] || 'Unnamed official finder item'), url: new URL(match[1], 'https://www.fontys.nl').toString(), reason: `Official finder type is ${compact(match[2].match(/<span class="chip chip--medium chip--primary">([\s\S]*?)<svg/i)?.[1] || 'not Bachelor')}; outside bachelor scope.` }))

  return { schoolId, schoolName, catalogUrl: fontysDirectoryUrl, expectedDomains: ['fontys.nl'], catalogAcademicYear: '2026-2027', platform: 'Fontys official unpaginated Study Programme Finder', sourceUrls: [fontysDirectoryUrl, ...records.map(record => record.programUrl), ...exclusions.map(item => item.url)], checkedAt, discoveredCount: allCards.length, records, exclusions, unresolved: [], methodology: 'Loaded the official finder with page=all, parsed every programme card, retained every publisher-labelled Bachelor route including Dutch, English, full-time and part-time routes, and explicitly excluded every non-Bachelor card by its published type.', note: `351 official finder cards = ${records.length} verified bachelor routes + ${exclusions.length} explicit non-bachelor exclusions + 0 unresolved.` }
}

const main = async () => {
  const html = await readOfficialOrEvidence(fontysDirectoryUrl, evidencePath, process.argv.includes('--refresh'), { minLength: 500_000, timeoutMs: 120_000 })
  const result = parseFontysDirectory(html)
  await writeCatalogAudit(resolve(process.cwd(), 'docs/fontys-undergraduate-catalog-audit.json'), result)
  if (!process.argv.includes('--audit-only')) await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: ${result.discoveredCount} cards = ${result.records.length} bachelor routes + ${result.exclusions.length} exclusions; 0 unresolved.\n`)
}

if (process.argv[1]?.endsWith('fontys-undergraduate-catalog.ts')) await main()
