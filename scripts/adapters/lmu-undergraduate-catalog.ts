import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { canonicalCatalogUrl, catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, readOfficialJsonOrEvidence, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

const root=process.cwd(),schoolId='catalog-germany-2',schoolName='LMU Munich',refresh=process.argv.includes('--refresh')
const catalogUrl='https://www.lmu.de/de/studium/studienangebot/alle-studienfaecher-und-studiengaenge/'
const endpoint='https://cms-search.lmu.de/search/courses_by_name_asc/execute?query=*&language=de&page=1&numRows=1000'
const undergraduateAwards=new Set(['Bachelor','Lehramt','Staatsexamen','Magister der Theologie','Kirchl. Prüfung Ev.','Magister (modularisiert)','Diplom Universität','Erste Juristische Prüfung'])
type ApiRow={id:string;Name_value:string[];Graduation_value:string[];Type_value?:string[];detailpage_link:string[];Language_value?:string[]}
type ApiResponse={numRows:number;rows:number;results:ApiRow[]}
const first=(value:string[]|undefined)=>value?.[0]?.trim()||''

const main=async()=>{
  const encoded=Buffer.from('haupia_search_proxy@lmu.de:haupia_search_proxy').toString('base64')
  const raw=await readOfficialJsonOrEvidence(endpoint,resolve(root,'docs/catalog-evidence/germany/lmu/official-complete-directory.json'),refresh,{headers:{Authorization:`Basic ${encoded}`},minLength:1_000_000,timeoutMs:90_000})
  const payload=JSON.parse(raw) as ApiResponse
  if(payload.numRows!==699||payload.results.length!==699)throw new Error(`${schoolName}: expected 699 official API routes; found ${payload.numRows}/${payload.results.length}.`)
  const accepted=payload.results.filter(row=>undergraduateAwards.has(first(row.Graduation_value))),excluded=payload.results.filter(row=>!undergraduateAwards.has(first(row.Graduation_value)))
  if(accepted.length!==456)throw new Error(`${schoolName}: expected 456 undergraduate-entry routes; found ${accepted.length}.`)
  const checkedAt=currentHongKongDate()
  const records:UndergraduateProgramIdentity[]=accepted.map((row,index)=>({id:`program-${schoolId}-${catalogSlug(`${first(row.Name_value)}-${row.id}`)}-${String(index+1).padStart(3,'0')}`,schoolId,officialName:[first(row.Name_value),first(row.Type_value)].filter(Boolean).join(' · '),degreeType:first(row.Graduation_value),subjectAreas:catalogSubjectAreas(first(row.Name_value)),programUrl:canonicalCatalogUrl(first(row.detailpage_link)),sourceUrl:endpoint,sourceName:'LMU official Studiengangsfinder structured API and exact degree pages',checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.99,note:'Exact current undergraduate-entry route returned by LMU’s official degree-finder API. Separate subject types remain distinct official routes. Fees and application requirements require separate evidence.',canonicalProgramKey:first(row.detailpage_link),catalogAcademicYear:'Current live degree finder checked 2026-07-31',catalogSourceUrl:catalogUrl,campus:'Munich',teachingLanguage:row.Language_value||[],attendanceMode:'full-time',deliveryMode:'on-campus',currentStatus:'current'}))
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['lmu.de','uni-muenchen.de'],catalogAcademicYear:'Current live degree finder checked 2026-07-31',platform:'LMU official Haupia Studiengangsfinder structured API',sourceUrls:[catalogUrl,endpoint,...payload.results.map(row=>first(row.detailpage_link))],checkedAt,discoveredCount:payload.results.length,records,exclusions:excluded.map(row=>({officialName:[first(row.Name_value),first(row.Graduation_value),first(row.Type_value)].filter(Boolean).join(' · '),url:first(row.detailpage_link),reason:`Official degree-finder award ${first(row.Graduation_value)} is not an undergraduate-entry route.`})),unresolved:[],methodology:'Queried the structured endpoint used by LMU’s official Studiengangsfinder with its official page-published access configuration, requested all 699 current rows in one stable A–Z result set, classified every exact route by its structured Graduation field, and reconciled the complete API denominator.',note:`699 official routes = ${records.length} verified exact undergraduate identities + ${excluded.length} explicit non-undergraduate exclusions + 0 unresolved.`}
  await writeCatalogAudit(resolve(root,'docs/catalog-evidence/germany/lmu/catalog-audit.json'),result)
  await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: 699 = ${records.length} verified + ${excluded.length} excluded + 0 unresolved.\n`)
}

await main()
