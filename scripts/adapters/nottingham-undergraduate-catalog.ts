import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import {
  catalogSlug,
  catalogSubjectAreas,
  currentHongKongDate,
  importCatalogReconciliation,
  readOfficialJsonOrEvidence,
  type CatalogReconciliation,
  writeCatalogAudit,
} from '../lib/catalog-reconciliation'

type OfficialCourse = {
  shortUrl?: string
  hideinsitemap?: boolean
  courseId?: string
  title?: string
  startDate?: string
  duration?: string
  qualification?: string
  ucasCode?: string
  subject?: string
  location?: string
}
type OfficialResponse = { Facilities?: OfficialCourse[] }

const schoolId = 'catalog-united-kingdom-8'
const schoolName = 'University of Nottingham'
const apiUrl = 'https://www.nottingham.ac.uk/bin/uon/coursepages.json'
const directoryUrl = 'https://www.nottingham.ac.uk/studywithus/ugstudy/See_all_courses.html'
const evidencePath = resolve(process.cwd(), 'docs/catalog-evidence/nottingham/2027-coursepages.official.json')

const absoluteCourseUrl = (value: string) => new URL(value, 'https://www.nottingham.ac.uk').toString().replace(/\/$/, '')

export const parseNottinghamCatalog = (json: string, checkedAt = currentHongKongDate()): CatalogReconciliation => {
  const payload = JSON.parse(json) as OfficialResponse
  if (!Array.isArray(payload.Facilities)) throw new Error(`${schoolName}: official course API did not return Facilities.`)
  const discovered = payload.Facilities.filter((course) => course.hideinsitemap !== true && /(?:^|\s)2027(?:\s|$)/.test(course.startDate || ''))
  if (discovered.length !== 201) throw new Error(`${schoolName}: expected 201 visible 2027 undergraduate course rows, received ${discovered.length}.`)
  const invalid = discovered.filter((course) => !course.courseId || !course.title || !course.shortUrl || !course.qualification || !course.startDate)
  if (invalid.length) throw new Error(`${schoolName}: ${invalid.length} official 2027 rows lack a required identity field.`)
  const urls = discovered.map((course) => absoluteCourseUrl(course.shortUrl!))
  const courseIds = discovered.map((course) => course.courseId!)
  if (new Set(urls).size !== discovered.length || new Set(courseIds).size !== discovered.length) throw new Error(`${schoolName}: duplicate current URL or course ID in official 2027 API.`)

  const records: UndergraduateProgramIdentity[] = discovered.map((course) => {
    const programUrl = absoluteCourseUrl(course.shortUrl!)
    const code = course.ucasCode?.trim()
    return {
      id: `program-nottingham-${catalogSlug(course.courseId!)}`,
      schoolId,
      officialName: `${course.title!.trim()}${code ? ` — ${code}` : ''}`,
      degreeType: course.qualification!.trim(),
      subjectAreas: catalogSubjectAreas(`${course.subject || ''} ${course.title}`),
      programUrl,
      sourceUrl: apiUrl,
      sourceName: 'University of Nottingham official undergraduate course API',
      checkedAt,
      status: 'verified-identity',
      discoveryMethod: 'official-course-catalog',
      confidence: 0.99,
      note: `Exact 2027 course identity retained from the official course API${code ? ` with UCAS code ${code}` : ''}. Fees and application requirements remain separate field-level evidence and are never inferred from the API card's home-fee summary.`,
      canonicalProgramKey: programUrl,
      catalogAcademicYear: '2027 entry',
      catalogSourceUrl: directoryUrl,
      campus: course.location?.trim() || 'Confirm on exact programme page',
      teachingLanguage: ['English'],
      attendanceMode: /part-time/i.test(course.duration || '') ? 'part-time' : 'full-time',
      deliveryMode: 'on-campus',
      currentStatus: 'current',
    }
  })

  return {
    schoolId,
    schoolName,
    catalogUrl: directoryUrl,
    expectedDomains: ['nottingham.ac.uk'],
    catalogAcademicYear: '2027 entry',
    platform: 'University of Nottingham official AEM course directory JSON service',
    sourceUrls: [directoryUrl, apiUrl, ...records.map((record) => record.programUrl)],
    checkedAt,
    discoveredCount: discovered.length,
    records,
    exclusions: [],
    unresolved: [],
    methodology: 'Read the same official JSON service used by the public Browse all courses page. Included every non-hidden row whose official start date is in 2027, asserted unique official course IDs and exact URLs, and retained each award/UCAS variant as its own identity.',
    note: '201 visible official 2027 course rows = 201 verified exact undergraduate identities + 0 exclusions + 0 unresolved.',
  }
}

const main = async () => {
  const json = await readOfficialJsonOrEvidence(apiUrl, evidencePath, process.argv.includes('--refresh'), { minLength: 100_000 })
  const result = parseNottinghamCatalog(json)
  await writeCatalogAudit(resolve(process.cwd(), 'docs/nottingham-undergraduate-catalog-audit.json'), result)
  if (!process.argv.includes('--audit-only')) await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: 201 = 201 verified + 0 excluded + 0 unresolved.\n`)
}

if (process.argv[1]?.endsWith('nottingham-undergraduate-catalog.ts')) await main()
