import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, readOfficialOrEvidence, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'
import { parseGlasgowDegreeAZ } from '../lib/glasgow-catalog-reconciliation'

const schoolId='catalog-united-kingdom-9'
const schoolName='University of Glasgow'
const catalogUrl='https://www.gla.ac.uk/undergraduate/degrees/'
const root=process.cwd()

const main=async()=>{
  const html=await readOfficialOrEvidence(catalogUrl,resolve(root,'docs/catalog-evidence/glasgow/2027-degree-programmes-a-z.html'),process.argv.includes('--refresh'))
  const rows=parseGlasgowDegreeAZ(html,catalogUrl)
  const checkedAt=currentHongKongDate()
  const records:UndergraduateProgramIdentity[]=rows.map((row,index)=>({id:`program-${schoolId}-${catalogSlug(row.officialName)}-${String(index+1).padStart(3,'0')}`,schoolId,officialName:row.officialName,degreeType:row.degreeType,subjectAreas:catalogSubjectAreas(row.officialName),programUrl:row.programUrl,sourceUrl:catalogUrl,sourceName:'University of Glasgow official 2027 Degree programmes A-Z',checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.99,note:'Exact 2027 undergraduate course-page identity retained from every unique official A-Z row. Multiple available awards remain attached to their official course identity rather than being inflated into separate courses. Fees and application fields require exact page evidence.',canonicalProgramKey:row.programUrl,catalogAcademicYear:'2027 entry',catalogSourceUrl:catalogUrl,campus:'Confirm on exact course page',teachingLanguage:[],attendanceMode:'unknown',deliveryMode:'unknown',currentStatus:'future'}))
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['gla.ac.uk'],catalogAcademicYear:'2027 entry',platform:'University of Glasgow official single-page Degree programmes A-Z',sourceUrls:[catalogUrl],checkedAt,discoveredCount:records.length,records,exclusions:[],unresolved:[],methodology:'Parsed every unique /undergraduate/degrees/{course}/ link from the official 2027 Degree programmes A-Z page, required an explicit official award label on every row and deduplicated repeated navigation/card links only by canonical exact course URL.',note:'139 unique official 2027 course pages = 139 verified exact undergraduate identities + 0 exclusions + 0 unresolved.'}
  await writeCatalogAudit(resolve(root,'docs/glasgow-undergraduate-catalog-audit.json'),result)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: ${records.length} = ${records.length} verified + 0 excluded + 0 unresolved.\n`)
}

await main()
