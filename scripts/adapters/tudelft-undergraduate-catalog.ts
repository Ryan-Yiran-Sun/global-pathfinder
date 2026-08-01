import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import {
  catalogSlug,
  catalogSubjectAreas,
  currentHongKongDate,
  importCatalogReconciliation,
  type CatalogReconciliation,
  writeCatalogAudit,
} from '../lib/catalog-reconciliation'

const schoolId = 'tudelft'
const schoolName = 'Delft University of Technology'
const catalogUrl = 'https://www.tudelft.nl/en/education/programmes/bachelors'

const decode = (value: string) => value
  .replace(/&amp;/g, '&')
  .replace(/&#39;|&apos;/g, "'")
  .replace(/&nbsp;/g, ' ')
  .replace(/<[^>]+>/g, ' ')
  .replace(/\s+/g, ' ')
  .trim()

export type TuDelftBachelorProgramme = {
  officialName: string
  programUrl: string
  teachingLanguage: 'English' | 'Dutch'
}

export const parseTuDelftBachelorProgrammes = (html: string): TuDelftBachelorProgramme[] => {
  if (!/Below you will find an overview of all bachelor(?:'|’)?s programmes that we offer/i.test(html)) {
    throw new Error('TU Delft: complete-directory statement missing.')
  }
  const rows: TuDelftBachelorProgramme[] = []
  const pattern = /<a href="([^"]*\/bachelors\/[^"]+)" class="card[\s\S]*?<h3[^>]*>([\s\S]*?)<\/h3>/gi
  for (const match of html.matchAll(pattern)) {
    const displayedName = decode(match[2])
    const teachingLanguage = /\s+-\s*English\s*$/i.test(displayedName) ? 'English' : 'Dutch'
    rows.push({
      officialName: displayedName.replace(/\s+-\s*English\s*$/i, '').trim(),
      programUrl: new URL(match[1], 'https://www.tudelft.nl').toString(),
      teachingLanguage,
    })
  }
  return [...new Map(rows.map((row) => [row.programUrl, row])).values()]
}

const main = async () => {
  const evidencePath = resolve(process.cwd(), 'docs/catalog-evidence/next-batch/tudelft-bachelors.html')
  const rows = parseTuDelftBachelorProgrammes(await readFile(evidencePath, 'utf8'))
  const englishCount = rows.filter((row) => row.teachingLanguage === 'English').length
  if (rows.length !== 17 || new Set(rows.map((row) => row.programUrl)).size !== 17 || englishCount !== 4) {
    throw new Error(`${schoolName}: expected 17 unique programmes including 4 English-taught programmes; found ${rows.length} and ${englishCount}.`)
  }

  const checkedAt = currentHongKongDate()
  const records: UndergraduateProgramIdentity[] = rows.map((row, index) => ({
    id: `program-${schoolId}-${catalogSlug(row.officialName)}-${String(index + 1).padStart(3, '0')}`,
    schoolId,
    officialName: row.officialName,
    degreeType: 'Bachelor of Science programme',
    subjectAreas: catalogSubjectAreas(row.officialName),
    programUrl: row.programUrl,
    sourceUrl: catalogUrl,
    sourceName: 'TU Delft official complete Bachelor programme directory',
    checkedAt,
    status: 'verified-identity',
    discoveryMethod: 'official-course-catalog',
    confidence: 0.99,
    note: `Exact current Bachelor identity retained from TU Delft's institution-wide directory. The directory marks this programme as ${row.teachingLanguage === 'English' ? 'fully English-taught' : 'not one of the four fully English-taught Bachelor programmes'}; fee and admission evidence are maintained separately.`,
    canonicalProgramKey: row.programUrl,
    catalogAcademicYear: `Live official catalogue checked ${checkedAt}`,
    catalogSourceUrl: catalogUrl,
    campus: 'Delft',
    teachingLanguage: [row.teachingLanguage],
    attendanceMode: 'full-time',
    deliveryMode: 'on-campus',
    currentStatus: 'current',
  }))

  const result: CatalogReconciliation = {
    schoolId,
    schoolName,
    catalogUrl,
    expectedDomains: ['tudelft.nl'],
    catalogAcademicYear: `Live official catalogue checked ${checkedAt}`,
    platform: 'TU Delft TYPO3 complete Bachelor directory',
    sourceUrls: [catalogUrl, ...records.map((record) => record.programUrl)],
    checkedAt,
    discoveredCount: 17,
    records,
    exclusions: [],
    unresolved: [],
    methodology: 'Parsed every programme card beneath TU Delft’s explicit complete-directory statement, retained all 17 unique Bachelor routes, and independently asserted the directory statement, denominator and four fully English-taught labels.',
    note: '17 official Bachelor programme cards = 17 verified exact identities + 0 exclusions + 0 unresolved.',
  }
  await writeCatalogAudit(resolve(process.cwd(), 'docs/tudelft-undergraduate-catalog-audit.json'), result)
  if (!process.argv.includes('--audit-only')) await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: 17 = 17 verified + 0 excluded + 0 unresolved.\n`)
}

if (process.argv[1]?.endsWith('tudelft-undergraduate-catalog.ts')) await main()
