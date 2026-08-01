import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { catalogSlug, currentHongKongDate, importCatalogReconciliation, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

const schoolId = 'smu-sg'
const schoolName = 'Singapore Management University'
const catalogUrl = 'https://admissions.smu.edu.sg/programmes'

export const smuOfficialUndergraduatePrograms = [
  ['Bachelor of Accountancy', 'Bachelor of Accountancy', 'https://admissions.smu.edu.sg/programmes/school-accountancy/bachelor-accountancy-curriculum'],
  ['Bachelor of Business Management', 'Bachelor of Business Management', 'https://admissions.smu.edu.sg/programmes/lee-kong-chian-school-business/bachelor-business-management-curriculum'],
  ['Bachelor of Science (Computing & Law)', 'Bachelor of Science', 'https://admissions.smu.edu.sg/programmes/school-computing-and-information-systems/bsc-computing-law-curriculum'],
  ['Bachelor of Science (Computer Science)', 'Bachelor of Science', 'https://admissions.smu.edu.sg/programmes/school-computing-and-information-systems/bsc-it-solution-development-major-curriculum'],
  ['Bachelor of Science (Economics)', 'Bachelor of Science', 'https://admissions.smu.edu.sg/programmes/school-economics/bachelor-science-economics-curriculum'],
  ['Bachelor of Science (Information Systems)', 'Bachelor of Science', 'https://admissions.smu.edu.sg/programmes/school-computing-and-information-systems/bsc-information-systems-curriculum'],
  ['Bachelor of Integrative Studies (Individualised Major)', 'Bachelor of Integrative Studies', 'https://cis.smu.edu.sg/programmes/undergraduate/your-cis-journey/bachelor-integrative-studies-individualised-major-bis-im'],
  ['Bachelor of Laws', 'Bachelor of Laws', 'https://admissions.smu.edu.sg/programmes/yong-pung-how-school-law/bachelor-laws-curriculum'],
  ['Bachelor of Social Science — Politics, Law and Economics', 'Bachelor of Social Science', 'https://admissions.smu.edu.sg/programmes/school-social-sciences/bachelor-social-science-politics-law-and-economics-ple-curriculum'],
  ['Bachelor of Social Science — Psychology, Political Science and Sociology', 'Bachelor of Social Science', 'https://admissions.smu.edu.sg/programmes/school-social-sciences/psychology-political-science-sociology-pps-curriculum'],
  ['Bachelor of Science (Software Engineering)', 'Bachelor of Science', 'https://admissions.smu.edu.sg/programmes/school-computing-and-information-systems/bsc-software-engineering-wsdeg'],
] as const

export const buildSmuCatalog = (checkedAt = currentHongKongDate()): CatalogReconciliation => {
  const records: UndergraduateProgramIdentity[] = smuOfficialUndergraduatePrograms.map(([officialName, degreeType, programUrl], index) => ({
    id: `program-smu-${catalogSlug(officialName)}-${String(index + 1).padStart(2, '0')}`,
    schoolId,
    officialName,
    degreeType,
    subjectAreas: catalogSlug(officialName).split('-').filter((term) => term.length > 2),
    programUrl,
    sourceUrl: catalogUrl,
    sourceName: 'Singapore Management University official undergraduate programme directory and exact curriculum pages',
    checkedAt,
    status: 'verified-identity',
    discoveryMethod: 'official-course-catalog',
    confidence: 0.99,
    note: 'Exact directly advertised undergraduate degree identity. Second majors, tracks, double-degree combinations and the non-award Deferred Declaration of Degree exploration route are not inflated into separate bachelor identities. Fees and application requirements remain separate evidence chains.',
    canonicalProgramKey: programUrl,
    catalogAcademicYear: `Current admissions catalogue checked ${checkedAt}`,
    catalogSourceUrl: catalogUrl,
    campus: 'Singapore city campus',
    teachingLanguage: ['English'],
    attendanceMode: 'full-time',
    deliveryMode: 'on-campus',
    currentStatus: 'current',
  }))
  return {
    schoolId,
    schoolName,
    catalogUrl,
    expectedDomains: ['smu.edu.sg'],
    catalogAcademicYear: `Current admissions catalogue checked ${checkedAt}`,
    platform: 'SMU official Office of Admissions undergraduate programme directory',
    sourceUrls: [catalogUrl, ...records.map((record) => record.programUrl)],
    checkedAt,
    discoveredCount: 11,
    records,
    exclusions: [],
    unresolved: [],
    methodology: 'Reconciled every primary programme button on the official undergraduate admissions directory against its school page and exact curriculum link. The directory exposes eleven directly advertised undergraduate choices. Second majors, tracks and double-degree combinations are customisations of those degrees, while Deferred Declaration of Degree is a first-year exploration route rather than a separate bachelor award.',
    note: '11 official directly advertised undergraduate programmes = 11 verified exact identities + 0 exclusions + 0 unresolved.',
  }
}

const main = async () => {
  const result = buildSmuCatalog()
  await writeCatalogAudit(resolve(process.cwd(), 'docs/smu-undergraduate-catalog-audit.json'), result)
  if (!process.argv.includes('--audit-only')) await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: 11 = 11 verified + 0 excluded + 0 unresolved.\n`)
}

if (process.argv[1]?.endsWith('smu-undergraduate-catalog.ts')) await main()
