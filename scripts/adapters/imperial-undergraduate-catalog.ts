import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, readOfficialOrEvidence, type CatalogExclusion, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'
import { imperialPublishedTotal, parseImperialCourseDirectoryPage } from '../lib/official-complete-course-directory'

const schoolId='imperial'
const schoolName='Imperial College London'
const catalogUrl='https://www.imperial.ac.uk/study/courses/'
const pages=21
const pageUrl=(page:number)=>page===1?catalogUrl:`${catalogUrl}?page=${page}`
const evidencePath=(page:number)=>resolve(process.cwd(),page===1?'docs/catalog-evidence/next-batch/imperial-courses.html':`docs/catalog-evidence/imperial/course-directory-page-${String(page).padStart(2,'0')}.html`)

const main=async()=>{
  const refresh=process.argv.includes('--refresh')
  const htmlPages=await Promise.all(Array.from({length:pages},(_,index)=>readOfficialOrEvidence(pageUrl(index+1),evidencePath(index+1),refresh,{minLength:20_000,timeoutMs:90_000})))
  const publishedTotal=imperialPublishedTotal(htmlPages[0])
  if(publishedTotal!==248)throw new Error(`Imperial: official directory total changed from 248 to ${publishedTotal}.`)
  const rows=htmlPages.flatMap(html=>parseImperialCourseDirectoryPage(html,catalogUrl))
  if(rows.length!==publishedTotal)throw new Error(`Imperial: ${rows.length} parsed course cards do not equal published ${publishedTotal}.`)
  if(new Set(rows.map(row=>row.programUrl)).size!==rows.length)throw new Error('Imperial: duplicate course URLs across official pagination.')
  const checkedAt=currentHongKongDate()
  const records:UndergraduateProgramIdentity[]=[]
  const exclusions:CatalogExclusion[]=[]
  for(const [index,row] of rows.entries()){
    if(row.studyLevel!=='Undergraduate'){
      exclusions.push({officialName:row.officialName,url:row.programUrl,reason:`Official directory level is ${row.studyLevel}; not an undergraduate-entry programme.`})
      continue
    }
    records.push({id:`program-${schoolId}-${catalogSlug(row.officialName)}-${String(index+1).padStart(3,'0')}`,schoolId,officialName:row.officialName,degreeType:row.degreeType,subjectAreas:catalogSubjectAreas(row.officialName),programUrl:row.programUrl,sourceUrl:catalogUrl,sourceName:`${schoolName} official complete Course Finder`,checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.99,note:'Exact undergraduate-entry course retained from the complete official Course Finder. Integrated master qualifications are valid undergraduate-entry routes. Postgraduate cards in the same published denominator are explicit exclusions.',canonicalProgramKey:row.programUrl,catalogAcademicYear:'2027 undergraduate entry / live directory checked 2026-07-30',catalogSourceUrl:catalogUrl,campus:'London',teachingLanguage:['English'],attendanceMode:'full-time',deliveryMode:'on-campus',currentStatus:'future'})
  }
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['imperial.ac.uk'],catalogAcademicYear:'2027 undergraduate entry / live directory checked 2026-07-30',platform:'Terminalfour complete Course Finder with published total and 21-page pagination',sourceUrls:Array.from({length:pages},(_,index)=>pageUrl(index+1)),checkedAt,discoveredCount:publishedTotal,records,exclusions,unresolved:[],methodology:'Fetched all 21 pages of the official Course Finder concurrently, asserted the published 248-result denominator and unique exact course URLs, retained every card explicitly labelled Undergraduate, and recorded every postgraduate/research card as a named exclusion.',note:`${publishedTotal} official course cards = ${records.length} verified undergraduate-entry identities + ${exclusions.length} explicit non-undergraduate exclusions + 0 unresolved.`}
  await writeCatalogAudit(resolve(process.cwd(),'docs/imperial-undergraduate-catalog-audit.json'),result)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: ${publishedTotal} = ${records.length} verified + ${exclusions.length} excluded + 0 unresolved.\n`)
}
await main()
