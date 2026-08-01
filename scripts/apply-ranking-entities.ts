import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'

type EntityCache={records:Record<string,{sourceInstitutionName:string;sourceInstitutionUrl:string;sourceEntityId?:string;matchMethod:'publisher-entity-exact'|'publisher-entity-alias'|'publisher-entity-manual';matchConfidence:number}>}
type RecordWithSchool={schoolId:string;sourceInstitutionName?:string;sourceInstitutionUrl?:string;sourceEntityId?:string;matchMethod?:string;matchConfidence?:number}
const root=process.cwd()
const inputs=['docs/qs-world-rankings-2023-2027.verified.json','src/data/institution-rankings.verified.json']
const cache=JSON.parse(await readFile(resolve(root,'docs/ranking-entity-cache/qs-university-entities.verified.json'),'utf8')) as EntityCache
const manual=(sourceInstitutionName:string,path:string,sourceEntityId:string)=>({sourceInstitutionName,sourceInstitutionUrl:new URL(path,'https://www.topuniversities.com').toString(),sourceEntityId,matchMethod:'publisher-entity-manual' as const,matchConfidence:1})
Object.assign(cache.records,{
  'catalog-australia-1':manual('The University of Sydney','/universities/university-sydney','entity:node/296815:en'),
  'catalog-united-states-7':manual('University of California, Berkeley (UCB)','/universities/university-california-berkeley-ucb','entity:node/294572:en'),
  mit:manual('Massachusetts Institute of Technology (MIT)','/universities/massachusetts-institute-technology-mit','entity:node/294850:en'),
  'ntu-sg':manual('Nanyang Technological University, Singapore (NTU Singapore)','/universities/nanyang-technological-university-singapore-ntu-singapore','entity:node/294821:en'),
  ucl:manual('UCL','/universities/ucl','entity:node/294014:en'),
})
for(const input of inputs){
  const path=resolve(root,input);const data=JSON.parse(await readFile(path,'utf8')) as {records:RecordWithSchool[]}
  let updated=0
  data.records=data.records.map(record=>{const entity=cache.records[record.schoolId];if(!entity)return record;updated+=1;return {...record,...entity}})
  await writeFile(path,`${JSON.stringify(data,null,2)}\n`,'utf8')
  process.stdout.write(`${input}: attached publisher entity evidence to ${updated}/${data.records.length} rows.\n`)
}
