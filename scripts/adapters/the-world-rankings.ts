import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { allSchools } from '../../src/data/schools'
import type { InstitutionRankingEvidence } from '../../src/types'
import { createRankingEntityMatcher } from '../lib/ranking-entity-match'

type TheRow={rank:string;name:string;url:string;iid?:string;location:string;scores_overall?:string}
type ThePayload={data:TheRow[]}
type ImportRecord=Omit<InstitutionRankingEvidence,'id'|'publisher'|'rankingName'|'dimension'>
type Manifest={publisher:'THE';rankingName:string;dimension:'overall';targetYears:number[];records:ImportRecord[]}

const root=process.cwd()
const years=[2026,2025,2024,2023,2022]
const checkedAt=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Hong_Kong',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())
const publisherRoot='https://www.timeshighereducation.com'
const sourceUrl=(year:number)=>`${publisherRoot}/json/ranking_tables/world_university_rankings/${year}`
const cacheDir=resolve(root,'docs/ranking-page-cache/the')
const refresh=process.argv.includes('--refresh')
const concurrency=Math.max(1,Number(process.argv.find(argument=>argument.startsWith('--concurrency='))?.split('=')[1]||3))

const aliases:Record<string,string[]>={
  'Heidelberg University':['Universität Heidelberg'],
  'Indiana University Bloomington':['Indiana University'],
  'Lingnan University':['Lingnan University Hong Kong'],
  'Nanyang Technological University':['Nanyang Technological University, Singapore'],
  'Northeastern University':['Northeastern University, US'],
  'Ohio State University':['Ohio State University (Main campus)'],
  'Rutgers University':['Rutgers University–New Brunswick'],
  'University of Maryland':['University of Maryland, College Park'],
  'University of Massachusetts Amherst':['University of Massachusetts'],
  'University of Notre Dame':['University of Notre Dame, US'],
  'University of Paris-Saclay':['Paris-Saclay University'],
}
const aliasesBySchoolId:Record<string,string[]>={
  'catalog-australia-4':['Adelaide University'],
  'catalog-australia-14':['University of Newcastle'],
}
const excludedAliasesBySchoolId:Record<string,string[]>={
  'catalog-australia-23':['Adelaide University'],
}
const sameDestination=(schoolCountry:string,rowLocation:string)=>schoolCountry==='Hong Kong'?rowLocation==='Hong Kong':schoolCountry===rowLocation

const rankPayload=(value:string):Pick<ImportRecord,'rankType'|'rank'|'band'>=>{
  const trimmed=value.trim()
  if(/^=?\d+$/.test(trimmed))return {rankType:trimmed.startsWith('=')?'tied':'exact',rank:Number(trimmed.replace('=',''))}
  if(/^\d+[–-]\d+$/.test(trimmed)||/^\d+\+$/.test(trimmed))return {rankType:'band',band:trimmed}
  return {rankType:'not-ranked'}
}

const fetchYear=async(year:number)=>{
  const cachePath=resolve(cacheDir,`${year}.json`)
  if(!refresh){
    try{
      const payload=JSON.parse(await readFile(cachePath,'utf8')) as ThePayload
      if(Array.isArray(payload.data)&&payload.data.length>=1500)return payload.data
    }catch{ /* Missing or invalid years alone are fetched. */ }
  }
  const response=await fetch(sourceUrl(year),{headers:{'User-Agent':'GlobalPathFinderRankingMaintainer/1.0 (+educational data maintenance)'},signal:AbortSignal.timeout(90_000)})
  if(!response.ok)throw new Error(`THE ${year}: HTTP ${response.status}`)
  const raw=await response.text();await mkdir(cacheDir,{recursive:true});await writeFile(cachePath,raw,'utf8')
  const payload=JSON.parse(raw) as ThePayload
  if(!Array.isArray(payload.data)||payload.data.length<1500)throw new Error(`THE ${year}: expected a full publisher table, received ${payload.data?.length||0} rows`)
  return payload.data
}

type TheMatcher=ReturnType<typeof createRankingEntityMatcher<TheRow>>
const rowForSchool=(school:typeof allSchools[number],match:TheMatcher)=>{
  const schoolAliases=Object.hasOwn(aliasesBySchoolId,school.id)?aliasesBySchoolId[school.id]:[]
  const excludedAliases=Object.hasOwn(excludedAliasesBySchoolId,school.id)?excludedAliasesBySchoolId[school.id]:[]
  return match(school,[...(aliases[school.name]||[]),...schoolAliases],excludedAliases)
}

const scienceTokyoPredecessor=(year:number,rows:TheRow[])=>{
  if(year>=2026)return null
  return rows.find(row=>row.name==='Tokyo Institute of Technology')||null
}

const mapConcurrent=async<T,R>(items:T[],limit:number,worker:(item:T)=>Promise<R>)=>{
  const output=new Array<R>(items.length);let next=0
  await Promise.all(Array.from({length:Math.min(limit,items.length)},async()=>{while(true){const index=next++;if(index>=items.length)return;output[index]=await worker(items[index])}}))
  return output
}
const yearTables=await mapConcurrent(years,concurrency,async year=>[year,await fetchYear(year)] as const)
const matchers=new Map(yearTables.map(([year,rows])=>[year,createRankingEntityMatcher({schools:allSchools,rows,rowName:row=>row.name,rowDestination:row=>row.location,sameDestination})]))
const records:ImportRecord[]=[];const audit:{schoolId:string;name:string;years:Array<{year:number;publisherName?:string;rank?:string;status:'matched'|'not-ranked'}>}[]=[]
for(const school of allSchools){
  const schoolAudit={schoolId:school.id,name:school.name,years:[] as Array<{year:number;publisherName?:string;rank?:string;status:'matched'|'not-ranked'}>}
  for(const year of years){
    const table=yearTables.find(([edition])=>edition===year)![1]
    const predecessor=school.id==='catalog-japan-7'?scienceTokyoPredecessor(year,table):null
    const match=predecessor?{row:predecessor,matchMethod:'publisher-entity-manual' as const,confidence:1}:rowForSchool(school,matchers.get(year)!)
    if(match){
      const rank=rankPayload(match.row.rank)
      records.push({schoolId:school.id,editionYear:year,...rank,score:Number.isFinite(Number(match.row.scores_overall))?Number(match.row.scores_overall):undefined,sourceUrl:sourceUrl(year),sourceName:`Times Higher Education World University Rankings ${year} complete publisher table`,sourceInstitutionName:match.row.name,sourceInstitutionUrl:`${publisherRoot}${match.row.url}`,sourceEntityId:match.row.iid,matchMethod:match.matchMethod,matchConfidence:match.confidence,checkedAt,accessMethod:'publisher-api',confidence:.99,note:predecessor?'Historical predecessor evidence: Institute of Science Tokyo was established in October 2024 through the merger of Tokyo Institute of Technology and Tokyo Medical and Dental University. This series uses the Tokyo Institute of Technology entity for pre-merger overall editions and labels the publisher entity name explicitly; it does not combine or average the two predecessors.':'Rank, tied status or published band read from the complete THE publisher JSON for this edition. No rank was inferred from another publisher or year.'})
      schoolAudit.years.push({year,publisherName:match.row.name,rank:match.row.rank,status:'matched'})
    }else{
      records.push({schoolId:school.id,editionYear:year,rankType:'not-ranked',sourceUrl:sourceUrl(year),sourceName:`Times Higher Education World University Rankings ${year} complete publisher table`,sourceInstitutionName:school.name,sourceInstitutionUrl:school.institutionIdentity?.officialHomepage||school.source.url,sourceEntityId:school.institutionIdentity?.rorId,matchMethod:'publisher-entity-manual',matchConfidence:1,checkedAt,accessMethod:'publisher-api',confidence:.98,note:'The institution was entity-resolved in the local knowledge base but did not appear in the complete THE publisher table for this edition; stored explicitly as not ranked, never inferred from absence in a partial page.'})
      schoolAudit.years.push({year,status:'not-ranked'})
    }
  }
  audit.push(schoolAudit)
}
const manifest:Manifest={publisher:'THE',rankingName:'Times Higher Education World University Rankings',dimension:'overall',targetYears:years,records}
await writeFile(resolve(root,'docs/the-world-rankings-2022-2026.verified.json'),`${JSON.stringify(manifest,null,2)}\n`,'utf8')
await writeFile(resolve(root,'docs/ranking-entity-cache/the-university-entities.verified.json'),`${JSON.stringify({generatedAt:new Date().toISOString(),checkedAt,sourceUrls:years.map(sourceUrl),methodology:'Every knowledge-base institution reconciled against each complete THE publisher JSON. Exact/alias matches retain the THE entity page; absence is stored as not-ranked only because the complete edition table was checked.',audit},null,2)}\n`,'utf8')
const matches=records.filter(record=>record.rankType!=='not-ranked').length
process.stdout.write(`Built ${records.length} THE records (${matches} ranked/banded; ${records.length-matches} explicit not-ranked) across ${allSchools.length} institutions and ${years.length} editions.\n`)
