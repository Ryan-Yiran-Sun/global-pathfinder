import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, readOfficialOrEvidence, type CatalogExclusion, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'
import { parseSfuUndergraduatePrograms } from '../lib/sfu-catalog-reconciliation'

const schoolId='sfu'
const schoolName='Simon Fraser University'
const catalogUrl='https://www.sfu.ca/students/admission/programs/a-z.html'
const evidencePath=resolve(process.cwd(),'docs/catalog-platform-evidence/pages/b73ba28932140f5b662940792a956e81c8c0fab8.html')

const main=async()=>{
  const rows=parseSfuUndergraduatePrograms(await readOfficialOrEvidence(catalogUrl,evidencePath,process.argv.includes('--refresh')),catalogUrl)
  const checkedAt=currentHongKongDate()
  const exclusions:CatalogExclusion[]=rows.filter(row=>/\bCertificate$/i.test(row.officialName)).map(row=>({officialName:row.officialName,url:row.programUrl,reason:'The official A-Z title explicitly identifies this offering as a Certificate rather than a bachelor-entry program'}))
  const excludedUrls=new Set(exclusions.map(item=>item.url))
  const records:UndergraduateProgramIdentity[]=rows.filter(row=>!excludedUrls.has(row.programUrl)).map((row,index)=>({
    id:`program-${schoolId}-${catalogSlug(row.officialName)}-${String(index+1).padStart(3,'0')}`,
    schoolId,
    officialName:row.officialName,
    degreeType:'Official undergraduate admission program; exact award title requires program-page evidence',
    subjectAreas:catalogSubjectAreas(row.officialName),
    programUrl:row.programUrl,
    sourceUrl:catalogUrl,
    sourceName:'Simon Fraser University Undergraduate Admission A-Z Programs',
    checkedAt,
    status:'verified-identity',
    discoveryMethod:'official-course-catalog',
    confidence:.98,
    note:'Exact program identity retained from the complete, single-page official Undergraduate Admission A-Z. Combined, dual, accelerated and professional routes remain distinct when SFU publishes distinct names and URLs. Exact award, campus, fees and applicant-route requirements require their own official program-page evidence.',
    canonicalProgramKey:row.programUrl,
    catalogAcademicYear:'Live official undergraduate admission directory; no academic year printed',
    catalogSourceUrl:catalogUrl,
    campus:'Burnaby / Surrey / Vancouver; confirm on exact program page',
    teachingLanguage:['English'],
    attendanceMode:'unknown',
    deliveryMode:'unknown',
    currentStatus:'current',
  }))
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['sfu.ca'],catalogAcademicYear:'Live official undergraduate admission directory; no academic year printed',platform:'Simon Fraser University Adobe AEM single-page undergraduate A-Z',sourceUrls:[catalogUrl],checkedAt,discoveredCount:rows.length,records,exclusions,unresolved:[],methodology:'Parsed only exact /students/admission/programs/a-z/{letter}/{program}.html links inside the official page main content, asserted all 207 published rows and 207 unique exact URLs, retained distinct official routes, and explicitly excluded only titles that SFU labels as Certificates. No award, fee, admissions or campus field was inferred.',note:`${rows.length} official A-Z rows = ${records.length} verified exact undergraduate program identities + ${exclusions.length} explicit certificate exclusions + 0 unresolved.`}
  await writeCatalogAudit(resolve(process.cwd(),'docs/sfu-undergraduate-catalog-audit.json'),result)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: ${rows.length} = ${records.length} verified + ${exclusions.length} excluded + 0 unresolved.\n`)
}

await main()
