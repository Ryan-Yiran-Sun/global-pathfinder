import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const root=resolve(import.meta.dirname,'..')
const sourceDir=resolve(root,'src/data')
const outputDir=resolve(root,'public/data/evidence/schools')
const generatedDir=resolve(root,'src/data/generated')
const read=(name:string)=>JSON.parse(readFileSync(resolve(sourceDir,name),'utf8'))
const identities=read('program-identities.verified.json')
const costs=read('program-cost-evidence.verified.json')
const requirements=read('program-requirement-evidence.verified.json')
const rankings=read('institution-rankings.verified.json')
const bySchool=new Map<string,{identities:unknown[];costs:unknown[];requirements:unknown[];rankings:unknown[]}>()
const bucket=(schoolId:string)=>{let value=bySchool.get(schoolId);if(!value){value={identities:[],costs:[],requirements:[],rankings:[]};bySchool.set(schoolId,value)}return value}
for(const record of identities.records)bucket(record.schoolId).identities.push(record)
for(const record of costs.records)bucket(record.schoolId).costs.push(record)
for(const record of requirements.records)bucket(record.schoolId).requirements.push(record)
for(const record of rankings.records)bucket(record.schoolId).rankings.push(record)
type SearchIdentity={schoolId:string;officialName:string;subjectAreas?:string[]}
const searchStopWords=new Set(['a','an','and','ba','bachelor','bachelors','bsc','degree','for','honours','in','major','of','or','program','programme','the','with'])
const normalizeSearchTerm=(value:string)=>value.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').replace(/\s+/g,' ').trim()
const searchBySchool=new Map<string,{programCount:number;terms:Set<string>}>
for(const record of identities.records as SearchIdentity[]){
  const current=searchBySchool.get(record.schoolId)||{programCount:0,terms:new Set<string>()};current.programCount+=1
  for(const raw of [...(record.subjectAreas||[]),...normalizeSearchTerm(record.officialName).split(' ')]){
    const term=normalizeSearchTerm(raw);if(term.length>1&&!searchStopWords.has(term))current.terms.add(term)
  }
  searchBySchool.set(record.schoolId,current)
}
rmSync(outputDir,{recursive:true,force:true});mkdirSync(outputDir,{recursive:true});mkdirSync(generatedDir,{recursive:true})
const schools:Record<string,{paths:string[];identities:number;costs:number;requirements:number;rankings:number;bytes:number}>={}
for(const [schoolId,data] of bySchool){
  const prefix=encodeURIComponent(schoolId);const whole=JSON.stringify(data);const paths:string[]=[];let bytes=0
  const write=(file:string,value:unknown)=>{const body=JSON.stringify(value);writeFileSync(resolve(outputDir,file),body);paths.push(`data/evidence/schools/${file}`);bytes=Math.max(bytes,Buffer.byteLength(body))}
  if(Buffer.byteLength(whole)<4_900_000)write(`${prefix}.json`,data)
  else for(const kind of ['identities','costs','requirements','rankings'] as const)write(`${prefix}.${kind}.json`,{[kind]:data[kind]})
  schools[schoolId]={paths,identities:data.identities.length,costs:data.costs.length,requirements:data.requirements.length,rankings:data.rankings.length,bytes}
}
type RankingRecord={publisher:string;dimension:string;editionYear:number;schoolId:string;checkedAt:string}
type RankingCoverage={publisher:string;status:string}
const rankingRecords=rankings.records as RankingRecord[]
const rankingCoverage=rankings.coverage as RankingCoverage[]
const publisherSummaries=['QS','THE','US News Global'].map(publisher=>{const records=rankingRecords.filter(record=>record.publisher===publisher&&record.dimension==='overall');const coverage=rankingCoverage.filter(record=>record.publisher===publisher);const currentEdition=Math.max(...records.map(record=>record.editionYear));return {publisher,records:records.length,institutions:new Set(records.map(record=>record.schoolId)).size,currentEdition,currentEditionInstitutions:new Set(records.filter(record=>record.editionYear===currentEdition).map(record=>record.schoolId)).size,completeFiveYearSeries:coverage.filter(record=>record.status==='complete').length,partialFiveYearSeries:coverage.filter(record=>record.status==='partial').length,checkedAt:records.map(record=>record.checkedAt).sort().at(-1)||rankings.checkedAt}})
const manifest={generatedAt:new Date().toISOString(),basePath:'data/evidence/schools',schools,totals:{identities:identities.records.length,costs:costs.records.length,requirements:requirements.records.length,rankings:rankings.records.length},identity:{generatedAt:identities.generatedAt,checkedAt:identities.checkedAt,methodology:identities.methodology,catalogs:identities.catalogs||[]},cost:{generatedAt:costs.generatedAt,checkedAt:costs.checkedAt,methodology:costs.methodology,coverage:costs.coverage||[]},requirement:{generatedAt:requirements.generatedAt,checkedAt:requirements.checkedAt,methodology:requirements.methodology,coverage:requirements.coverage||[]},ranking:{generatedAt:rankings.generatedAt,checkedAt:rankings.checkedAt,methodology:rankings.methodology,coverage:rankings.coverage||[],publisherSummaries}}
writeFileSync(resolve(generatedDir,'evidence-manifest.json'),JSON.stringify(manifest))
writeFileSync(resolve(generatedDir,'program-search-index.json'),JSON.stringify({generatedAt:manifest.generatedAt,schools:[...searchBySchool].map(([schoolId,value])=>({schoolId,programCount:value.programCount,terms:[...value.terms].sort()}))}))
writeFileSync(resolve(root,'public/data/evidence/manifest.json'),JSON.stringify(manifest))
console.log(`Generated ${Object.values(schools).reduce((sum,value)=>sum+value.paths.length,0)} adaptive school evidence shards; largest ${Math.max(...Object.values(schools).map(value=>value.bytes))/1048576} MiB.`)
