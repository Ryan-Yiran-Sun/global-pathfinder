import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, readOfficialOrEvidence, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

const schoolId = 'catalog-ireland-1', schoolName = 'University of Galway'
const directoryUrl = 'https://www.universityofgalway.ie/courses/undergraduate-courses/'
const evidencePath = resolve(process.cwd(), 'docs/catalog-evidence/galway/undergraduate-courses.official.html')
const compact = (value: string) => value.replace(/<[^>]+>/g, ' ').replace(/&amp;/gi, '&').replace(/&nbsp;/gi, ' ').replace(/&rsquo;|&#39;/gi, "'").replace(/\s+/g, ' ').trim()

export const parseGalwayDirectory = (html: string, checkedAt = currentHongKongDate()): CatalogReconciliation => {
  const rows = [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)].map((match) => {
    const cells = [...match[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((cell) => cell[1]); if (cells.length < 2) return null
    const anchor = cells[0].match(/<a[^>]*href="([^"]+)"[^>]*title="([^"]*)"[^>]*>([\s\S]*?)<\/a>/i); if (!anchor) return null
    return { url: new URL(anchor[1], directoryUrl).toString(), name: compact(anchor[2] || anchor[3]), code: compact(cells[1]) }
  }).filter((row): row is { url: string; name: string; code: string } => Boolean(row))
  if (rows.length !== 68 || new Set(rows.map((row) => row.url)).size !== 68 || new Set(rows.map((row) => row.code)).size !== 68) throw new Error(`${schoolName}: expected 68 unique official course rows, URLs and CAO codes.`)
  const records: UndergraduateProgramIdentity[] = rows.map((row) => ({ id: `program-galway-${catalogSlug(row.code)}`, schoolId, officialName: `${row.name} — ${row.code}`, degreeType: row.name, subjectAreas: catalogSubjectAreas(row.name), programUrl: row.url, sourceUrl: directoryUrl, sourceName: 'University of Galway official Undergraduate Courses directory', checkedAt, status: 'verified-identity', discoveryMethod: 'official-course-catalog', confidence: 0.995, note: 'Exact CAO-coded undergraduate identity retained from the complete official table.', canonicalProgramKey: row.url, catalogAcademicYear: 'Undergraduate catalogue / prospectus 2026', catalogSourceUrl: directoryUrl, campus: 'University of Galway; exact page controls placement or alternate-campus details', teachingLanguage: ['English'], attendanceMode: 'full-time', deliveryMode: 'on-campus', currentStatus: 'current' }))
  return { schoolId, schoolName, catalogUrl: directoryUrl, expectedDomains: ['universityofgalway.ie'], catalogAcademicYear: 'Undergraduate catalogue / prospectus 2026', platform: 'University of Galway official Terminalfour undergraduate table', sourceUrls: [directoryUrl, ...rows.map((row) => row.url)], checkedAt, discoveredCount: 68, records, exclusions: [], unresolved: [], methodology: 'Enumerated every structured row in the official Undergraduate Courses table and retained all 68 unique CAO-coded degree identities. Navigation and Fees & Funding links are not programme identities.', note: '68 official rows = 68 verified exact CAO-coded degrees + 0 exclusions + 0 unresolved; replaces the prior false Fees & Funding discovery.' }
}

const main = async () => { const html = await readOfficialOrEvidence(directoryUrl, evidencePath, process.argv.includes('--refresh'), { minLength: 90_000 }); const result = parseGalwayDirectory(html); await writeCatalogAudit(resolve(process.cwd(), 'docs/galway-undergraduate-catalog-audit.json'), result); if (!process.argv.includes('--audit-only')) await importCatalogReconciliation(result); process.stdout.write(`${schoolName}: 68 = 68 verified + 0 excluded + 0 unresolved.\n`) }
if (process.argv[1]?.endsWith('galway-undergraduate-catalog.ts')) await main()
