import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, readOfficialJsonOrEvidence, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

export type UvaProgramme = {
  id: string
  title: string
  url: string
  studyType?: string
  programmeType?: string[]
  studytitle?: string[]
  programmeDuration?: string
  programmeLanguage?: string[]
  modesOfStudy?: string[]
  startsIn?: string[]
  faculty?: string[]
  areaOfInterest?: string[]
  admissionCriteria?: string
  conditionsForAdmission?: string[]
  profileCmAdditionalRequirements?: string
  profileEmAdditionalRequirements?: string
  profileNgAdditionalRequirements?: string
  profileNtAdditionalRequirements?: string
  costs?: string
}

export type UvaDirectory = { title: string; items: UvaProgramme[] }

const schoolId = 'catalog-netherlands-0'
const schoolName = 'University of Amsterdam'
const directoryUrl = 'https://www.uva.nl/en/education/bachelor-s/bachelor-s-programmes/bachelor-s-programmes.html'
const apiUrl = 'https://www.uva.nl/_restapi/list-json?uuid=cfbf689a-a1ee-4679-ae9f-c47719b0cdb9&mount=68e8cf3b-f553-4c29-beb6-54aa36d13f73'
const evidencePath = resolve(process.cwd(), 'docs/catalog-evidence/uva/bachelors-list.official.json')

const degreeLabel = (row: UvaProgramme) => row.studytitle?.length ? row.studytitle.map(value => value.toUpperCase()).join('/') : 'Bachelor'
const attendance = (row: UvaProgramme): UndergraduateProgramIdentity['attendanceMode'] => row.modesOfStudy?.includes('deeltijd') && !row.modesOfStudy.includes('voltijd') ? 'part-time' : 'full-time'

export const parseUvaDirectory = (snapshot: UvaDirectory, checkedAt = currentHongKongDate()): CatalogReconciliation => {
  if (!Array.isArray(snapshot.items) || snapshot.items.length !== 64) throw new Error(`${schoolName}: expected 64 official bachelor-list items.`)
  const rows = snapshot.items.filter(row => row.programmeType?.includes('bachelors') && (!row.studyType || row.studyType === 'bachelor'))
  if (rows.length !== snapshot.items.length) throw new Error(`${schoolName}: official Bachelor list contains an item not marked as a bachelor programme.`)
  if (new Set(rows.map(row => row.id)).size !== rows.length || new Set(rows.map(row => row.url)).size !== rows.length) throw new Error(`${schoolName}: duplicate official programme identity or URL.`)

  const records: UndergraduateProgramIdentity[] = rows.map(row => {
    const url = new URL(row.url)
    url.search = ''
    url.hash = ''
    const programUrl = url.toString().replace(/\/$/, '')
    return {
      id: `program-uva-${catalogSlug(row.id)}`,
      schoolId,
      officialName: row.title,
      degreeType: degreeLabel(row),
      subjectAreas: catalogSubjectAreas(`${row.title} ${(row.areaOfInterest || []).join(' ')}`),
      programUrl,
      sourceUrl: apiUrl,
      sourceName: 'UvA official All Bachelor\'s programmes JSON list',
      checkedAt,
      status: 'verified-identity',
      discoveryMethod: 'official-course-catalog',
      confidence: 0.998,
      note: `Official programme UUID ${row.id}; exact programme route and structured catalogue attributes retained.`,
      canonicalProgramKey: programUrl,
      catalogAcademicYear: '2026-2027',
      catalogSourceUrl: directoryUrl,
      campus: 'Amsterdam; exact programme page controls campus details',
      teachingLanguage: (row.programmeLanguage || []).map(language => language === 'english' ? 'English' : language === 'dutch' ? 'Dutch' : language),
      attendanceMode: attendance(row),
      deliveryMode: 'on-campus',
      currentStatus: 'current',
    }
  })

  return {
    schoolId,
    schoolName,
    catalogUrl: directoryUrl,
    expectedDomains: ['uva.nl'],
    catalogAcademicYear: '2026-2027',
    platform: 'UvA official Hippo/Bloomreach list-json programme catalogue',
    sourceUrls: [directoryUrl, apiUrl, ...records.map(record => record.programUrl)],
    checkedAt,
    discoveredCount: rows.length,
    records,
    exclusions: [],
    unresolved: [],
    methodology: 'Read the official All Bachelor\'s programmes list-json endpoint used by the UvA page; required every returned item to declare bachelor study/programme type and reconciled unique programme UUIDs and exact canonical pages.',
    note: `${rows.length} official bachelor rows = ${rows.length} verified + 0 excluded + 0 unresolved.`,
  }
}

const main = async () => {
  const json = await readOfficialJsonOrEvidence(apiUrl, evidencePath, process.argv.includes('--refresh'), { minLength: 100_000, timeoutMs: 90_000 })
  const result = parseUvaDirectory(JSON.parse(json) as UvaDirectory)
  await writeCatalogAudit(resolve(process.cwd(), 'docs/uva-undergraduate-catalog-audit.json'), result)
  if (!process.argv.includes('--audit-only')) await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: ${result.records.length} exact bachelor programmes; 0 unresolved.\n`)
}

if (process.argv[1]?.endsWith('uva-undergraduate-catalog.ts')) await main()
