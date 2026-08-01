import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, readOfficialOrEvidence, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'
import { parseEdinburghUndergraduateDirectory } from '../lib/official-complete-course-directory'

const schoolId='catalog-united-kingdom-3'
const schoolName='University of Edinburgh'
const catalogUrl='https://study.ed.ac.uk/programmes/undergraduate-a-z'
const evidencePath=resolve(process.cwd(),'docs/catalog-evidence/next-batch/edinburgh-undergraduate-a-z.html')

const main=async()=>{
  const html=await readOfficialOrEvidence(catalogUrl,evidencePath,process.argv.includes('--refresh'),{minLength:300_000,timeoutMs:90_000})
  if(!/Undergraduate degree programmes A to Z \(2027 entry\)/i.test(html))throw new Error('Edinburgh: official page is not the 2027 undergraduate A-Z directory.')
  const rows=parseEdinburghUndergraduateDirectory(html,catalogUrl)
  if(rows.length<300)throw new Error(`Edinburgh: directory yielded only ${rows.length} rows.`)
  if(new Set(rows.map(row=>row.programUrl)).size!==rows.length)throw new Error('Edinburgh: duplicate exact programme URLs in official A-Z denominator.')
  if(rows.some(row=>row.studyLevel!=='Undergraduate'))throw new Error('Edinburgh: non-undergraduate row entered the dedicated undergraduate A-Z directory.')
  const checkedAt=currentHongKongDate()
  const records:UndergraduateProgramIdentity[]=rows.map((row,index)=>({id:`program-${schoolId}-${catalogSlug(row.officialName)}-${String(index+1).padStart(3,'0')}`,schoolId,officialName:row.officialName,degreeType:row.degreeType,subjectAreas:catalogSubjectAreas(row.officialName),programUrl:row.programUrl,sourceUrl:catalogUrl,sourceName:`${schoolName} official 2027 Undergraduate A-Z`,checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.99,note:`Exact undergraduate-entry degree retained from the complete official 2027 A-Z directory${row.duration?`; published duration: ${row.duration}`:''}. Scottish MA and integrated master awards remain undergraduate-entry programmes. Fees and application fields require their own official evidence.`,canonicalProgramKey:row.programUrl,catalogAcademicYear:'2027 entry',catalogSourceUrl:catalogUrl,campus:'Edinburgh',teachingLanguage:['English'],attendanceMode:'full-time',deliveryMode:'on-campus',currentStatus:'future'}))
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['study.ed.ac.uk'],catalogAcademicYear:'2027 entry',platform:'Drupal complete official Undergraduate degree programmes A-Z',sourceUrls:[catalogUrl,...records.map(record=>record.programUrl)],checkedAt,discoveredCount:rows.length,records,exclusions:[],unresolved:[],methodology:'Parsed every rendered row in the dedicated official 2027 Undergraduate degree programmes A-Z. Each row must carry an exact undergraduate programme URL, printed award name, Undergraduate level and current entry year; duplicate URLs or any level mismatch fail the import.',note:`${rows.length} official Undergraduate A-Z rows = ${records.length} verified exact undergraduate-entry identities + 0 exclusions + 0 unresolved.`}
  await writeCatalogAudit(resolve(process.cwd(),'docs/edinburgh-undergraduate-catalog-audit.json'),result)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: ${rows.length} = ${records.length} verified + 0 excluded + 0 unresolved.\n`)
}
await main()
