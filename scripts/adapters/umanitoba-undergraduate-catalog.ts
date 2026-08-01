import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { canonicalCatalogUrl, catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, type CatalogExclusion, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

type FinderTuple=[index:number,name:string,path:string]
type FinderSnapshot={sourceUrl:string;filters:{levelOfStudy:string;loadedResults:number;totalResults:number};records:FinderTuple[]}
const schoolId='catalog-canada-9'
const schoolName='University of Manitoba'
const catalogUrl='https://umanitoba.ca/explore/programs-of-study'
const checkedAt=currentHongKongDate()
const bachelorToken=/\((BComm|BScDH|BEnvSC|BEnvST|BRMCD|BJazz|BAIS|BCSc|BEnvD|BHSc|BHSt|BKin|BMid|BMus|BFA|BEd|BPE|BRT|BSW|BSc|BN|BA)(?=[),\s])/gi
const bachelorIdentity=(name:string)=>bachelorToken.test(name)||/^Bachelor of /i.test(name)||name==='University 1'
const degreeType=(name:string)=>{
  bachelorToken.lastIndex=0
  const awards=[...name.matchAll(bachelorToken)].map(match=>match[1])
  if(awards.length)return [...new Set(awards)].join(', ')
  if(/^Bachelor of Arts Integrated Studies/i.test(name))return 'BAIS'
  if(/^Bachelor of Education/i.test(name))return 'BEd'
  return 'Bachelor pathway entry route'
}
const exclusionReason=(name:string)=>{
  if(/minor|interfaculty option/i.test(name))return 'Official Undergraduate finder row is a minor or interfaculty option, not a distinct bachelor program identity.'
  if(/diploma|certificate/i.test(name))return 'Official Undergraduate finder row is a diploma, micro-diploma or certificate, not a bachelor program identity.'
  if(/\b(?:DMD|MD|PharmD|JD)(?:\b|\/)/i.test(name))return 'Official Undergraduate finder row publishes a professional doctorate, medical or law credential rather than a bachelor award.'
  if(/International Dentist|International Medical Graduate/i.test(name))return 'Official Undergraduate finder row is a professional bridging pathway for already-qualified applicants, not a bachelor program identity.'
  if(/Pre-Veterinary/i.test(name))return 'Official Undergraduate finder row is a pre-professional course pathway embedded in another bachelor degree, not a distinct award.'
  return 'Official Undergraduate finder row does not publish a bachelor award or a formal bachelor entry route.'
}

const main=async()=>{
  const snapshot=JSON.parse(await readFile(resolve(process.cwd(),'docs/catalog-evidence/umanitoba/undergraduate-program-finder.official.json'),'utf8')) as FinderSnapshot
  if(canonicalCatalogUrl(snapshot.sourceUrl)!==canonicalCatalogUrl(catalogUrl))throw new Error('Manitoba: official program finder source URL changed.')
  if(snapshot.filters.levelOfStudy!=='Undergraduate'||snapshot.filters.loadedResults!==148||snapshot.filters.totalResults!==148)throw new Error('Manitoba: snapshot is not the complete official Undergraduate 148/148 view.')
  if(snapshot.records.length!==148)throw new Error(`Manitoba: official Undergraduate finder changed (${snapshot.records.length}; expected 148).`)
  const urls=snapshot.records.map(([, ,path])=>canonicalCatalogUrl(new URL(path,catalogUrl).toString()).toLowerCase())
  if(new Set(urls).size!==148)throw new Error('Manitoba: complete official view contains duplicate exact URLs.')
  const records:UndergraduateProgramIdentity[]=[]
  const exclusions:CatalogExclusion[]=[]
  for(const [index,name,path] of snapshot.records){
    const url=canonicalCatalogUrl(new URL(path,catalogUrl).toString())
    bachelorToken.lastIndex=0
    if(!bachelorIdentity(name)){exclusions.push({officialName:name,url,reason:exclusionReason(name)});continue}
    const award=degreeType(name)
    const restricted=/Degree Completion|Dentistry \(BSc\)|Medicine \(BSc Med\)|Bachelor of Education/i.test(name)
    records.push({id:`program-${schoolId}-${catalogSlug(name)}-${String(index+1).padStart(3,'0')}`,schoolId,officialName:name,degreeType:award,subjectAreas:catalogSubjectAreas(name),programUrl:url,sourceUrl:catalogUrl,sourceName:'University of Manitoba official complete Undergraduate Programs of Study finder',checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.99,note:`Exact current identity retained from the complete official Undergraduate 148/148 result set. Printed bachelor award or formal entry route: ${award}.${restricted?' This is a restricted, degree-completion, second-entry or concurrent bachelor route; eligibility must be evaluated separately and it must not be presented as ordinary direct entry.':''} Fees and application fields remain separate exact-page evidence work.`,canonicalProgramKey:url,catalogAcademicYear:'2026 live Undergraduate Programs of Study finder',catalogSourceUrl:catalogUrl,campus:'Winnipeg, Manitoba',teachingLanguage:['English'],attendanceMode:'unknown',deliveryMode:/Distance Delivery/i.test(name)?'online':'on-campus',currentStatus:'current'})
  }
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['umanitoba.ca'],catalogAcademicYear:'2026 live Undergraduate Programs of Study finder',platform:'University of Manitoba Coveo Atomic complete program finder',sourceUrls:[catalogUrl],checkedAt,discoveredCount:snapshot.records.length,records,exclusions,unresolved:[],methodology:'Loaded the official Undergraduate Programs of Study finder until its own result counter read Showing 148 of 148 results. Every exact result URL enters the denominator. Rows with a printed bachelor award or the formal University 1 bachelor entry route are retained; minors, diplomas, certificates, professional doctorates, bridging programs and pre-professional paths are explicit exclusions.',note:`148 complete official finder rows = ${records.length} verified bachelor/program-entry identities + ${exclusions.length} explicit non-bachelor exclusions + 0 unresolved.`}
  await writeCatalogAudit(resolve(process.cwd(),'docs/umanitoba-undergraduate-catalog-audit.json'),result)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: 148 = ${records.length} verified + ${exclusions.length} excluded + 0 unresolved.\n`)
}
await main()
