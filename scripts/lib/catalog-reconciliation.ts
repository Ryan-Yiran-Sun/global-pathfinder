import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import type { ProgramCatalogCoverage, UndergraduateProgramIdentity } from '../../src/types'
import { updateJsonAtomic, writeJsonAtomic } from './atomic-json'

export type CatalogStatus='complete'|'partial'|'failed'|'not-started'
export type CatalogExclusion={officialName:string;url:string;reason:string}
export type CatalogUnresolved={officialName:string;url:string;reason:string}
export type CatalogSnapshot={
  generatedAt:string
  checkedAt:string
  methodology:string
  records:UndergraduateProgramIdentity[]
  catalogs?:ProgramCatalogCoverage[]
  unresolved:Array<{schoolId:string;schoolName:string;reason:string;checkedAt?:string}>
}

export interface CatalogReconciliation {
  schoolId:string
  schoolName:string
  catalogUrl:string
  expectedDomains:readonly string[]
  catalogAcademicYear:string
  platform:string
  sourceUrls:string[]
  checkedAt:string
  discoveredCount:number
  records:UndergraduateProgramIdentity[]
  exclusions:CatalogExclusion[]
  unresolved:CatalogUnresolved[]
  methodology:string
  note:string
  lifecycleStatus?:ProgramCatalogCoverage['lifecycleStatus']
  successorSchoolId?:string
  successorName?:string
  lifecycleSourceUrl?:string
}

export const programIdentitySnapshotPath=resolve(process.cwd(),'src/data/program-identities.verified.json')

export const normalizeCatalogText=(value:string)=>value.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/&/g,'and').replace(/[^a-z0-9]+/g,' ').trim()
export const catalogSlug=(value:string)=>normalizeCatalogText(value).replace(/\s+/g,'-').slice(0,105)
export const canonicalCatalogUrl=(value:string)=>{const url=new URL(value);url.hash='';return url.toString().replace(/\/$/,'')}
const normalizedDomain=(value:string)=>value.trim().toLowerCase().replace(/^www\./,'')
const domainMatches=(hostname:string,expectedDomain:string)=>{
  const host=normalizedDomain(hostname)
  const expected=normalizedDomain(expectedDomain)
  return host===expected||host.endsWith(`.${expected}`)
}
export const assertOfficialCatalogDomains=(result:Pick<CatalogReconciliation,'schoolId'|'catalogUrl'|'sourceUrls'|'expectedDomains'|'records'|'exclusions'|'unresolved'>)=>{
  if(!result.expectedDomains.length)throw new Error(`${result.schoolId}: expectedDomains is required for institution/catalog identity validation.`)
  const urls=[result.catalogUrl,...result.sourceUrls,...result.records.flatMap(record=>[record.programUrl,record.sourceUrl,record.catalogSourceUrl||'']),...result.exclusions.map(item=>item.url),...result.unresolved.map(item=>item.url)].filter(Boolean)
  for(const value of urls){
    let hostname:string
    try{hostname=new URL(value).hostname}catch{throw new Error(`${result.schoolId}: invalid official catalog URL ${value}`)}
    if(!result.expectedDomains.some(expected=>domainMatches(hostname,expected)))throw new Error(`${result.schoolId}: official catalog URL host ${hostname} is outside expected domain(s) ${result.expectedDomains.join(', ')}: ${value}`)
  }
}
export const catalogSubjectAreas=(name:string)=>[...new Set(normalizeCatalogText(name).split(' ').filter(term=>term.length>2&&!['bachelor','bachelors','science','degree','with','and','the','course','concentration','honours'].includes(term)))].slice(0,16)
export const currentHongKongDate=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Hong_Kong',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())

type OfficialReadOptions={
  accept?:string
  contentType?:string
  headers?:Record<string,string>
  maxAttempts?:number
  minLength?:number
  timeoutMs?:number
}

class OfficialResponseError extends Error{
  constructor(message:string,readonly retryable:boolean,readonly retryAfterMs=0){super(message)}
}

const inFlightOfficialReads=new Map<string,Promise<string>>()
const delay=(milliseconds:number)=>new Promise(resolveDelay=>setTimeout(resolveDelay,milliseconds))
export const isRetryableOfficialStatus=(status:number)=>status===408||status===425||status===429||status===500||status===502||status===503||status===504
const retryAfterMilliseconds=(value:string|null)=>{
  if(!value)return 0
  const seconds=Number(value)
  if(Number.isFinite(seconds))return Math.max(0,seconds*1_000)
  const date=Date.parse(value)
  return Number.isFinite(date)?Math.max(0,date-Date.now()):0
}
const writeTextAtomic=async(path:string,value:string)=>{
  await mkdir(dirname(path),{recursive:true})
  const temporaryPath=`${path}.${process.pid}.${Date.now()}.tmp`
  await writeFile(temporaryPath,value,'utf8')
  await rename(temporaryPath,path)
}
const fetchOfficialText=async(url:string,method:'GET'|'POST',body:string|undefined,options:OfficialReadOptions)=>{
  const headers={
    'User-Agent':'GlobalPathFinderCatalogMaintainer/1.0 (+educational data maintenance)',
    'Accept':options.accept||'text/html,application/xhtml+xml',
    ...(options.contentType?{'Content-Type':options.contentType}:{}),
    ...options.headers,
  }
  const requestKey=JSON.stringify([method,url,body||'',headers])
  const existing=inFlightOfficialReads.get(requestKey)
  if(existing)return existing
  const request=(async()=>{
    const maxAttempts=Math.max(1,Math.min(5,options.maxAttempts||3))
    let lastError:unknown
    for(let attempt=1;attempt<=maxAttempts;attempt+=1){
      try{
        const response=await fetch(url,{method,redirect:'follow',headers,body,signal:AbortSignal.timeout(options.timeoutMs||60_000)})
        if(!response.ok)throw new OfficialResponseError(`${url}: HTTP ${response.status}`,isRetryableOfficialStatus(response.status),retryAfterMilliseconds(response.headers.get('retry-after')))
        const text=await response.text()
        if(text.length<(options.minLength||2_000))throw new OfficialResponseError(`${url}: official response was unexpectedly short (${text.length} bytes).`,attempt===1)
        return text
      }catch(error){
        lastError=error
        const retryable=error instanceof OfficialResponseError?error.retryable:error instanceof TypeError||(error instanceof Error&&['AbortError','TimeoutError'].includes(error.name))
        if(!retryable||attempt===maxAttempts)throw error
        const retryAfter=error instanceof OfficialResponseError?error.retryAfterMs:0
        await delay(Math.max(retryAfter,Math.min(8_000,500*2**(attempt-1)))+Math.floor(Math.random()*250))
      }
    }
    throw lastError
  })()
  inFlightOfficialReads.set(requestKey,request)
  try{return await request}finally{inFlightOfficialReads.delete(requestKey)}
}

export const readOfficialOrEvidence=async(url:string,evidencePath:string,refresh:boolean,options:OfficialReadOptions={})=>{
  if(!refresh){
    try{return await readFile(evidencePath,'utf8')}catch(error){if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error}
  }
  const html=await fetchOfficialText(url,'GET',undefined,options)
  await writeTextAtomic(evidencePath,html)
  return html
}

export const readOfficialJsonPostOrEvidence=async(url:string,evidencePath:string,body:unknown,refresh:boolean,options:OfficialReadOptions={})=>{
  if(!refresh){
    try{return await readFile(evidencePath,'utf8')}catch(error){if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error}
  }
  const json=await fetchOfficialText(url,'POST',JSON.stringify(body),{...options,accept:options.accept||'application/json',contentType:options.contentType||'application/json',minLength:options.minLength||100})
  try{JSON.parse(json)}catch{throw new Error(`${url}: official endpoint did not return valid JSON.`)}
  await writeTextAtomic(evidencePath,json)
  return json
}

export const readOfficialJsonOrEvidence=async(url:string,evidencePath:string,refresh:boolean,options:OfficialReadOptions={})=>{
  if(!refresh){
    try{
      const cached=await readFile(evidencePath,'utf8')
      JSON.parse(cached)
      return cached
    }catch(error){
      if((error as NodeJS.ErrnoException).code!=='ENOENT'&&error instanceof SyntaxError)void 0
      else if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error
    }
  }
  const json=await fetchOfficialText(url,'GET',undefined,{...options,accept:options.accept||'application/json',minLength:options.minLength||100})
  try{JSON.parse(json)}catch{throw new Error(`${url}: official endpoint did not return valid JSON.`)}
  await writeTextAtomic(evidencePath,json)
  return json
}

export const assertCatalogReconciliation=(result:CatalogReconciliation)=>{
  assertOfficialCatalogDomains(result)
  const exactKeys=new Set<string>()
  for(const record of result.records){
    const key=record.canonicalProgramKey?record.canonicalProgramKey.toLowerCase():`${normalizeCatalogText(record.officialName)}::${canonicalCatalogUrl(record.programUrl).toLowerCase()}`
    if(exactKeys.has(key))throw new Error(`${result.schoolId}: duplicate accepted catalog record ${record.officialName}`)
    exactKeys.add(key)
  }
  const accounted=result.records.length+result.exclusions.length+result.unresolved.length
  if(result.discoveredCount!==accounted)throw new Error(`${result.schoolId}: catalog invariant failed: ${result.discoveredCount} discovered != ${result.records.length} verified + ${result.exclusions.length} excluded + ${result.unresolved.length} unresolved.`)
}

export const writeCatalogAudit=async(path:string,result:CatalogReconciliation)=>{
  assertCatalogReconciliation(result)
  const status:CatalogStatus=result.unresolved.length?'partial':'complete'
  const exclusionReasons=result.exclusions.reduce<Record<string,number>>((summary,item)=>{summary[item.reason]=(summary[item.reason]||0)+1;return summary},{})
  await mkdir(dirname(path),{recursive:true})
  await writeFile(path,`${JSON.stringify({schoolId:result.schoolId,schoolName:result.schoolName,checkedAt:result.checkedAt,status,catalogUrl:result.catalogUrl,expectedDomains:result.expectedDomains,catalogAcademicYear:result.catalogAcademicYear,platform:result.platform,discoveredCount:result.discoveredCount,verifiedCount:result.records.length,excludedCount:result.exclusions.length,unresolvedCount:result.unresolved.length,lifecycleStatus:result.lifecycleStatus||'current',successorSchoolId:result.successorSchoolId,successorName:result.successorName,lifecycleSourceUrl:result.lifecycleSourceUrl,exclusionReasons,methodology:result.methodology,note:result.note,sourceUrls:result.sourceUrls,records:result.records.map(record=>({officialName:record.officialName,degreeType:record.degreeType,programUrl:record.programUrl})),excluded:result.exclusions,unresolved:result.unresolved},null,2)}\n`,'utf8')
}

export const importCatalogReconciliations=async(results:CatalogReconciliation[])=>{
  if(!results.length)return
  const schoolIds=new Set<string>()
  for(const result of results){
    assertCatalogReconciliation(result)
    if(schoolIds.has(result.schoolId))throw new Error(`Duplicate catalog reconciliation in one bulk import: ${result.schoolId}`)
    schoolIds.add(result.schoolId)
  }
  await updateJsonAtomic<CatalogSnapshot>(programIdentitySnapshotPath,snapshot=>{
    snapshot.records=[...snapshot.records.filter(record=>!schoolIds.has(record.schoolId)),...results.flatMap(result=>result.records)].sort((left,right)=>left.schoolId.localeCompare(right.schoolId)||left.officialName.localeCompare(right.officialName))
    snapshot.catalogs=[...(snapshot.catalogs||[]).filter(record=>!schoolIds.has(record.schoolId)),...results.map(result=>({schoolId:result.schoolId,catalogUrl:result.catalogUrl,catalogAcademicYear:result.catalogAcademicYear,platform:result.platform,status:(result.unresolved.length?'partial':'complete') as ProgramCatalogCoverage['status'],discoveredCount:result.discoveredCount,verifiedCount:result.records.length,excludedCount:result.exclusions.length,checkedAt:result.checkedAt,sourceUrls:[...new Set(result.sourceUrls)],methodology:result.methodology,note:result.note,lifecycleStatus:result.lifecycleStatus||'current',successorSchoolId:result.successorSchoolId,successorName:result.successorName,lifecycleSourceUrl:result.lifecycleSourceUrl}))]
    snapshot.unresolved=snapshot.unresolved.filter(record=>!schoolIds.has(record.schoolId))
    for(const result of results)if(result.unresolved.length)snapshot.unresolved.push({schoolId:result.schoolId,schoolName:result.schoolName,reason:`${result.unresolved.length} official catalog rows remain unresolved; see the institution catalog audit.`,checkedAt:result.checkedAt})
    snapshot.generatedAt=new Date().toISOString()
    snapshot.checkedAt=[...results.map(result=>result.checkedAt),snapshot.checkedAt].filter(Boolean).sort().at(-1)||currentHongKongDate()
    snapshot.methodology='Institution-level official undergraduate catalog reconciliation. Complete is allowed only when every discovered official row is an accepted exact bachelor identity or carries an explicit exclusion reason.'
    return snapshot
  })
}

export const importCatalogReconciliation=async(result:CatalogReconciliation)=>{
  assertCatalogReconciliation(result)
  const stageDirectory=process.env.PATHFINDER_CATALOG_STAGE_DIR
  if(stageDirectory){
    await writeJsonAtomic(resolve(stageDirectory,`${result.schoolId}.json`),result)
    return
  }
  await importCatalogReconciliations([result])
}
