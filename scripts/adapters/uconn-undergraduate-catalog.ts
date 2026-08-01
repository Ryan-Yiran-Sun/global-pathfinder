import { resolve } from 'node:path'
import { allSchools } from '../../src/data/schools'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, readOfficialOrEvidence, type CatalogExclusion, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'
import { parseCourseLeafMajorMinorDirectory } from '../lib/courseleaf-major-minor-directory'

const schoolId='catalog-united-states-49'
const schoolName='University of Connecticut'
const catalogUrl='https://catalog.uconn.edu/undergraduate/programs/'
const checkedAt=currentHongKongDate()

const main=async()=>{
  const html=await readOfficialOrEvidence(catalogUrl,resolve(process.cwd(),'docs/catalog-evidence/uconn/undergraduate-programs.html'),process.argv.includes('--refresh'),{minLength:100_000,timeoutMs:90_000})
  const rows=parseCourseLeafMajorMinorDirectory(html,catalogUrl)
  const school=allSchools.find(record=>record.id===schoolId)
  if(!school||school.name!==schoolName)throw new Error(`UConn school identity mismatch (${school?.name||'missing'}).`)
  const records:UndergraduateProgramIdentity[]=[]
  const exclusions:CatalogExclusion[]=[]
  rows.forEach((row,index)=>{
    if(row.kind==='minor'){exclusions.push({officialName:row.name,url:row.url,reason:'Official Minors-directory row; not a standalone bachelor identity.'});return}
    if(!row.credential){exclusions.push({officialName:row.name,url:row.url,reason:'Official Majors-directory row without a standalone bachelor credential; pathway, integrated education route or other non-bachelor identity.'});return}
    if(row.credential==='AAS'){exclusions.push({officialName:row.name,url:row.url,reason:'Associate of Applied Science major; not a bachelor identity.'});return}
    if(row.credential==='IB/M'){exclusions.push({officialName:row.name,url:row.url,reason:'Integrated bachelor/master education pathway; excluded from the standalone bachelor application identity set.'});return}
    if(/^Pharm/i.test(row.credential)){exclusions.push({officialName:row.name,url:row.url,reason:'Professional Doctor of Pharmacy entry; not a bachelor identity.'});return}
    records.push({id:`program-${schoolId}-${catalogSlug(row.name)}-${String(index+1).padStart(3,'0')}`,schoolId,officialName:row.name,degreeType:`Bachelor degree (${row.credential})`,subjectAreas:catalogSubjectAreas(row.name),programUrl:row.url,sourceUrl:catalogUrl,sourceName:'University of Connecticut official Undergraduate Programs directory',checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.99,note:'Exact bachelor identity retained from the complete official Majors section. The official Minors section and every non-bachelor major row are included as explicit exclusions; duplicate printed links are canonicalized within their section. Fees and application fields remain separate evidence work.',canonicalProgramKey:row.url,catalogAcademicYear:'Current official catalog checked 2026-07-30',catalogSourceUrl:catalogUrl,campus:'Campus published on exact program page',teachingLanguage:['English'],attendanceMode:'unknown',deliveryMode:'unknown',currentStatus:'current'})
  })
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['catalog.uconn.edu'],catalogAcademicYear:'Current official catalog checked 2026-07-30',platform:'CourseLeaf complete Undergraduate Programs Majors and Minors directory',sourceUrls:[catalogUrl],checkedAt,discoveredCount:rows.length,records,exclusions,unresolved:[],methodology:'Parsed and canonicalized every official row in both the complete Majors and Minors tabs. Retained only Majors rows with a standalone bachelor award; minor, associate, integrated bachelor/master, professional-doctorate and uncredentialed pathway rows are explicit exclusions.',note:`${rows.length} official major/minor rows = ${records.length} exact bachelor identities + ${exclusions.length} explicit exclusions + 0 unresolved.`}
  await writeCatalogAudit(resolve(process.cwd(),'docs/uconn-undergraduate-catalog-audit.json'),result)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: ${rows.length} = ${records.length} verified + ${exclusions.length} excluded + 0 unresolved.\n`)
}

await main()
