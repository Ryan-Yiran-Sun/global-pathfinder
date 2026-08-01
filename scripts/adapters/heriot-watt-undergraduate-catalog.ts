import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { canonicalCatalogUrl, catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

type Entry={entryTitle:string;sys:{id:string;uri:string;versionStatus:string;language:string}}
type Payload={totalCount:number;items:Entry[]}

const schoolId='catalog-united-kingdom-27'
const schoolName='Heriot-Watt University'
const catalogUrl='https://www.hw.ac.uk/search/programmes?gscope1=uk&f.Level=Undergraduate'
const apiUrl='https://api-heriotwatt.cloud.contensis.com/api/delivery/projects/website/entries/search'
const accessToken='T9SCocqm9lXZD06429mrLoM2FV30YAx4Gf849nu7nU9peiDIi'
const evidencePath=resolve(process.cwd(),'docs/catalog-evidence/heriot-watt/undergraduate-programmes.official.json')
const auditPath=resolve(process.cwd(),'docs/heriot-watt-undergraduate-catalog-audit.json')

const fetchPayload=async():Promise<Payload>=>{
  const response=await fetch(apiUrl,{method:'POST',headers:{'content-type':'application/json',AccessToken:accessToken},body:JSON.stringify({pageSize:2000,fields:['entryTitle','sys'],where:[{field:'sys.contentTypeId',equalTo:'programme'},{field:'sys.uri',startsWith:'/study/undergraduate'}]})})
  if(!response.ok)throw new Error(`Heriot-Watt Delivery API returned ${response.status}.`)
  return await response.json() as Payload
}

const main=async()=>{
  let payload:Payload
  if(process.argv.includes('--refresh')){payload=await fetchPayload();await mkdir(dirname(evidencePath),{recursive:true});await writeFile(evidencePath,`${JSON.stringify(payload,null,2)}\n`,'utf8')}
  else {try{payload=JSON.parse(await readFile(evidencePath,'utf8')) as Payload}catch{payload=await fetchPayload();await mkdir(dirname(evidencePath),{recursive:true});await writeFile(evidencePath,`${JSON.stringify(payload,null,2)}\n`,'utf8')}}
  if(payload.totalCount!==payload.items.length)throw new Error(`Heriot-Watt API denominator ${payload.totalCount} != ${payload.items.length} rows.`)
  const published=payload.items.filter(item=>item.sys.versionStatus==='published'&&item.sys.language==='en-GB')
  const byId=new Map(published.map(item=>[item.sys.id,item]))
  if(byId.size*2!==payload.totalCount)throw new Error(`Heriot-Watt expected one published + one latest row per entry; ${payload.totalCount} raw / ${byId.size} published.`)
  const rows=[...byId.values()].sort((a,b)=>a.entryTitle.localeCompare(b.entryTitle))
  const checkedAt=currentHongKongDate()
  const records:UndergraduateProgramIdentity[]=rows.map((row,index)=>{const programUrl=canonicalCatalogUrl(new URL(row.sys.uri,'https://www.hw.ac.uk').toString());const credential=row.entryTitle.match(/\b(MA|BA|BSc|BEng|MEng|MChem|MPhys|MPharm|MSci|BBA|LLB)\b(?:\s*\(Hons\))?/i)?.[0]||'Undergraduate degree';return {id:`program-${schoolId}-${catalogSlug(row.entryTitle)}-${String(index+1).padStart(3,'0')}`,schoolId,officialName:row.entryTitle,degreeType:credential,subjectAreas:catalogSubjectAreas(row.entryTitle),programUrl,sourceUrl:catalogUrl,sourceName:'Heriot-Watt official Contensis undergraduate programme collection',checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.999,note:'Exact current undergraduate programme entry from the same public read-only Delivery API backing the official university website. Published/latest duplicate versions are reconciled by immutable entry ID; only the published English record is retained.',canonicalProgramKey:row.sys.id,catalogAcademicYear:'Current published undergraduate collection checked 2026',catalogSourceUrl:catalogUrl,campus:'Confirm on exact programme page',teachingLanguage:['English'],attendanceMode:'unknown',deliveryMode:'unknown',currentStatus:'current'}})
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['hw.ac.uk','api-heriotwatt.cloud.contensis.com'],catalogAcademicYear:'Current published undergraduate collection checked 2026',platform:'Heriot-Watt public Contensis Delivery API',sourceUrls:[catalogUrl,apiUrl],checkedAt,discoveredCount:records.length,records,exclusions:[],unresolved:[],methodology:'Queried the official website public Delivery API for every programme entry whose canonical URI starts /study/undergraduate. The API returned one published and one latest version per immutable entry ID; these version duplicates were reconciled, leaving every published undergraduate URI exactly once.',note:`${payload.totalCount} API version rows = ${records.length} published exact undergraduate identities + ${records.length} duplicate latest-version rows reconciled by ID; 0 unresolved.`}
  await writeCatalogAudit(auditPath,result)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: ${records.length} verified + 0 excluded + 0 unresolved (${payload.totalCount} version rows reconciled).\n`)
}

await main()
