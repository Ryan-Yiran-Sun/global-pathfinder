import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

type ApiSnapshot = { code: string; desc: string; timestamp: number; column_titles: Record<string, string>; data: string[][] }
const schoolId = 'ucd', schoolName = 'University College Dublin'
const directoryUrl = 'https://hub.ucd.ie/usis/!W_HU_MENU.P_PUBLISH?p_tag=COURSES'
const evidencePath = resolve(process.cwd(), 'docs/catalog-evidence/ucd/course-catalogue.official.json')
const auditPath = resolve(process.cwd(), 'docs/ucd-undergraduate-catalog-audit.json')
const base = 'https://hub.ucd.ie/usis/'
const compact = (value: string) => value.replace(/<[^>]+>/g, ' ').replace(/&amp;/gi, '&').replace(/&nbsp;/gi, ' ').replace(/\s+/g, ' ').trim()
const capture = (value: string, pattern: RegExp) => compact(value.match(pattern)?.[1] || '')

export const parseUcdCatalog = (snapshot: ApiSnapshot, checkedAt = currentHongKongDate()): CatalogReconciliation => {
  if (snapshot.code !== 'CB420-1' || !Array.isArray(snapshot.data) || snapshot.data.length < 900) throw new Error(`${schoolName}: invalid or incomplete official catalogue response.`)
  const rows = snapshot.data.filter((row) => row[8] === 'UG').map((row) => {
    const name = capture(row[0], /<a[^>]*>([\s\S]*?)<\/a>/i)
    const major = row[1]
    const caoCodes = [...row[0].matchAll(/\bDN\d{3}\b/g)].map((match) => match[0])
    return { name, major, level: row[2], award: row[3] || 'Undergraduate award not named in directory', delivery: row[4], attendance: row[5], duration: row[6], disciplines: row[7], college: row[9], special: row[11], caoCodes, url: `${base}!W_HU_MENU.P_PUBLISH?p_tag=COURSE&MAJR=${encodeURIComponent(major)}&AUDIENCE=audienceInt` }
  })
  if (rows.length !== 165 || new Set(rows.map((row) => row.major)).size !== 165) throw new Error(`${schoolName}: expected 165 unique official undergraduate major-code rows.`)
  const records: UndergraduateProgramIdentity[] = rows.map((row) => ({ id: `program-ucd-${catalogSlug(row.major)}`, schoolId, officialName: `${row.name} — ${row.major}`, degreeType: row.award, subjectAreas: catalogSubjectAreas(`${row.name} ${row.disciplines}`), programUrl: row.url, sourceUrl: directoryUrl, sourceName: 'UCD official Course Catalogue public JSON query', checkedAt, status: 'verified-identity', discoveryMethod: 'official-api', confidence: 0.995, note: `${row.caoCodes.length ? `CAO route(s): ${row.caoCodes.join(', ')}. ` : ''}Exact UCD major-code identity retained; parent common-entry courses and named majors/pathways remain distinct because the official catalogue publishes separate records.${row.special ? ` Official special-group marker: ${row.special}.` : ''}`, canonicalProgramKey: row.url, catalogAcademicYear: `Live UCD Course Catalogue checked ${checkedAt}`, catalogSourceUrl: directoryUrl, campus: 'UCD; exact delivery and placement details on programme page', teachingLanguage: ['English'], attendanceMode: row.attendance === 'PT' ? 'part-time' : 'full-time', deliveryMode: /online/i.test(row.delivery) ? 'online' : /blend/i.test(row.delivery) ? 'hybrid' : 'on-campus', currentStatus: 'current' }))
  return { schoolId, schoolName, catalogUrl: directoryUrl, expectedDomains: ['hub.ucd.ie', 'ucd.ie'], catalogAcademicYear: `Live catalogue checked ${checkedAt}`, platform: 'UCD official Banner/Oracle public course catalogue JSON query', sourceUrls: [directoryUrl, ...rows.map((row) => row.url)], checkedAt, discoveredCount: 165, records, exclusions: [], unresolved: [], methodology: 'Fetched the official UCD Course Catalogue page, followed the exact public JSON query used by its DataTable, filtered only rows whose official level code is UG, and retained every unique Major Code as an exact identity.', note: '165 official undergraduate rows = 165 verified exact major-code identities + 0 exclusions + 0 unresolved.' }
}

const fetchSnapshot = async () => {
  const html = await (await fetch(directoryUrl, { headers: { 'user-agent': 'GlobalPathFinderDataAudit/1.0' } })).text()
  const relative = html.match(/"url"\s*:\s*"(W_HU_REPORTING\.P_JSON_QUERY\?[^"\s]+)"/)?.[1]
  if (!relative) throw new Error('UCD official catalogue JSON query was not found.')
  const response = await fetch(new URL(relative, base), { headers: { 'user-agent': 'GlobalPathFinderDataAudit/1.0', referer: directoryUrl } })
  if (!response.ok) throw new Error(`UCD official catalogue query returned HTTP ${response.status}.`)
  return await response.json() as ApiSnapshot
}

const main = async () => {
  let snapshot: ApiSnapshot
  try { snapshot = process.argv.includes('--refresh') ? await fetchSnapshot() : JSON.parse(await readFile(evidencePath, 'utf8')) as ApiSnapshot }
  catch (error) { if (!process.argv.includes('--refresh')) throw new Error('UCD evidence cache missing; run with --refresh.', { cause: error }); throw error }
  if (process.argv.includes('--refresh')) { await mkdir(dirname(evidencePath), { recursive: true }); await writeFile(evidencePath, `${JSON.stringify(snapshot, null, 2)}\n`, 'utf8') }
  const result = parseUcdCatalog(snapshot)
  await writeCatalogAudit(auditPath, result)
  if (!process.argv.includes('--audit-only')) await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: 165 = 165 verified + 0 excluded + 0 unresolved.\n`)
}
if (process.argv[1]?.endsWith('ucd-undergraduate-catalog.ts')) await main()
