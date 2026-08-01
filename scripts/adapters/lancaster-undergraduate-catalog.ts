import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, readOfficialOrEvidence, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'
import { parseLancasterUndergraduateDirectory } from '../lib/official-complete-course-directory'

const schoolId='catalog-united-kingdom-15'
const schoolName='Lancaster University'
const catalogUrl='https://www.lancaster.ac.uk/study/undergraduate/courses/'
const evidencePath=resolve(process.cwd(),'docs/catalog-evidence/next-batch/lancaster-undergraduate.html')

const main=async()=>{
  const html=await readOfficialOrEvidence(catalogUrl,evidencePath,process.argv.includes('--refresh'),{minLength:500_000,timeoutMs:90_000})
  if(!/Complete list of undergraduate degree courses at Lancaster University/i.test(html))throw new Error('Lancaster: page does not identify itself as the complete undergraduate course list.')
  const rows=parseLancasterUndergraduateDirectory(html,catalogUrl,'27/28')
  if(rows.length!==473)throw new Error(`Lancaster: expected 473 published 2027/28 rows, found ${rows.length}.`)
  if(new Set(rows.map(row=>row.programUrl)).size!==rows.length)throw new Error('Lancaster: duplicate exact current course URLs in official denominator.')
  if(new Set(rows.map(row=>row.ucasCode)).size!==rows.length)throw new Error('Lancaster: duplicate UCAS codes in official current denominator.')
  const checkedAt=currentHongKongDate()
  const records:UndergraduateProgramIdentity[]=rows.map((row,index)=>({id:`program-${schoolId}-${catalogSlug(row.officialName)}-${String(index+1).padStart(3,'0')}`,schoolId,officialName:row.officialName,degreeType:row.degreeType,subjectAreas:[...new Set([...catalogSubjectAreas(row.officialName),...row.subject])],programUrl:row.programUrl,sourceUrl:catalogUrl,sourceName:`${schoolName} official complete undergraduate course list`,checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.99,note:`Exact 2027/28 undergraduate course retained from the complete official embedded directory; UCAS code ${row.ucasCode}${row.duration?`; published duration: ${row.duration}`:''}${row.matchedFeatures.length?`; published features: ${row.matchedFeatures.join(', ')}`:''}. Fees and application fields require separate official evidence.`,canonicalProgramKey:row.programUrl,catalogAcademicYear:'2027/28 entry',catalogSourceUrl:catalogUrl,campus:'Lancaster',teachingLanguage:['English'],attendanceMode:'full-time',deliveryMode:'on-campus',currentStatus:'future'}))
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['lancaster.ac.uk'],catalogAcademicYear:'2027/28 entry',platform:'Squiz/Vue complete embedded undergraduate course directory',sourceUrls:[catalogUrl,...records.map(record=>record.programUrl)],checkedAt,discoveredCount:rows.length,records,exclusions:[],unresolved:[],methodology:'Parsed the complete official courses-data payload embedded in Lancaster undergraduate courses page, selected the current 2027/28 entry cohort, required title, slug and UCAS code for every row, and asserted unique exact course URLs and UCAS codes.',note:`473 official 2027/28 Undergraduate rows = ${records.length} verified exact identities + 0 exclusions + 0 unresolved.`}
  await writeCatalogAudit(resolve(process.cwd(),'docs/lancaster-undergraduate-catalog-audit.json'),result)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: ${rows.length} = ${records.length} verified + 0 excluded + 0 unresolved.\n`)
}
await main()
