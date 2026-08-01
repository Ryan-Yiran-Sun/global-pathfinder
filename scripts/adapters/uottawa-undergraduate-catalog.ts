import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import {
  catalogSlug,
  catalogSubjectAreas,
  currentHongKongDate,
  importCatalogReconciliation,
  readOfficialOrEvidence,
  type CatalogExclusion,
  type CatalogReconciliation,
  writeCatalogAudit,
} from '../lib/catalog-reconciliation'

const schoolId = 'catalog-canada-4'
const schoolName = 'University of Ottawa'
const catalogUrl = 'https://catalogue.uottawa.ca/en/undergrad/'
const evidencePath = resolve(process.cwd(), 'docs/catalog-evidence/uottawa/undergraduate-programs.html')
const clean = (value: string) => value
  .replace(/<[^>]+>/g, ' ')
  .replace(/&amp;/g, '&')
  .replace(/&#0?39;/g, "'")
  .replace(/&ndash;/g, '–')
  .replace(/&mdash;/g, '—')
  .replace(/&[a-z]+;/gi, ' ')
  .replace(/\s+/g, ' ')
  .trim()

const exclusionReason = (name: string) => {
  if (/^(?:Advanced )?Minor\b|^Mineure\b/i.test(name)) return 'Official undergraduate catalogue component is a minor, not a standalone school-leaver degree or major identity.'
  if (/^Microprogram\b/i.test(name)) return 'Official undergraduate microprogram is a short embedded credential, not a standalone school-leaver degree identity.'
  if (/^Certificat\b|^Certificate\b/i.test(name) && !/Baccalauréat|BEd/i.test(name)) return 'Official certificate is not a standalone bachelor or first-degree programme identity.'
  if (/^Undergraduate Medical Education \(MD Program\)/i.test(name)) return 'Official MD route requires prior university study and is not a direct school-leaver undergraduate-entry identity.'
  if (/^Juris Doctor \(JD\)(?:\s|$|\/)|^Joint Licenciate.*Master of Business|^National Program \(JD\)/i.test(name)) return 'Official law route requires prior university legal or undergraduate study and is not a direct school-leaver programme identity.'
  return ''
}

const degreeType = (name: string) => {
  if (/Major|Majeure/i.test(name)) return 'Undergraduate major pathway'
  if (/BASc/i.test(name)) return 'Bachelor of Applied Science'
  if (/BSc|Bachelor of Science/i.test(name)) return 'Bachelor of Science'
  if (/BSocSc|Bachelor of Social Sciences/i.test(name)) return 'Bachelor of Social Sciences'
  if (/Bachelor of Commerce/i.test(name)) return 'Bachelor of Commerce'
  if (/Bachelor|Baccalauréat|\bBA\b|\bBFA\b|\bBMUS\b/i.test(name)) return 'Bachelor degree'
  if (/Licentiate|Licence|LLL/i.test(name)) return 'Licentiate in Law'
  if (/Doctor of Pharmacy/i.test(name)) return 'Doctor of Pharmacy (first professional degree)'
  return 'Undergraduate degree or major pathway'
}

const main = async () => {
  const html = await readOfficialOrEvidence(catalogUrl, evidencePath, process.argv.includes('--refresh'), { minLength: 60_000, timeoutMs: 90_000 })
  const parsed = [...html.matchAll(/<li><a href="(\/en\/undergrad\/[^"]+)">([\s\S]*?)<\/a><\/li>/g)]
    .map((match) => ({ url: new URL(match[1], catalogUrl).toString(), name: clean(match[2]) }))
  const rows = [...new Map(parsed.map((row) => [row.url, row])).values()]
  if (rows.length !== 398 || parsed.length !== 398) throw new Error(`${schoolName}: expected 398 unique official undergraduate catalogue rows; found ${parsed.length} raw / ${rows.length} unique.`)
  if (rows.some((row) => !row.name || !row.url.startsWith('https://catalogue.uottawa.ca/en/undergrad/'))) throw new Error(`${schoolName}: invalid exact official programme row.`)

  const checkedAt = currentHongKongDate()
  const records: UndergraduateProgramIdentity[] = []
  const exclusions: CatalogExclusion[] = []
  rows.forEach((row, index) => {
    const reason = exclusionReason(row.name)
    if (reason) {
      exclusions.push({ officialName: row.name, url: row.url, reason })
      return
    }
    records.push({
      id: `program-uottawa-${catalogSlug(row.name)}-${String(index + 1).padStart(3, '0')}`,
      schoolId,
      officialName: row.name,
      degreeType: degreeType(row.name),
      subjectAreas: catalogSubjectAreas(row.name),
      programUrl: row.url,
      sourceUrl: catalogUrl,
      sourceName: 'uOttawa official Undergraduate Programs catalogue',
      checkedAt,
      status: 'verified-identity',
      discoveryMethod: 'official-course-catalog',
      confidence: 0.995,
      note: 'Exact current identity retained from the complete official Undergraduate Programs directory. Formal majors are retained because they define named undergraduate pathways within a bachelor degree; minors, microprograms, standalone certificates, and prior-degree professional routes are explicitly excluded. Fees and admissions fields require separate exact official evidence.',
      canonicalProgramKey: row.url,
      catalogAcademicYear: `Live official catalogue checked ${checkedAt}`,
      catalogSourceUrl: catalogUrl,
      campus: 'University of Ottawa / see exact programme page',
      teachingLanguage: ['English', 'French'],
      attendanceMode: 'unknown',
      deliveryMode: /online/i.test(row.name) ? 'online' : 'unknown',
      currentStatus: /Coming (?:in|Soon)/i.test(row.name) ? 'future' : 'current',
    })
  })
  if (records.length + exclusions.length !== rows.length) throw new Error(`${schoolName}: denominator reconciliation failed.`)
  const result: CatalogReconciliation = {
    schoolId,
    schoolName,
    catalogUrl,
    expectedDomains: ['catalogue.uottawa.ca'],
    catalogAcademicYear: `Live official catalogue checked ${checkedAt}`,
    platform: 'CourseLeaf complete Undergraduate Programs index',
    sourceUrls: [catalogUrl, ...rows.map((row) => row.url)],
    checkedAt,
    discoveredCount: rows.length,
    records,
    exclusions,
    unresolved: [],
    methodology: 'Parsed every row in uOttawa\'s institution-wide official Undergraduate Programs A–Z. Retained named bachelor, combined bachelor/master, first-degree professional and formal major pathways. Explicitly classified minors, microprograms, non-bachelor certificates and prior-university-entry MD/JD routes rather than silently omitting them.',
    note: `398 official catalogue rows = ${records.length} verified undergraduate degree/major identities + ${exclusions.length} explicit exclusions + 0 unresolved.`,
  }
  await writeCatalogAudit(resolve(process.cwd(), 'docs/uottawa-undergraduate-catalog-audit.json'), result)
  if (!process.argv.includes('--audit-only')) await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: 398 = ${records.length} verified + ${exclusions.length} excluded + 0 unresolved.\n`)
}

await main()
