import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { catalogSlug, catalogSubjectAreas, importCatalogReconciliation, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

type ApiRecord={attributes?:{title?:string;path?:{alias?:string}|string}}
type ApiResponse={data?:ApiRecord[];meta?:{count?:number};errors?:unknown}

const schoolId='catalog-united-kingdom-36'
const schoolName='SOAS University of London'
const catalogUrl='https://www.soas.ac.uk/study/find-course?course_type=13'
const apiUrl=new URL('https://www.soas.ac.uk/jsonapi/index/site')
const checkedAt=new Date().toISOString().slice(0,10)

const add=(key:string,value:string)=>apiUrl.searchParams.append(key,value)
add('page[limit]','500')
add('filter[prefilter_type-filter][condition][path]','prefilter_type')
add('filter[prefilter_type-filter][condition][operator]','IN')
add('filter[prefilter_type-filter][condition][value][]','course')
add('filter[prefilter_course_type-filter][condition][path]','prefilter_course_type')
add('filter[prefilter_course_type-filter][condition][operator]','IN')
for(const value of ['13','14','34','35','37','38','39','3534'])add('filter[prefilter_course_type-filter][condition][value][]',value)
add('filter[course_type-filter][condition][path]','course_type')
add('filter[course_type-filter][condition][operator]','IN')
add('filter[course_type-filter][condition][value][]','13')
add('sort[course_degree_sort_weight][path]','course_degree_sort_weight')
add('sort[course_degree_sort_weight][direction]','asc')
add('sort[page_title][path]','page_title')
add('sort[page_title][direction]','asc')
add('fields[node--course]','path,title,field_teaser_summary,field_image,field_department')

const degreeType=(name:string)=>name.match(/^(BA\/BSc|BSc|BA|LLB)\b/i)?.[1]||'Undergraduate degree'
const normalizeTitle=(value:string)=>value.replace(/\s+/g,' ').trim()

const main=async()=>{
  const response=await fetch(apiUrl,{headers:{accept:'application/vnd.api+json','user-agent':'GlobalPathFinderDataAudit/1.0'}})
  if(!response.ok)throw new Error(`${schoolName}: official JSON:API returned ${response.status}.`)
  const evidence=await response.json() as ApiResponse
  if(evidence.errors)throw new Error(`${schoolName}: official JSON:API returned errors.`)
  const rows=(evidence.data||[]).map(item=>{
    const title=normalizeTitle(item.attributes?.title||'')
    const rawPath=typeof item.attributes?.path==='string'?item.attributes.path:item.attributes?.path?.alias
    if(!title||!rawPath)throw new Error(`${schoolName}: official API row lacks title or path.`)
    return {title,url:new URL(rawPath,'https://www.soas.ac.uk').toString()}
  })
  const unique=[...new Map(rows.map(row=>[row.url,row])).values()]
  const declaredCount=evidence.meta?.count
  if(declaredCount!==45||unique.length!==declaredCount)throw new Error(`${schoolName}: official undergraduate invariant failed (${unique.length}/${declaredCount}).`)
  const records:UndergraduateProgramIdentity[]=unique.map((row,index)=>({
    id:`program-soas-${catalogSlug(row.title)}-${String(index+1).padStart(2,'0')}`,
    schoolId,
    officialName:row.title,
    degreeType:degreeType(row.title),
    subjectAreas:catalogSubjectAreas(row.title),
    programUrl:row.url,
    sourceUrl:apiUrl.toString(),
    sourceName:'SOAS official course finder JSON:API — Undergraduate filter',
    checkedAt,
    status:'verified-identity',
    discoveryMethod:'official-course-catalog',
    confidence:.999,
    note:'Exact current undergraduate course identity returned by the official course finder under Course type = Undergraduate. Titles ending in “and ...” are official flexible combination-course identities and are retained verbatim.',
    canonicalProgramKey:row.url,
    catalogAcademicYear:'Live official directory checked 2026-07-31',
    catalogSourceUrl:catalogUrl,
    campus:'London',
    teachingLanguage:['English'],
    currentStatus:'current',
  }))
  const result:CatalogReconciliation={
    schoolId,schoolName,catalogUrl,expectedDomains:['soas.ac.uk'],catalogAcademicYear:'Live official directory checked 2026-07-31',platform:'SOAS Drupal Search API complete undergraduate filter',sourceUrls:[catalogUrl,apiUrl.toString(),...unique.map(row=>row.url)],checkedAt,discoveredCount:unique.length,records,exclusions:[],unresolved:[],
    methodology:'Queried the same official JSON:API and filters used by the SOAS course finder, retaining only Course type = Undergraduate (taxonomy value 13). Reconciled every returned result by unique official path; flexible combination-course identities are not expanded or inferred beyond the official row.',
    note:'45 official Undergraduate-filter results = 45 verified exact identities + 0 exclusions + 0 unresolved.',
  }
  await writeCatalogAudit(resolve(process.cwd(),'docs/soas-undergraduate-catalog-audit.json'),result)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: 45 = 45 verified + 0 excluded + 0 unresolved.\n`)
}

await main()
