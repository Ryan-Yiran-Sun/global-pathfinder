import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { allSchools } from '../src/data/schools'
import type { InstitutionRankingCoverage, InstitutionRankingEvidence } from '../src/types'
import { normalizeRankingName } from './lib/ranking-entity-match'

type ImportRecord=Omit<InstitutionRankingEvidence,'id'|'publisher'|'rankingName'|'dimension'>
type Manifest={publisher:InstitutionRankingEvidence['publisher'];rankingName:string;dimension:InstitutionRankingEvidence['dimension'];subject?:string;targetYears:number[];records:ImportRecord[];scope?:'full-universe'|'maintenance-batch'}
type Snapshot={generatedAt:string;checkedAt:string;methodology:string;records:InstitutionRankingEvidence[];coverage:InstitutionRankingCoverage[]}
const root=process.cwd();const input=process.argv.find(argument=>argument.startsWith('--input='))?.slice(8)
if(!input)throw new Error('Usage: tsx scripts/import-institution-rankings.ts --input=docs/ranking-file.json')
const path=resolve(root,input);const snapshotPath=resolve(root,'src/data/institution-rankings.verified.json')
const manifest=JSON.parse(await readFile(path,'utf8')) as Manifest
const snapshot=JSON.parse(await readFile(snapshotPath,'utf8')) as Snapshot
const schoolIds=new Set(allSchools.map(school=>school.id));const years=[...new Set(manifest.targetYears)].sort((a,b)=>b-a)
const schoolOwnersByName=new Map<string,Set<string>>()
for(const school of allSchools)for(const name of [school.name,...school.aliases]){
  const key=normalizeRankingName(name);const owners=schoolOwnersByName.get(key)||new Set<string>();owners.add(school.id);schoolOwnersByName.set(key,owners)
}
const rankedPublisherEntityOwners=new Map<string,string>()
if(years.length!==5)throw new Error(`A five-year import must declare exactly 5 distinct target editions; received ${years.length}.`)
const validRank=(record:ImportRecord)=>record.rankType==='exact'||record.rankType==='tied'?Boolean(record.rank&&record.rank>0):record.rankType==='band'?Boolean(record.band):record.rank===undefined&&record.band===undefined
for(const record of manifest.records){
  if(!schoolIds.has(record.schoolId))throw new Error(`Unknown schoolId: ${record.schoolId}`)
  if(!years.includes(record.editionYear))throw new Error(`Edition ${record.editionYear} is outside target years.`)
  if(!validRank(record))throw new Error(`Invalid rank payload: ${record.schoolId}/${record.editionYear}`)
  if(!record.sourceUrl.startsWith('https://')||!/^\d{4}-\d{2}-\d{2}$/.test(record.checkedAt))throw new Error(`Invalid source/date: ${record.schoolId}/${record.editionYear}`)
  if(!record.sourceInstitutionName.trim()||!record.sourceInstitutionUrl.startsWith('https://'))throw new Error(`Missing publisher entity identity: ${record.schoolId}/${record.editionYear}`)
  if(record.matchConfidence<.9)throw new Error(`Publisher entity match below acceptance threshold: ${record.schoolId}/${record.editionYear}`)
  if(record.confidence<.8)throw new Error(`Confidence below evidence threshold: ${record.schoolId}/${record.editionYear}`)
  const nameOwners=schoolOwnersByName.get(normalizeRankingName(record.sourceInstitutionName))
  if(nameOwners&&!nameOwners.has(record.schoolId)&&nameOwners.size===1)throw new Error(`Publisher entity name belongs to another institution: ${record.schoolId}/${record.editionYear} -> ${[...nameOwners][0]}`)
  if(record.sourceEntityId&&(record.rankType==='exact'||record.rankType==='tied'||record.rankType==='band')){
    const owner=rankedPublisherEntityOwners.get(record.sourceEntityId)
    if(owner&&owner!==record.schoolId)throw new Error(`Publisher entity ${record.sourceEntityId} is assigned to both ${owner} and ${record.schoolId}.`)
    rankedPublisherEntityOwners.set(record.sourceEntityId,record.schoolId)
  }
}
const incoming:InstitutionRankingEvidence[]=manifest.records.map(record=>({...record,id:`ranking-${manifest.publisher.toLowerCase().replace(/[^a-z0-9]+/g,'-')}-${record.schoolId}-${manifest.dimension}-${record.editionYear}${manifest.subject?`-${manifest.subject.toLowerCase().replace(/[^a-z0-9]+/g,'-')}`:''}`,publisher:manifest.publisher,rankingName:manifest.rankingName,dimension:manifest.dimension,subject:record.subject||manifest.subject}))
const incomingSchoolIds=new Set(incoming.map(record=>record.schoolId))
const inManifestScope=(record:InstitutionRankingEvidence)=>record.publisher===manifest.publisher&&record.rankingName===manifest.rankingName&&record.dimension===manifest.dimension&&(record.subject||'')===(manifest.subject||'')&&years.includes(record.editionYear)&&(manifest.scope==='full-universe'||incomingSchoolIds.has(record.schoolId))
const scopeSchoolIds=new Set([...incoming.map(record=>record.schoolId),...snapshot.records.filter(inManifestScope).map(record=>record.schoolId)])
snapshot.records=[...snapshot.records.filter(record=>!inManifestScope(record)),...incoming].sort((a,b)=>a.schoolId.localeCompare(b.schoolId)||a.publisher.localeCompare(b.publisher)||b.editionYear-a.editionYear)
const checkedAt=incoming.map(record=>record.checkedAt).sort().at(-1)||snapshot.checkedAt
for(const schoolId of scopeSchoolIds){
  const verifiedYears=[...new Set(snapshot.records.filter(record=>record.schoolId===schoolId&&record.publisher===manifest.publisher&&record.rankingName===manifest.rankingName&&record.dimension===manifest.dimension&&(record.subject||'')===(manifest.subject||'')).map(record=>record.editionYear).filter(year=>years.includes(year)))].sort((a,b)=>b-a)
  const coverage:InstitutionRankingCoverage={schoolId,publisher:manifest.publisher,rankingName:manifest.rankingName,targetYears:years,verifiedYears,status:verifiedYears.length===years.length?'complete':'partial',checkedAt,note:verifiedYears.length===years.length?'All five target editions have explicit publisher-specific evidence.':`${verifiedYears.length}/5 target editions have explicit evidence; missing years receive no inferred rank.`}
  snapshot.coverage=[...snapshot.coverage.filter(record=>!(record.schoolId===schoolId&&record.publisher===manifest.publisher&&record.rankingName===manifest.rankingName)),coverage]
}
snapshot.generatedAt=new Date().toISOString();snapshot.checkedAt=checkedAt
await writeFile(snapshotPath,`${JSON.stringify(snapshot,null,2)}\n`,'utf8')
process.stdout.write(`Imported ${incoming.length} ${manifest.publisher} ranking records; five-year coverage recalculated without cross-publisher merging.\n`)
