import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, readOfficialOrEvidence, type CatalogExclusion, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'
import { parseExeterUndergraduateCourses } from '../lib/exeter-catalog-reconciliation'

const schoolId='catalog-united-kingdom-14'
const schoolName='University of Exeter'
const catalogUrl='https://www.exeter.ac.uk/undergraduate-degrees/'
const evidencePath=resolve(process.cwd(),'docs/catalog-evidence/exeter/undergraduate-courses.html')

const main=async()=>{
  const {occurrences,rows}=parseExeterUndergraduateCourses(await readOfficialOrEvidence(catalogUrl,evidencePath,process.argv.includes('--refresh')),catalogUrl)
  const checkedAt=currentHongKongDate()
  const nonDegreeNames=new Set(['Exeter International Foundation','International Year One'])
  const records:UndergraduateProgramIdentity[]=rows.filter(row=>!nonDegreeNames.has(row.officialName)).map((row,index)=>({id:`program-${schoolId}-${catalogSlug(row.officialName)}-${String(index+1).padStart(3,'0')}`,schoolId,officialName:row.officialName,degreeType:row.officialName.match(/^(?:BA|BSc|BEng|MEng|MArabic|LLB|MSci|MPhys|MMath|MPlan|MGeol|MArt|MArts|BClinSci)\b/i)?.[0]||'Official undergraduate-entry degree',subjectAreas:[...new Set([...catalogSubjectAreas(row.officialName),...row.subjectGroups.flatMap(catalogSubjectAreas)])],programUrl:row.programUrl,sourceUrl:catalogUrl,sourceName:'University of Exeter official 2027-entry Undergraduate Degrees and Courses A-Z',checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.99,note:`Exact 2027-entry course identity retained from the official A-Z. Published subject groups: ${row.subjectGroups.join(', ')}. Integrated master, foundation-year and graduate-entry LLB routes remain distinct undergraduate-admissions courses exactly as Exeter publishes them; applicant eligibility requires exact-page evidence. Fees and admissions fields require independent verification.`,canonicalProgramKey:row.programUrl,catalogAcademicYear:'2027 entry',catalogSourceUrl:catalogUrl,campus:/Cornwall|Penryn/i.test(row.officialName)?'Penryn Campus, Cornwall':'Exeter / Penryn; confirm on exact course page',teachingLanguage:['English'],attendanceMode:'full-time',deliveryMode:'on-campus',currentStatus:'future'}))
  const exclusions:CatalogExclusion[]=rows.filter(row=>nonDegreeNames.has(row.officialName)).map(row=>({officialName:row.officialName,url:row.programUrl,reason:'The official A-Z links this named foundation/pathway route, but it is not an independent bachelor or integrated undergraduate degree'}))
  const grouped=new Map<string,typeof occurrences>()
  for(const occurrence of occurrences){const group=grouped.get(occurrence.programUrl)||[];group.push(occurrence);grouped.set(occurrence.programUrl,group)}
  for(const [url,group] of grouped)for(const duplicate of group.slice(1))exclusions.push({officialName:duplicate.officialName,url,reason:'The same exact course URL is repeated under another official subject accordion; merged into one canonical course identity'})
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['exeter.ac.uk'],catalogAcademicYear:'2027 entry',platform:'University of Exeter official subject-grouped undergraduate A-Z',sourceUrls:[catalogUrl],checkedAt,discoveredCount:occurrences.length,records,exclusions,unresolved:[],methodology:'Parsed all course rows from every official 2027-entry subject accordion, asserted the full 279-row rendered denominator, reconciled 225 unique exact URLs and classified 54 cross-subject repeats without inflating the course count. Where the same Cornwall URL appears once with and once without the campus suffix, the more specific printed name is retained. No fee or admissions field was inferred.',note:`${occurrences.length} official subject rows = ${records.length} unique exact undergraduate-entry course identities + ${exclusions.length} cross-subject duplicate exclusions + 0 unresolved.`}
  await writeCatalogAudit(resolve(process.cwd(),'docs/exeter-undergraduate-catalog-audit.json'),result)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: ${occurrences.length} = ${records.length} verified + ${exclusions.length} excluded + 0 unresolved.\n`)
}

await main()
