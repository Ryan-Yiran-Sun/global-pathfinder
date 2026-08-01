import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { allSchools } from '../src/data/schools'
import type { InstitutionRankingEvidence } from '../src/types'

type RankingRecord=Omit<InstitutionRankingEvidence,'id'|'publisher'|'rankingName'|'dimension'> & {publisher?:InstitutionRankingEvidence['publisher'];rankingName?:string;dimension?:InstitutionRankingEvidence['dimension']}
type Manifest={publisher:InstitutionRankingEvidence['publisher'];rankingName:string;dimension:InstitutionRankingEvidence['dimension'];targetYears:number[];records:RankingRecord[]}
type PublisherEntity={title?:string;content_path?:string;objectID?:string}
type SearchResponse={hits?:PublisherEntity[]}
type EntityCache={generatedAt:string;publisher:'QS';source:string;records:Record<string,{sourceInstitutionName:string;sourceInstitutionUrl:string;sourceEntityId?:string;matchedQuery:string;matchMethod:'publisher-entity-exact'|'publisher-entity-alias'|'publisher-entity-manual';matchConfidence:number}>;unresolved:Array<{schoolId:string;schoolName:string;reason:string}>}

const root=process.cwd()
const input=process.argv.find(argument=>argument.startsWith('--input='))?.slice(8)||'docs/qs-world-rankings-2023-2027.verified.json'
const output=process.argv.find(argument=>argument.startsWith('--output='))?.slice(9)||'docs/ranking-entity-cache/qs-university-entities.verified.json'
const outputPath=resolve(root,output)
const appId=process.env.QS_ALGOLIA_APP_ID||'B9VSLB5GUV'
const apiKey=process.env.QS_ALGOLIA_SEARCH_KEY||'c5a76d12563aa226198ec3dc8c27fefb'
const exactNormalize=(value:string)=>value.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/&/g,'and').replace(/[^a-z0-9]+/g,'')
const safeAliasNormalize=(value:string)=>value.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/&/g,'and').replace(/\bthe\b/g,' ').replace(/[^a-z0-9]+/g,' ').trim().replace(/\s+/g,' ')
const canonicalUrl=(path:string)=>new URL(path,'https://www.topuniversities.com').toString()
const manual=(name:string,path:string,id:string):EntityCache['records'][string]=>({sourceInstitutionName:name,sourceInstitutionUrl:canonicalUrl(path),sourceEntityId:id,matchedQuery:name,matchMethod:'publisher-entity-manual',matchConfidence:1})
const manualEntities:Record<string,EntityCache['records'][string]>={
  'catalog-australia-0':manual('Australian National University (ANU)','/universities/australian-national-university-anu','entity:node/294616:en'),
  'catalog-australia-4':manual('Adelaide University','/universities/adelaide-university','entity:node/4060913:en'),
  'catalog-canada-7':manual('University of Victoria (UVic)','/universities/university-victoria-uvic','entity:node/297210:en'),
  'catalog-france-15':manual('Université de Strasbourg','/universities/universite-de-strasbourg','entity:node/297277:en'),
  'catalog-germany-15':manual('Universität Stuttgart','/universities/universitat-stuttgart','entity:node/297469:en'),
  'catalog-germany-18':manual('Universität Potsdam','/universities/universitat-potsdam','entity:node/296570:en'),
  'catalog-germany-7':manual('Universität Mannheim','/universities/universitat-mannheim','entity:node/294869:en'),
  'catalog-germany-9':manual('Universität Hamburg','/universities/universitat-hamburg','entity:node/294282:en'),
  'catalog-united-kingdom-0':manual('University of Cambridge','/universities/university-cambridge','entity:node/294561:en'),
  'catalog-united-states-28':manual('University of California, Irvine','/universities/university-california-irvine','entity:node/294570:en'),
  macquarie:manual('Macquarie University (Sydney, Australia)','/universities/macquarie-university-sydney-australia','entity:node/293982:en'),
  nus:manual('National University of Singapore (NUS)','/universities/national-university-singapore-nus','entity:node/294798:en'),
  qut:manual('Queensland University of Technology (QUT)','/universities/queensland-university-technology-qut','entity:node/297459:en'),
  unsw:manual('The University of New South Wales (UNSW Sydney)','/universities/university-new-south-wales-unsw-sydney','entity:node/294788:en'),
  'catalog-australia-1':manual('The University of Sydney','/universities/university-sydney','entity:node/296815:en'),
  'catalog-united-states-7':manual('University of California, Berkeley (UCB)','/universities/university-california-berkeley-ucb','entity:node/294572:en'),
  mit:manual('Massachusetts Institute of Technology (MIT)','/universities/massachusetts-institute-technology-mit','entity:node/294850:en'),
  'ntu-sg':manual('Nanyang Technological University, Singapore (NTU Singapore)','/universities/nanyang-technological-university-singapore-ntu-singapore','entity:node/294821:en'),
  ucl:manual('UCL','/universities/ucl','entity:node/294014:en'),
}

const manifest=JSON.parse(await readFile(resolve(root,input),'utf8')) as Manifest
if(manifest.publisher!=='QS')throw new Error('This auditor currently accepts QS manifests only.')
let cache:EntityCache={generatedAt:new Date(0).toISOString(),publisher:'QS',source:'QS TopUniversities public university search index exposed by the publisher page',records:{},unresolved:[]}
try{cache=JSON.parse(await readFile(resolve(root,output),'utf8')) as EntityCache}catch(error){if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error}
await mkdir(dirname(outputPath),{recursive:true})
const targetIds=[...new Set(manifest.records.map(record=>record.schoolId))]
const schoolById=new Map(allSchools.map(school=>[school.id,school]))
const pending=targetIds.filter(schoolId=>!cache.records[schoolId])
cache.unresolved=cache.unresolved.filter(item=>!pending.includes(item.schoolId))

const queryPublisher=async(query:string)=>{
  const response=await fetch(`https://${appId}-dsn.algolia.net/1/indexes/live_tu_universities/query`,{method:'POST',headers:{'x-algolia-application-id':appId,'x-algolia-api-key':apiKey,'content-type':'application/json','user-agent':'GlobalPathFinderRankingAuditor/1.0'},body:JSON.stringify({query,hitsPerPage:8,attributesToRetrieve:['title','content_path','objectID']}),signal:AbortSignal.timeout(25_000)})
  if(!response.ok)throw new Error(`QS entity search HTTP ${response.status}`)
  return response.json() as Promise<SearchResponse>
}
const persist=async()=>{
  cache.unresolved=cache.unresolved.filter(item=>!cache.records[item.schoolId]).filter((item,index,array)=>array.findIndex(other=>other.schoolId===item.schoolId)===index)
  cache.generatedAt=new Date().toISOString()
  await writeFile(outputPath,`${JSON.stringify(cache,null,2)}\n`,'utf8')
}

const chooseEntity=(names:string[],hits:PublisherEntity[])=>{
  const preferred=hits.filter(hit=>hit.title&&hit.content_path?.startsWith('/universities/')).filter(hit=>!/\/universities\/[^/]+\/.+/.test(hit.content_path!))
  const candidates=preferred.map(hit=>{
    const exact=names.find(name=>exactNormalize(name)===exactNormalize(hit.title!))
    const alias=names.find(name=>safeAliasNormalize(name)===safeAliasNormalize(hit.title!))
    return {hit,method:exact?'publisher-entity-exact' as const:alias?'publisher-entity-alias' as const:null,confidence:exact?1:alias?.length?0.95:0}
  }).filter(candidate=>candidate.method)
  const uniquePaths=new Set(candidates.map(candidate=>candidate.hit.content_path))
  if(candidates.length===1||uniquePaths.size===1)return candidates[0]
  return null
}

for(const schoolId of pending){
  const school=schoolById.get(schoolId)
  if(!school){cache.unresolved.push({schoolId,schoolName:'unknown',reason:'School id is absent from the institution catalog.'});await persist();continue}
  if(manualEntities[schoolId]){cache.records[schoolId]=manualEntities[schoolId];await persist();continue}
  const names=[school.name,...school.aliases].filter(Boolean)
  try{
    const response=await queryPublisher(school.name)
    const match=chooseEntity(names,response.hits||[])
    if(!match){cache.unresolved.push({schoolId,schoolName:school.name,reason:'No unique exact or registered-alias publisher entity match.'});await persist();continue}
    cache.records[schoolId]={sourceInstitutionName:match.hit.title!,sourceInstitutionUrl:canonicalUrl(match.hit.content_path!),sourceEntityId:match.hit.objectID,matchedQuery:school.name,matchMethod:match.method!,matchConfidence:match.confidence}
    await persist()
    process.stdout.write(`matched ${schoolId}: ${match.hit.title}\n`)
  }catch(error){cache.unresolved.push({schoolId,schoolName:school.name,reason:String(error)});await persist()}
}
await persist()
process.stdout.write(`QS publisher entities: ${Object.keys(cache.records).length}/${targetIds.length}; unresolved ${cache.unresolved.length}. Successful matches were read from cache and not queried again.\n`)
