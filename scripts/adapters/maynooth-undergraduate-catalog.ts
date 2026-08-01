import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, readOfficialOrEvidence, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

const schoolId = 'catalog-ireland-4', schoolName = 'Maynooth University'
const directoryUrl = 'https://apps.maynoothuniversity.ie/courses/?TARGET=PS&MODE=VIEW_OFFERING&OFFERING_CODE=U_HONS_DEGREES'
const evidencePath = resolve(process.cwd(), 'docs/catalog-evidence/maynooth/honours-degrees-2026-27.official.html')
const compact = (value: string) => value.replace(/<[^>]+>/g, ' ').replace(/&amp;/gi, '&').replace(/&nbsp;/gi, ' ').replace(/\s+/g, ' ').trim()

export const parseMaynoothDirectory = (html: string, checkedAt = currentHongKongDate()): CatalogReconciliation => {
  const raw = [...html.matchAll(/<h4>\s*([^<]+?)\s*-\s*<a[^>]*href="([^"]*TARGET=QUALIFICATION[^"]*)"[^>]*>([\s\S]*?)<\/a>/gi)].map((match) => {
    const relative = match[2].replace(/&amp;/g, '&'), url = new URL(relative, 'https://apps.maynoothuniversity.ie/courses/').toString(), qualificationCode = new URL(url).searchParams.get('QUALIFICATION_CODE') || ''
    return { cao: compact(match[1]), url, name: compact(match[3]), qualificationCode }
  })
  if (raw.length !== 189) throw new Error(`${schoolName}: expected 189 subject-group listing occurrences.`)
  const rows = [...new Map(raw.map((row) => [row.qualificationCode, row])).values()]
  if (rows.length !== 80 || rows.some((row) => !row.qualificationCode) || new Set(rows.map((row) => row.url)).size !== 80) throw new Error(`${schoolName}: expected 80 unique qualification-code identities.`)
  const records: UndergraduateProgramIdentity[] = rows.map((row) => ({ id: `program-maynooth-${catalogSlug(row.qualificationCode)}`, schoolId, officialName: `${row.name} — ${row.cao === 'n/a' ? row.qualificationCode : `${row.cao} / ${row.qualificationCode}`}`, degreeType: row.name, subjectAreas: catalogSubjectAreas(row.name), programUrl: row.url, sourceUrl: directoryUrl, sourceName: 'Maynooth official 2026/27 Prospective Students Honours Degrees system', checkedAt, status: 'verified-identity', discoveryMethod: 'official-course-catalog', confidence: 0.995, note: row.cao === 'n/a' ? 'Official honours-degree qualification route has no CAO code in the publisher; retained by its exact qualification code.' : `Official CAO/MU Apply code ${row.cao}; distinct qualification pathways sharing the same CAO umbrella remain separate.`, canonicalProgramKey: row.url, catalogAcademicYear: '2026-2027', catalogSourceUrl: directoryUrl, campus: 'Maynooth University; exact page controls route and attendance', teachingLanguage: ['English'], attendanceMode: /PART TIME|FLEXIBLE/i.test(row.name) ? 'part-time' : 'full-time', deliveryMode: 'on-campus', currentStatus: 'current' }))
  return { schoolId, schoolName, catalogUrl: directoryUrl, expectedDomains: ['apps.maynoothuniversity.ie', 'maynoothuniversity.ie'], catalogAcademicYear: '2026-2027', platform: 'Maynooth official MDAL prospective-course system', sourceUrls: [directoryUrl, ...rows.map((row) => row.url)], checkedAt, discoveredCount: 80, records, exclusions: [], unresolved: [], methodology: 'Read the official 2026/27 Honours Degrees offering, reconciled 189 subject-group display occurrences by exact QUALIFICATION_CODE, and retained all 80 unique honours-degree routes including explicit non-CAO and part-time routes.', note: '189 display occurrences reconcile to 80 exact qualification identities = 80 verified + 0 excluded + 0 unresolved.' }
}

const main = async () => { const html = await readOfficialOrEvidence(directoryUrl, evidencePath, process.argv.includes('--refresh'), { minLength: 100_000, timeoutMs: 60_000 }); const result = parseMaynoothDirectory(html); await writeCatalogAudit(resolve(process.cwd(), 'docs/maynooth-undergraduate-catalog-audit.json'), result); if (!process.argv.includes('--audit-only')) await importCatalogReconciliation(result); process.stdout.write(`${schoolName}: 80 exact qualification routes; 0 unresolved.\n`) }
if (process.argv[1]?.endsWith('maynooth-undergraduate-catalog.ts')) await main()
