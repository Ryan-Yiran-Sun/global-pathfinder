import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

type Payload={totalCount:number;studyProgrammes:string}
const root=process.cwd(),schoolId='catalog-nordic-europe-0',schoolName='University of Copenhagen'
const catalogUrl='https://www.ku.dk/studier/bachelor'
const evidencePath=resolve(root,'docs/catalog-evidence/copenhagen/bachelor-study-filter-api.json')
const clean=(value:string)=>value.replace(/<[^>]+>/g,' ').replace(/&amp;/g,'&').replace(/&aring;/g,'å').replace(/&aelig;/g,'æ').replace(/&oslash;/g,'ø').replace(/\s+/g,' ').trim()
const main=async()=>{
  const payload=JSON.parse(await readFile(evidencePath,'utf8')) as Payload
  if(payload.totalCount!==78)throw new Error(`${schoolName}: official API totalCount changed (${payload.totalCount}/78).`)
  const parsed=[...payload.studyProgrammes.matchAll(/<a[^>]+href="([^"]+)"[^>]*>[\s\S]*?<h3[^>]*>([\s\S]*?)<\/h3>/g)].map(match=>({url:new URL(match[1],catalogUrl).toString(),name:clean(match[2])}))
  const rows=[...new Map(parsed.map(row=>[row.url,row])).values()]
  if(parsed.length!==78||rows.length!==78||rows.some(row=>!row.url.startsWith('https://www.ku.dk/studier/bachelor/')||!row.name))throw new Error(`${schoolName}: expected 78 exact unique official programme cards; found ${parsed.length}/${rows.length}.`)
  const checkedAt=currentHongKongDate(),records:UndergraduateProgramIdentity[]=rows.map((row,index)=>({id:`program-copenhagen-${catalogSlug(row.name)}-${String(index+1).padStart(2,'0')}`,schoolId,officialName:row.name,degreeType:/medicin|odontologi|tandlæge|veterinær/i.test(row.name)?'Professional bachelor-entry degree':'Bachelor degree',subjectAreas:catalogSubjectAreas(row.name),programUrl:row.url,sourceUrl:catalogUrl,sourceName:'University of Copenhagen official Bachelor study-filter API',checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.999,note:'Exact current Bachelor identity from the institution-wide official finder. The official page states there are 78 programmes and the public finder API returned totalCount=78; every result card was retained. Most programmes are taught in Danish; applicants must confirm language and admissions requirements on the exact page. Fees and application fields remain separate official evidence.',canonicalProgramKey:new URL(row.url).pathname.toLowerCase(),catalogAcademicYear:`Live official finder checked ${checkedAt}`,catalogSourceUrl:catalogUrl,campus:'University of Copenhagen / programme-stated campus',teachingLanguage:['Danish'],attendanceMode:'full-time',deliveryMode:'on-campus',currentStatus:'current'}))
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['ku.dk'],catalogAcademicYear:`Live official finder checked ${checkedAt}`,platform:'Official TYPO3 Bachelor study-filter API',sourceUrls:[catalogUrl,'https://www.ku.dk/studier/study-filter-api/study-filter',...records.map(row=>row.programUrl)],checkedAt,discoveredCount:78,records,exclusions:[],unresolved:[],methodology:'Called the same public JSON endpoint used by the official Bachelor finder with studyProgrammeType=10 and limit=100, asserted the published totalCount of 78 against the page statement “78 bacheloruddannelser”, parsed all 78 returned exact cards, and retained every row because the endpoint is already scoped to Bachelor programmes.',note:'78 official Bachelor cards = 78 verified exact identities + 0 exclusions + 0 unresolved.'}
  await writeCatalogAudit(resolve(root,'docs/copenhagen-undergraduate-catalog-audit.json'),result);if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write('University of Copenhagen: 78 = 78 verified + 0 excluded + 0 unresolved.\n')
}
await main()
