import { resolve } from 'node:path'
import { allSchools } from '../../src/data/schools'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, readOfficialOrEvidence, type CatalogExclusion, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'
import { parseCourseLeafAzUndergraduatePrograms } from '../lib/courseleaf-a-z-program-catalog'

const schoolId='northeastern'
const schoolName='Northeastern University'
const catalogUrl='https://catalog.northeastern.edu/azindex/'
const evidencePath=resolve(process.cwd(),'docs/catalog-evidence/northeastern/catalog-a-z.html')
const auditPath=resolve(process.cwd(),'docs/northeastern-undergraduate-catalog-audit.json')
const checkedAt=currentHongKongDate()

const main=async()=>{
  const html=await readOfficialOrEvidence(catalogUrl,evidencePath,process.argv.includes('--refresh'),{minLength:200_000,timeoutMs:90_000})
  const rows=parseCourseLeafAzUndergraduatePrograms(html,catalogUrl)
  const school=allSchools.find(record=>record.id===schoolId)
  if(!school||school.name!==schoolName)throw new Error(`Northeastern school identity mismatch (${school?.name||'missing'}).`)
  const records:UndergraduateProgramIdentity[]=[]
  const exclusions:CatalogExclusion[]=[]
  rows.forEach((row,index)=>{
    if(row.classification==='excluded-non-bachelor'){exclusions.push({officialName:row.name,url:row.url,reason:row.reason||'Non-bachelor official A-Z row.'});return}
    records.push({id:`program-${schoolId}-${catalogSlug(row.name)}-${String(index+1).padStart(4,'0')}`,schoolId,officialName:row.name,degreeType:`Bachelor degree (${row.credential})`,subjectAreas:catalogSubjectAreas(row.name),programUrl:row.url,sourceUrl:catalogUrl,sourceName:'Northeastern University official CourseLeaf Catalog A-Z Index',checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.99,note:'Exact undergraduate award identity retained from the complete official CourseLeaf A-Z index. Campus-labelled variants remain separate because the catalog publishes distinct current program URLs. Minors, concentrations, departments and policy pages are explicit exclusions. Fees and application fields remain separate evidence work.',canonicalProgramKey:row.url,catalogAcademicYear:'2025-2026 Edition',catalogSourceUrl:catalogUrl,campus:row.name.match(/\(([^)]+)\)\s*$/)?.[1]||'Campus published on exact program page',teachingLanguage:['English'],attendanceMode:'unknown',deliveryMode:'unknown',currentStatus:'current'})
  })
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['catalog.northeastern.edu'],catalogAcademicYear:'2025-2026 Edition',platform:'CourseLeaf complete Catalog A-Z index',sourceUrls:[catalogUrl],checkedAt,discoveredCount:rows.length,records,exclusions,unresolved:[],methodology:'Parsed every unique official A-Z entry whose URL belongs to the Undergraduate catalog or the explicitly published bachelor/postbaccalaureate undergraduate division. Retained only entries whose official A-Z title ends in a bachelor award abbreviation; every minor, concentration, school/department, policy and other non-award undergraduate entry is an explicit exclusion.',note:`${rows.length} official undergraduate-scope A-Z entries = ${records.length} exact bachelor identities + ${exclusions.length} explicit exclusions + 0 unresolved.`}
  await writeCatalogAudit(auditPath,result)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: ${rows.length} = ${records.length} verified + ${exclusions.length} excluded + 0 unresolved.\n`)
}

await main()
