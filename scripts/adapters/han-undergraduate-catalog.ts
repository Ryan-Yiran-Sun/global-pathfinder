import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

type HanMeta={label:string;icon:string;class?:string}
export type HanFinderRow={name:string;url:string;description:string;meta:HanMeta[]}
export type HanFinderPayload={numResults:number;handshake:string;results:HanFinderRow[];filters:unknown[]}

const schoolId='catalog-netherlands-13'
const schoolName='HAN University of Applied Sciences'
const catalogUrl='https://www.han.nl/opleidingen/coursefinder.xml'
const dataUrl='https://www.han.nl/lib/v3/components/finder/data.xml?type=course&finder=course'
const evidencePath=resolve(process.cwd(),'docs/catalog-evidence/next-batch/han-coursefinder-data.json')

const degreeLabel=(row:HanFinderRow)=>row.meta.find(item=>item.icon==='diploma')?.label||''
const metaLabel=(row:HanFinderRow,icon:string)=>row.meta.find(item=>item.icon===icon)?.label

export const classifyHanFinder=(payload:HanFinderPayload)=>{
  const verified=payload.results.filter(row=>degreeLabel(row)==='Hbo')
  const excluded=payload.results.filter(row=>degreeLabel(row)!=='Hbo')
  return {verified,excluded}
}

const fetchPayload=async(refresh:boolean)=>{
  if(!refresh)return JSON.parse(await readFile(evidencePath,'utf8')) as HanFinderPayload
  const response=await fetch(dataUrl,{method:'POST',headers:{'content-type':'application/json','referer':catalogUrl},body:JSON.stringify({query:null,handshake:'pathfinder',filters:[],resultsPerPage:1000,currentPage:1}),signal:AbortSignal.timeout(90_000)})
  if(!response.ok)throw new Error(`${schoolName}: finder returned HTTP ${response.status}.`)
  return await response.json() as HanFinderPayload
}

const main=async()=>{
  const payload=await fetchPayload(process.argv.includes('--refresh'))
  const {verified,excluded}=classifyHanFinder(payload)
  const levelCounts=new Map<string,number>()
  for(const row of payload.results)levelCounts.set(degreeLabel(row),(levelCounts.get(degreeLabel(row))||0)+1)
  const uniqueUrls=new Set(payload.results.map(row=>row.url))
  if(payload.results.length!==487||uniqueUrls.size!==487||verified.length!==110)throw new Error(`${schoolName}: expected 487 unique finder routes and 110 Hbo bachelor routes; received ${payload.results.length}/${uniqueUrls.size}/${verified.length}.`)
  if([...levelCounts.values()].reduce((sum,count)=>sum+count,0)!==payload.results.length)throw new Error(`${schoolName}: structured level denominator does not reconcile.`)
  const checkedAt=currentHongKongDate()
  const records:UndergraduateProgramIdentity[]=verified.map((row,index)=>{
    const programUrl=new URL(row.url,'https://www.han.nl').toString()
    const mode=metaLabel(row,'hat')
    const location=metaLabel(row,'marker')
    return {id:`program-${schoolId}-${catalogSlug(row.name)}-${String(index+1).padStart(3,'0')}`,schoolId,officialName:row.name,degreeType:'Hbo bachelor',subjectAreas:catalogSubjectAreas(`${row.name} ${row.description}`),programUrl,sourceUrl:dataUrl,sourceName:'HAN official complete course Finder API',checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.99,note:`Exact Hbo route from the complete official Finder feed. Study mode: ${mode||'not published'}; location: ${location||'not published'}. Distinct official study-mode URLs are retained as distinct applicant routes. Fees and admissions fields remain separate evidence chains.`,canonicalProgramKey:programUrl,catalogAcademicYear:`Live official Finder checked ${checkedAt}`,catalogSourceUrl:catalogUrl,campus:location||'Confirm on exact programme page',teachingLanguage:[],attendanceMode:mode==='Voltijd'?'full-time':mode==='Deeltijd'?'part-time':'unknown',deliveryMode:'on-campus',currentStatus:'current'}
  })
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['han.nl'],catalogAcademicYear:`Live official Finder checked ${checkedAt}`,platform:'HAN same-domain Finder JSON POST API',sourceUrls:[catalogUrl,dataUrl,...records.map(record=>record.programUrl)],checkedAt,discoveredCount:payload.results.length,records,exclusions:excluded.map(row=>({officialName:row.name,url:new URL(row.url,'https://www.han.nl').toString(),reason:`Official structured level is ${degreeLabel(row)||'unlabelled'}, not Hbo bachelor.`})),unresolved:[],methodology:'Used the same official JSON POST endpoint and request body as HAN’s course Finder. Reconciled every returned route through the structured diploma-level metadata; retained all Hbo routes and explicitly excluded every Associate degree, Master, Post-hbo, Hbo-programma, Module and Cursus route. Distinct full-time, part-time and dual official URLs remain distinct applicant identities.',note:`487 official routes = 110 exact Hbo bachelor routes + 377 explicit non-bachelor exclusions + 0 unresolved. The structured level counts, rather than the endpoint’s inconsistent numResults display field, form the audited denominator.`}
  await writeCatalogAudit(resolve(process.cwd(),'docs/han-undergraduate-catalog-audit.json'),result)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: 487 = 110 verified + 377 excluded + 0 unresolved.\n`)
}

if(process.argv[1]?.endsWith('han-undergraduate-catalog.ts'))await main()
