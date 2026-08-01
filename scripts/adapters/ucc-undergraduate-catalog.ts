import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, readOfficialOrEvidence, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

type Course = { title: string; code: string; qualification: string[]; duration: string; link: string; college: string[]; teachingmode: string[]; requirements: string; nfqlevel: string[] }
const schoolId = 'catalog-ireland-2'
const schoolName = 'University College Cork'
const directoryUrl = 'https://www.ucc.ie/en/study/undergrad/courses/'
const evidencePath = resolve(process.cwd(), 'docs/catalog-evidence/ucc/undergraduate-courses.official.html')
const excludedTitles = new Set(['Dental Hygiene', 'Dental Nursing', '8-Week Intensive Greek and Latin Summer School'])

export const parseUccDirectory = (html: string, checkedAt = currentHongKongDate()): CatalogReconciliation => {
  const raw = html.match(/var module48CourseData1823297 = (\[[\s\S]*?\]);<\/script>/)?.[1]
  if (!raw) throw new Error(`${schoolName}: embedded official course array not found.`)
  const rows = JSON.parse(raw) as Course[]
  if (rows.length !== 122 || new Set(rows.map((row) => row.link)).size !== 122) throw new Error(`${schoolName}: expected 122 unique official undergraduate listing rows.`)
  const excluded = rows.filter((row) => excludedTitles.has(row.title))
  const accepted = rows.filter((row) => !excludedTitles.has(row.title))
  if (accepted.length !== 119 || excluded.length !== 3) throw new Error(`${schoolName}: expected 119 degree/pathway identities and 3 non-degree exclusions.`)
  const records: UndergraduateProgramIdentity[] = accepted.map((row) => {
    const programUrl = new URL(row.link, 'https://www.ucc.ie').toString().replace(/\/$/, '')
    return {
      id: `program-ucc-${catalogSlug(programUrl)}`,
      schoolId,
      officialName: `${row.title}${row.code ? ` — ${row.code}` : ''}`,
      degreeType: row.qualification.join(' / ') || 'Undergraduate subject pathway',
      subjectAreas: catalogSubjectAreas(row.title),
      programUrl,
      sourceUrl: directoryUrl,
      sourceName: 'University College Cork official undergraduate course listing',
      checkedAt,
      status: 'verified-identity',
      discoveryMethod: 'official-course-catalog',
      confidence: 0.99,
      note: row.code.toLowerCase().includes('multiple programmes') || /Refer to CK/i.test(row.requirements) ? 'Official subject/pathway page within a named UCC undergraduate degree family; retained separately because the official undergraduate listing exposes an exact page and identity. The parent CAO programme controls admission and must be consulted.' : `Exact official undergraduate identity${row.code ? ` with published code ${row.code}` : ''}.`,
      canonicalProgramKey: programUrl,
      catalogAcademicYear: `Live official listing checked ${checkedAt}; CAO points shown for 2025 where published`,
      catalogSourceUrl: directoryUrl,
      campus: 'University College Cork; confirm clinical/placement sites on exact page',
      teachingLanguage: ['English'],
      attendanceMode: row.teachingmode.some((mode) => /part-time/i.test(mode)) ? 'part-time' : 'full-time',
      deliveryMode: 'on-campus',
      currentStatus: 'current',
    }
  })
  return { schoolId, schoolName, catalogUrl: directoryUrl, expectedDomains: ['ucc.ie'], catalogAcademicYear: `Live listing checked ${checkedAt}`, platform: 'UCC official embedded undergraduate course data array', sourceUrls: [directoryUrl, ...records.map((record) => record.programUrl), ...excluded.map((row) => new URL(row.link, 'https://www.ucc.ie').toString())], checkedAt, discoveredCount: 122, records, exclusions: excluded.map((row) => ({ officialName: row.title, url: new URL(row.link, 'https://www.ucc.ie').toString(), reason: row.title.includes('Summer School') ? 'Short non-degree summer school with N/A qualification and an obsolete 2020 duration, not a current undergraduate degree.' : `${row.qualification.join('/')} diploma listing, not a bachelor or integrated undergraduate degree.` })), unresolved: [], methodology: 'Parsed all 122 rows in the official page embedded course array. Retained bachelor, honours, medicine, dentistry, pharmacy, engineering and exact degree-subject pathways; explicitly excluded only two diploma awards and one short summer school.', note: '122 official listing rows = 119 verified exact degree/pathway identities + 3 explicit non-degree exclusions + 0 unresolved.' }
}

const main = async () => {
  const html = await readOfficialOrEvidence(directoryUrl, evidencePath, process.argv.includes('--refresh'), { minLength: 140_000 })
  const result = parseUccDirectory(html)
  await writeCatalogAudit(resolve(process.cwd(), 'docs/ucc-undergraduate-catalog-audit.json'), result)
  if (!process.argv.includes('--audit-only')) await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: 122 = 119 verified + 3 excluded + 0 unresolved.\n`)
}

if (process.argv[1]?.endsWith('ucc-undergraduate-catalog.ts')) await main()
