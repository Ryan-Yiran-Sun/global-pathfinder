import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, readOfficialOrEvidence, type CatalogExclusion, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'
import { parseCambridge2027Courses } from '../lib/cambridge-catalog-reconciliation'

const schoolId='catalog-united-kingdom-0'
const schoolName='University of Cambridge'
const catalogUrl='https://www.undergraduate.study.cam.ac.uk/courses'
const root=process.cwd()

const main=async()=>{
  const html=await readOfficialOrEvidence(catalogUrl,resolve(root,'docs/catalog-evidence/cambridge/courses-2027-entry.html'),process.argv.includes('--refresh'))
  const rows=parseCambridge2027Courses(html,catalogUrl)
  const checkedAt=currentHongKongDate()
  const records:UndergraduateProgramIdentity[]=rows.map((row,index)=>({id:`program-${schoolId}-${catalogSlug(row.officialName)}-${String(index+1).padStart(3,'0')}`,schoolId,officialName:row.officialName,degreeType:row.degreeType,subjectAreas:catalogSubjectAreas(row.officialName),programUrl:row.programUrl,sourceUrl:catalogUrl,sourceName:'University of Cambridge official Courses for 2027 entry directory',checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.99,note:'Exact 2027 undergraduate degree-course identity retained from the official course directory. Integrated award labels remain attached to their official course identity; exact fees and admissions fields require separate official evidence.',canonicalProgramKey:row.programUrl,catalogAcademicYear:'2027 entry',catalogSourceUrl:catalogUrl,campus:'Cambridge colleges and departments; confirm on exact course page',teachingLanguage:['English'],attendanceMode:'full-time',deliveryMode:'on-campus',currentStatus:'future'}))
  const exclusions:CatalogExclusion[]=[{officialName:'Foundation Year, Pre-degree course',url:'https://www.undergraduate.study.cam.ac.uk/courses/foundation-year',reason:'Official course-list row is explicitly labelled pre-degree, not a bachelor degree-course identity'}]
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['undergraduate.study.cam.ac.uk'],catalogAcademicYear:'2027 entry',platform:'University of Cambridge official 2027 undergraduate course directory',sourceUrls:[catalogUrl],checkedAt,discoveredCount:records.length+exclusions.length,records,exclusions,unresolved:[],methodology:'Scoped the official Subject A to Z course-list block on the Courses for 2027 entry page, accepted every unique course row whose official title carries a degree award, and explicitly excluded the one course-list row labelled pre-degree Foundation Year. Navigation and guidance outside the course-list block never enter the denominator.',note:`33 official course-list rows = ${records.length} exact degree courses + ${exclusions.length} explicit exclusion + 0 unresolved.`}
  await writeCatalogAudit(resolve(root,'docs/cambridge-undergraduate-catalog-audit.json'),result)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: ${records.length+exclusions.length} = ${records.length} verified + ${exclusions.length} excluded + 0 unresolved.\n`)
}

await main()
