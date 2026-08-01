import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, readOfficialOrEvidence, type CatalogExclusion, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'
import { parseStrathclydeUndergraduateCards } from '../lib/strathclyde-catalog-reconciliation'

const schoolId='catalog-united-kingdom-26'
const schoolName='University of Strathclyde'
const catalogUrl='https://www.strath.ac.uk/courses/undergraduate/'
const root=process.cwd()
const degreeType=(name:string)=>{
  const normalized=name.replace(/\(Hons\)/gi,'Hons')
  return normalized.match(/\(([^()]*(?:BA|BSc|BEng|MEng|MSci|BBA|LLB|MPharm|MChem|MPhys)[^()]*)\)\s*$/i)?.[1]||'Undergraduate degree'
}

const main=async()=>{
  const html=await readOfficialOrEvidence(catalogUrl,resolve(root,'docs/catalog-evidence/strathclyde/undergraduate-courses.html'),process.argv.includes('--refresh'),{minLength:500_000})
  const rows=parseStrathclydeUndergraduateCards(html,catalogUrl)
  const checkedAt=currentHongKongDate()
  const records:UndergraduateProgramIdentity[]=[]
  const exclusions:CatalogExclusion[]=[]
  for(const [index,row] of rows.entries()){
    if(!row.isUndergraduate){exclusions.push({officialName:row.officialName,url:row.programUrl,reason:'Summer project card routed under /courses/undergraduate/ but not labelled Undergraduate and not a degree identity'});continue}
    records.push({id:`program-${schoolId}-${catalogSlug(row.officialName)}-${String(index+1).padStart(3,'0')}`,schoolId,officialName:row.officialName,degreeType:degreeType(row.officialName),subjectAreas:catalogSubjectAreas(row.officialName),programUrl:row.programUrl,sourceUrl:catalogUrl,sourceName:'University of Strathclyde official Undergraduate Courses directory',checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.99,note:`Exact official course card retained from the complete page; ${row.ucasCode?`UCAS ${row.ucasCode}`:'the official directory card does not publish a UCAS code'}. Partnership, international, Bahrain, apprenticeship and distance-learning routes remain distinct only where the university publishes a distinct course URL. Fees and admissions fields require separate evidence.`,canonicalProgramKey:row.programUrl,catalogAcademicYear:`Live official directory checked ${checkedAt}`,catalogSourceUrl:catalogUrl,campus:/\(Bahrain\)/i.test(row.officialName)?'Bahrain':/distance learning/i.test(row.officialName)?'Distance learning':'Confirm on exact course page',teachingLanguage:['English'],attendanceMode:'unknown',deliveryMode:/distance learning/i.test(row.officialName)?'online':'unknown',currentStatus:'current'})
  }
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['strath.ac.uk'],catalogAcademicYear:`Live official directory checked ${checkedAt}`,platform:'University of Strathclyde server-rendered course-search cards',sourceUrls:[catalogUrl],checkedAt,discoveredCount:rows.length,records,exclusions,unresolved:[],methodology:'Parsed every unique /courses/undergraduate/ search-result card from the official page, retained only cards explicitly labelled Undergraduate, preserved UCAS code when published and explicitly excluded the two summer-project cards that share the route prefix but are not degree programmes.',note:`260 undergraduate-path cards = ${records.length} exact degree identities + ${exclusions.length} explicit exclusions + 0 unresolved.`}
  await writeCatalogAudit(resolve(root,'docs/strathclyde-undergraduate-catalog-audit.json'),result)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: ${rows.length} = ${records.length} verified + ${exclusions.length} excluded + 0 unresolved.\n`)
}

await main()
