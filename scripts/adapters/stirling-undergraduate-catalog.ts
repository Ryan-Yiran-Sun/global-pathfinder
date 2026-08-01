import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, readOfficialOrEvidence, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'
import { parseStirlingUndergraduateListing } from '../lib/stirling-catalog-reconciliation'

const schoolId='catalog-united-kingdom-30'
const schoolName='University of Stirling'
const catalogUrl='https://www.stir.ac.uk/courses/undergraduate-listing/'
const evidencePath=resolve(process.cwd(),'docs/catalog-evidence/stirling/undergraduate-listing.html')

const main=async()=>{
  const rows=parseStirlingUndergraduateListing(await readOfficialOrEvidence(catalogUrl,evidencePath,process.argv.includes('--refresh')),catalogUrl)
  const checkedAt=currentHongKongDate()
  const records:UndergraduateProgramIdentity[]=rows.map((row,index)=>({id:`program-${schoolId}-${catalogSlug(row.officialName)}-${String(index+1).padStart(3,'0')}`,schoolId,officialName:row.officialName,degreeType:row.officialName.match(/^(?:BA|BAcc|BSc|LLB)[^(\w]*(?:\([^)]*\))?(?:\s*\/\s*(?:BA|BSc)[^(\w]*(?:\([^)]*\))?)?/i)?.[0]?.trim()||'Official active undergraduate course',subjectAreas:catalogSubjectAreas(row.officialName),programUrl:row.programUrl,sourceUrl:catalogUrl,sourceName:'University of Stirling official Undergraduate course listing',checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.99,note:`Active exact course identity from the dedicated server-rendered undergraduate listing. Published starts: ${row.startDates.join(', ')||'not printed'}. Published study modes: ${row.studyModes.join(', ')||'not printed'}. Published delivery: ${row.deliveryModes.join(', ')||'not printed'}. Fees and applicant-route requirements require their own official evidence.`,canonicalProgramKey:row.programUrl,catalogAcademicYear:'2026/27 active intake listing',catalogSourceUrl:catalogUrl,campus:'Stirling / online as printed in delivery mode; exact location requires course-page evidence',teachingLanguage:['English'],attendanceMode:row.studyModes.length===1&&row.studyModes[0]==='full time'?'full-time':row.studyModes.length===1&&row.studyModes[0]==='part time'?'part-time':row.studyModes.length>1?'both':'unknown',deliveryMode:row.deliveryModes.includes('online')&&!row.deliveryModes.includes('on campus')?'online':row.deliveryModes.includes('blended')?'hybrid':row.deliveryModes.includes('on campus')?'on-campus':'unknown',currentStatus:row.startDates.some(date=>/2027/.test(date))&&row.startDates.every(date=>!/2026/.test(date))?'future':'current'}))
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['stir.ac.uk'],catalogAcademicYear:'2026/27 active intake listing',platform:'University of Stirling server-rendered active undergraduate course listing',sourceUrls:[catalogUrl],checkedAt,discoveredCount:rows.length,records,exclusions:[],unresolved:[],methodology:'Parsed every active course card in the official Undergraduate course listing, including the printed start dates, study modes and delivery modes. The active listing is used as the current denominator rather than withdrawn entries exposed only in navigation. Asserted 63 unique names and exact URLs; no fees or applicant requirements were inferred.',note:`${rows.length} active official undergraduate cards = ${records.length} verified exact course identities + 0 excluded + 0 unresolved. Withdrawn navigation-only links are outside the active published denominator.`}
  await writeCatalogAudit(resolve(process.cwd(),'docs/stirling-undergraduate-catalog-audit.json'),result)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: ${rows.length} = ${records.length} verified + 0 excluded + 0 unresolved.\n`)
}

await main()
