import { writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import queueSnapshot from '../docs/institution-data-acquisition-queue.json'

type QueueRecord={schoolId:string;name:string;country:string;catalog:{phase:string;exactPageDiscoveries:number;platformIdentification?:{status:string;family:string|null;confidence:number;catalogLinkCandidates:string[]}|null}}
const records=(queueSnapshot.records as QueueRecord[]).filter(record=>record.catalog.phase!=='complete')
const familyPriority:Record<string,number>={'drupal-study-finder':0,'wordpress-custom':1,'official-api-or-custom':2,'terminalfour':3,'adobe-aem':4,'acalog':5,'squiz-funnelback':6,coursedog:7,unclassified:8}
const groups=new Map<string,QueueRecord[]>()
for(const record of records){const family=record.catalog.platformIdentification?.family||'unclassified';const group=groups.get(family)||[];group.push(record);groups.set(family,group)}
const batches=[...groups.entries()].map(([family,items])=>({
  family,
  institutionCount:items.length,
  parallelism:family==='official-api-or-custom'?4:family==='drupal-study-finder'||family==='wordpress-custom'?6:3,
  acquisitionMode:family==='official-api-or-custom'?'endpoint-discovery-then-structure-cluster':'shared-parser-probe-then-institution-configuration',
  records:items.sort((left,right)=>right.catalog.exactPageDiscoveries-left.catalog.exactPageDiscoveries||left.country.localeCompare(right.country)||left.name.localeCompare(right.name)).map(record=>({schoolId:record.schoolId,name:record.name,country:record.country,exactPageDiscoveries:record.catalog.exactPageDiscoveries,catalogCandidates:record.catalog.platformIdentification?.catalogLinkCandidates||[]})),
})).sort((left,right)=>(familyPriority[left.family]??99)-(familyPriority[right.family]??99)||right.institutionCount-left.institutionCount)
const output={generatedAt:new Date().toISOString(),methodology:'Throughput queue grouped by official site/data family. Complete institutions are excluded. A family batch reuses parsers, request scheduling, evidence caching and tests, but each institution still needs its own published denominator and the strict discovered = verified + excluded + unresolved invariant with unresolved = 0. Exact-page fees and application fields remain separate batches.',summary:{pendingInstitutions:records.length,families:batches.length,reusableFamilyBatchInstitutions:batches.filter(batch=>batch.family!=='unclassified').reduce((sum,batch)=>sum+batch.institutionCount,0)},batches}
await writeFile(resolve(process.cwd(),'docs/catalog-platform-work-batches.json'),`${JSON.stringify(output,null,2)}\n`,'utf8')
process.stdout.write(`${JSON.stringify(output.summary,null,2)}\n`)
