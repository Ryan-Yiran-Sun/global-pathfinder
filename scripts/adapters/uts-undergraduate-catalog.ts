import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ProgramCatalogCoverage, UndergraduateProgramIdentity } from '../../src/types'

type SearchResult={title:string;url:string;studyLevels?:Array<{name:string;code:string}>}
type SearchResponse={results?:SearchResult[];pagination?:{currentPage:number;pageSize:number;totalItems:number;totalPages:number}}
type Snapshot={generatedAt:string;checkedAt:string;methodology:string;records:UndergraduateProgramIdentity[];catalogs?:ProgramCatalogCoverage[];unresolved:Array<{schoolId:string;schoolName:string;reason:string;checkedAt?:string}>}

const schoolId='uts'
const catalogUrl='https://www.uts.edu.au/courses'
const endpoint='https://www.uts.edu.au/api/search/contentsearch'
const snapshotPath=resolve(process.cwd(),'src/data/program-identities.verified.json')
const checkedAt=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Hong_Kong',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())
const normalize=(value:string)=>value.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/&/g,'and').replace(/[^a-z0-9]+/g,' ').trim()
const slug=(value:string)=>normalize(value).replace(/\s+/g,'-').slice(0,105)
const canonicalUrl=(value:string)=>{const url=new URL(value);url.hash='';url.search='';return url.toString().replace(/\/$/,'')}
const degreeType=(name:string)=>/diploma/i.test(name)?'Bachelor degree with integrated diploma':/\bbachelor\b.*\bbachelor\b/i.test(name)?'Double bachelor degree':/honours/i.test(name)?'Bachelor degree with honours':'Bachelor degree'
const subjectAreas=(name:string)=>[...new Set(normalize(name).split(' ').filter(term=>term.length>3&&!['bachelor','honours','degree','with','diploma','practice'].includes(term)))].slice(0,14)

const search=async(page:number,pageSize:number)=>{
  const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json','User-Agent':'GlobalPathFinderCatalogMaintainer/1.0','Referer':catalogUrl},body:JSON.stringify({pageId:'1294',Group:'Courses',Page:page,pageSize,sortType:'',sortValue:'',Term:'',Filters:[]}),signal:AbortSignal.timeout(45_000)})
  if(!response.ok)throw new Error(`UTS search HTTP ${response.status}`)
  return response.json() as Promise<SearchResponse>
}

const main=async()=>{
  const pageSize=500
  const first=await search(1,pageSize)
  if(!first.pagination||!first.results)throw new Error('UTS search response omitted pagination or results.')
  const results=[...first.results]
  for(let page=2;page<=first.pagination.totalPages;page+=1){const next=await search(page,pageSize);results.push(...(next.results||[]))}
  const undergraduate=results.filter(record=>record.studyLevels?.some(level=>level.name==='Undergraduate'||level.code==='level1')&&/\bbachelor\b/i.test(record.title)&&record.url.startsWith('https://www.uts.edu.au/courses/'))
  const deduped=[...new Map(undergraduate.map(record=>[canonicalUrl(record.url),record])).values()]
  if(deduped.length<50)throw new Error(`Only ${deduped.length} UTS bachelor records found; refusing to replace the catalog.`)
  const records:UndergraduateProgramIdentity[]=deduped.map(record=>({id:`program-uts-${slug(record.title)}-${slug(record.url).slice(-25)}`,schoolId,officialName:record.title,degreeType:degreeType(record.title),subjectAreas:subjectAreas(record.title),programUrl:canonicalUrl(record.url),sourceUrl:catalogUrl,sourceName:'UTS official course search',checkedAt,status:'verified-identity',discoveryMethod:'official-api',confidence:.98,note:'Current bachelor-level identity returned by the official UTS course search with the Undergraduate study-level code. Recommendation fields require separate field-level verification.',canonicalProgramKey:canonicalUrl(record.url),catalogAcademicYear:'2026 current catalog',catalogSourceUrl:catalogUrl,campus:'Confirm on exact program page',teachingLanguage:['English'],attendanceMode:'unknown',deliveryMode:'unknown',currentStatus:'current'}))
  const snapshot=JSON.parse(await readFile(snapshotPath,'utf8')) as Snapshot
  snapshot.records=[...snapshot.records.filter(record=>record.schoolId!==schoolId),...records].sort((a,b)=>a.schoolId.localeCompare(b.schoolId)||a.officialName.localeCompare(b.officialName))
  const undergraduateResultCount=results.filter(record=>record.studyLevels?.some(level=>level.name==='Undergraduate'||level.code==='level1')).length
  const excludedUndergraduateCount=undergraduateResultCount-records.length
  snapshot.catalogs=[...(snapshot.catalogs||[]).filter(record=>record.schoolId!==schoolId),{schoolId,catalogUrl,catalogAcademicYear:'2026 current catalog',platform:'UTS official course search API',status:'complete',discoveredCount:undergraduateResultCount,verifiedCount:records.length,excludedCount:excludedUndergraduateCount,checkedAt,sourceUrls:[catalogUrl,endpoint],methodology:'The official UTS course-search endpoint was read across every reported page. The completeness denominator is the official Undergraduate study-level result set; current bachelor URLs were then canonicalized by exact program URL and the remaining undergraduate pathways were explicitly excluded.',note:`Official search returned ${first.pagination.totalItems} all-level courses across ${first.pagination.totalPages} page(s). Within its Undergraduate study-level result set, ${records.length} unique current bachelor-level course identities were retained and ${excludedUndergraduateCount} non-bachelor undergraduate pathways were explicitly excluded.`}]
  snapshot.unresolved=snapshot.unresolved.filter(record=>record.schoolId!==schoolId);snapshot.generatedAt=new Date().toISOString();snapshot.checkedAt=checkedAt;snapshot.methodology='Institution-level official undergraduate catalog ingestion with explicit complete/partial status. A single project page never counts as an institution catalog.'
  await writeFile(snapshotPath,`${JSON.stringify(snapshot,null,2)}\n`,'utf8')
  await writeFile(resolve(process.cwd(),'docs/uts-undergraduate-catalog-audit.json'),`${JSON.stringify({schoolId,checkedAt,endpoint,pagination:first.pagination,totalRawResults:results.length,undergraduateResultCount,verifiedBachelorPrograms:records.length,excludedUndergraduateResults:excludedUndergraduateCount,records:records.map(record=>({officialName:record.officialName,programUrl:record.programUrl}))},null,2)}\n`,'utf8')
  process.stdout.write(`UTS catalog complete: ${records.length} verified bachelor programs from ${undergraduateResultCount} undergraduate results (${results.length} all-level records scanned).\n`)
}

await main()
