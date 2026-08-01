import manifestJson from './generated/evidence-manifest.json'
import type { InstitutionRankingEvidence, ProgramCostEvidence, ProgramRequirementEvidence, UndergraduateProgramIdentity } from '../types'

export type SchoolEvidence={identities:UndergraduateProgramIdentity[];costs:ProgramCostEvidence[];requirements:ProgramRequirementEvidence[];rankings:InstitutionRankingEvidence[]}
export const evidenceManifest=manifestJson
const preloaded=(globalThis as typeof globalThis&{__PATHFINDER_EVIDENCE__?:Map<string,SchoolEvidence>}).__PATHFINDER_EVIDENCE__
const cache=new Map<string,SchoolEvidence>(preloaded||[])
const inFlight=new Map<string,Promise<SchoolEvidence>>()
const listeners=new Set<()=>void>()
let version=0
const empty=():SchoolEvidence=>({identities:[],costs:[],requirements:[],rankings:[]})
export const schoolEvidence=(schoolId:string)=>cache.get(schoolId)||empty()
export const isSchoolEvidenceLoaded=(schoolId:string)=>cache.has(schoolId)
export const subscribeEvidence=(listener:()=>void)=>{listeners.add(listener);return()=>listeners.delete(listener)}
export const evidenceVersion=()=>version
const assetUrl=(path:string)=>{const base=(import.meta as ImportMeta&{env?:{BASE_URL?:string}}).env?.BASE_URL||'./';return new URL(`${base}${path}`,window.location.href).toString()}
const pause=(milliseconds:number)=>new Promise(resolve=>setTimeout(resolve,milliseconds))
const expectedLength=(schoolId:string,key:keyof SchoolEvidence)=>{
  const entry=evidenceManifest.schools[schoolId as keyof typeof evidenceManifest.schools]
  return entry?.[key]??0
}
const loadAsset=async(path:string,cacheMode:RequestCache):Promise<Partial<SchoolEvidence>>=>{
  if(window.pathfinderDesktop){
    const json=await window.pathfinderDesktop.readEvidenceAsset(path)
    return JSON.parse(json) as Partial<SchoolEvidence>
  }
  const response=await fetch(assetUrl(path),{cache:cacheMode})
  if(!response.ok)throw new Error(`HTTP ${response.status} for ${path}`)
  return response.json() as Promise<Partial<SchoolEvidence>>
}
const fetchSchoolEvidence=async(schoolId:string)=>{
  const current=cache.get(schoolId);if(current)return current
  const entry=evidenceManifest.schools[schoolId as keyof typeof evidenceManifest.schools];if(!entry){const value=empty();cache.set(schoolId,value);return value}
  let lastError:unknown
  for(let attempt=1;attempt<=3;attempt+=1){
    try{
      const parts=[] as Partial<SchoolEvidence>[]
      for(const path of entry.paths){
        parts.push(await loadAsset(path,attempt===1?'default':'reload'))
      }
      const value=Object.assign(empty(),...parts)
      const mismatch=(['identities','costs','requirements','rankings'] as const).find(key=>value[key].length!==expectedLength(schoolId,key))
      if(mismatch)throw new Error(`${mismatch} integrity mismatch: expected ${expectedLength(schoolId,mismatch)}, received ${value[mismatch].length}`)
      cache.set(schoolId,value);version+=1;listeners.forEach(listener=>listener());return value
    }catch(error){lastError=error;if(attempt<3)await pause(attempt*180)}
  }
  throw new Error(`Evidence shard ${schoolId} failed after 3 verified attempts: ${lastError instanceof Error?lastError.message:String(lastError)}`)
}
export const loadSchoolEvidence=(schoolId:string):Promise<SchoolEvidence>=>{
  const current=cache.get(schoolId);if(current)return Promise.resolve(current)
  const active=inFlight.get(schoolId);if(active)return active
  const request=fetchSchoolEvidence(schoolId).finally(()=>inFlight.delete(schoolId))
  inFlight.set(schoolId,request)
  return request
}
// Loading every destination shard in one Promise.all created a large transient
// memory spike. Keep concurrency deliberately small, retry each asset, verify it
// against the generated manifest, and fail closed if any required shard is not
// complete. An incomplete evidence set must never enter recommendation scoring.
export const loadEvidenceForSchools=async(schoolIds:string[],concurrency=4):Promise<void>=>{
  let remaining=[...new Set(schoolIds)].filter(schoolId=>!cache.has(schoolId))
  const failures=new Map<string,unknown>()
  for(let round=1;remaining.length&&round<=3;round+=1){
    const queue=remaining
    const failed:string[]=[]
    let cursor=0
    const worker=async()=>{
      while(cursor<queue.length){
        const schoolId=queue[cursor++]
        try{await loadSchoolEvidence(schoolId);failures.delete(schoolId)}
        catch(error){failed.push(schoolId);failures.set(schoolId,error)}
      }
    }
    await Promise.all(Array.from({length:Math.min(Math.max(1,concurrency),queue.length)},worker))
    remaining=failed.filter(schoolId=>!cache.has(schoolId))
    if(remaining.length&&round<3)await pause(round*400)
  }
  if(remaining.length){
    const details=remaining.slice(0,5).map(schoolId=>`${schoolId}: ${failures.get(schoolId) instanceof Error?(failures.get(schoolId) as Error).message:String(failures.get(schoolId))}`).join('; ')
    throw new Error(`Required evidence set is incomplete (${remaining.length} school(s)): ${details}`)
  }
}
export const allPreloadedEvidence=()=>[...cache.values()]
