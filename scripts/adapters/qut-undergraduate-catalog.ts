import { readdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ProgramCatalogCoverage, UndergraduateProgramIdentity } from '../../src/types'

type Snapshot={generatedAt:string;checkedAt:string;methodology:string;records:UndergraduateProgramIdentity[];catalogs?:ProgramCatalogCoverage[];unresolved:Array<{schoolId:string;schoolName:string;reason:string;checkedAt?:string}>}
const snapshotPath=resolve(process.cwd(),'src/data/program-identities.verified.json')
const schoolId='qut'
const rootCatalog='https://www.qut.edu.au/study/undergraduate'
const checkedAt=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Hong_Kong',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())
const expectedAreas=['architecture-and-built-environment','arts','business','communication','creative-arts','design','engineering','health','information-technology-and-games','justice','law','mathematics-and-data-science','science','teaching']
const decode=(value:string)=>value.replace(/&amp;/g,'&').replace(/&#0*39;|&#x0*27;/gi,"'").replace(/&quot;/g,'"')
const normalize=(value:string)=>decode(value).normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/&/g,'and').replace(/[^a-z0-9]+/g,' ').trim()
const slug=(value:string)=>normalize(value).replace(/\s+/g,'-').slice(0,105)
const canonicalUrl=(value:string)=>{const url=new URL(value);url.hash='';url.search='';return url.toString().replace(/\/$/,'')}
const fetchOfficialText=async(url:string)=>{
  const response=await fetch(`https://r.jina.ai/${url}`,{headers:{'User-Agent':'GlobalPathFinderCatalogMaintainer/1.0'},signal:AbortSignal.timeout(45_000)})
  if(!response.ok) throw new Error(`${url}: HTTP ${response.status}`)
  return response.text()
}
const links=(markdown:string)=>[...markdown.matchAll(/\[([^\]]{2,220})\]\((https:\/\/www\.qut\.edu\.au\/courses\/[^)\s#?]+)[^)]*\)/g)].map(match=>({name:decode(match[1].replace(/\s+/g,' ').trim()),url:canonicalUrl(match[2])}))
const validBachelorLink=(record:{name:string;url:string})=>/\bbachelor\b/i.test(`${record.name} ${record.url}`)&&!/(graduate|postgraduate|master|certificate|diploma|university-preparation|honorary)/i.test(record.url)
const titleFromPage=(markdown:string)=>decode(markdown.match(/^Title:\s*(.+)$/mi)?.[1]?.trim()||markdown.match(/^#\s+(.+)$/m)?.[1]?.trim()||'')
const degreeType=(name:string)=>name.includes('/')?'Double bachelor degree':name.match(/Bachelor of [A-Za-z &]+/)?.[0]||'Undergraduate bachelor degree'
const subjectAreas=(name:string)=>[...new Set(normalize(name).split(' ').filter(term=>term.length>3&&!['bachelor','honours','degree','with','double'].includes(term)))].slice(0,14)

const identityFromPage=(officialName:string,programUrl:string,sourceUrl=rootCatalog):UndergraduateProgramIdentity=>{
  const canonicalProgramKey=canonicalUrl(programUrl)
  return {id:`program-qut-${slug(officialName)}-${slug(canonicalProgramKey).slice(-25)}`,schoolId,officialName,degreeType:degreeType(officialName),subjectAreas:subjectAreas(officialName),programUrl,sourceUrl,sourceName:'QUT official undergraduate study-area catalog',checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.97,note:'Current bachelor-level identity reconciled from the QUT undergraduate catalog to its exact official course page. Recommendation fields require separate field-level verification.',canonicalProgramKey,catalogAcademicYear:'2026–27 current catalog',catalogSourceUrl:rootCatalog,campus:'Confirm on exact program page',teachingLanguage:['English'],attendanceMode:'unknown',deliveryMode:'unknown',currentStatus:'current'}
}

const retryFailedOnly=async(retryDirectory:string)=>{
  const auditPath=resolve(process.cwd(),'docs/qut-undergraduate-catalog-audit.json')
  const audit=JSON.parse(await readFile(auditPath,'utf8')) as {schoolId:string;areas:string[];failures:string[];discoveredCount:number;verifiedCount:number;excluded:Array<{url:string;reason:string}>}
  const failedUrls=new Set(audit.excluded.filter(item=>/HTTP|Timeout|fetch/i.test(item.reason)).map(item=>canonicalUrl(item.url)))
  if(!failedUrls.size) throw new Error('QUT audit has no transient exact-page failures to retry.')
  const recovered=new Map<string,UndergraduateProgramIdentity>()
  for(const filename of await readdir(retryDirectory)){
    if(!/^qut-retry-.*\.md$/i.test(filename)) continue
    const page=await readFile(resolve(retryDirectory,filename),'utf8')
    const programUrl=page.match(/^URL Source:\s*(https:\/\/www\.qut\.edu\.au\/courses\/\S+)$/mi)?.[1]
    const officialName=titleFromPage(page)
    if(!programUrl||!failedUrls.has(canonicalUrl(programUrl))) continue
    if(!/^Bachelor\b/i.test(officialName)) throw new Error(`${filename}: official title is not a bachelor award: ${officialName}`)
    if(!page.match(/\b(overview|course|study|duration|entry)\b/i)) throw new Error(`${filename}: page does not contain enough official course evidence.`)
    recovered.set(canonicalUrl(programUrl),identityFromPage(officialName,canonicalUrl(programUrl)))
  }
  const missing=[...failedUrls].filter(url=>!recovered.has(url))
  if(missing.length) throw new Error(`Only ${recovered.size}/${failedUrls.size} failed QUT pages were recovered; missing: ${missing.join(', ')}`)

  const snapshot=JSON.parse(await readFile(snapshotPath,'utf8')) as Snapshot
  const existing=snapshot.records.filter(record=>record.schoolId===schoolId)
  const merged=new Map(existing.map(record=>[canonicalUrl(record.programUrl),record]))
  for(const [url,record] of recovered) merged.set(url,record)
  const stillExcluded=audit.excluded.filter(item=>!recovered.has(canonicalUrl(item.url)))
  const verifiedCount=merged.size
  const excludedCount=stillExcluded.length
  const complete=audit.failures.length===0&&verifiedCount+excludedCount===audit.discoveredCount
  if(!complete) throw new Error(`QUT catalog invariant failed: ${audit.discoveredCount} discovered != ${verifiedCount} verified + ${excludedCount} excluded.`)

  snapshot.records=[...snapshot.records.filter(record=>record.schoolId!==schoolId),...merged.values()].sort((a,b)=>a.schoolId.localeCompare(b.schoolId)||a.officialName.localeCompare(b.officialName))
  snapshot.catalogs=[...(snapshot.catalogs||[]).filter(record=>record.schoolId!==schoolId),{schoolId,catalogUrl:rootCatalog,catalogAcademicYear:'2026–27 current catalog',platform:'QUT official undergraduate study-area catalog',status:'complete',discoveredCount:audit.discoveredCount,verifiedCount,excludedCount,checkedAt,sourceUrls:[rootCatalog,...expectedAreas.map(area=>`${rootCatalog}/${area}`)],methodology:'Every QUT undergraduate study area was traversed. Bachelor links were deduplicated by canonical official URL and every exact course page was validated; transient failures were resumed without rereading successful pages.',note:`All ${audit.discoveredCount} bachelor and double-degree URLs exposed by the ${expectedAreas.length} QUT undergraduate study areas were reconciled to current exact official course pages.`}]
  snapshot.unresolved=snapshot.unresolved.filter(record=>record.schoolId!==schoolId)
  snapshot.generatedAt=new Date().toISOString();snapshot.checkedAt=checkedAt
  await writeFile(snapshotPath,`${JSON.stringify(snapshot,null,2)}\n`,'utf8')
  await writeFile(auditPath,`${JSON.stringify({...audit,checkedAt,status:'complete',verifiedCount,excluded:stillExcluded,retry:{mode:'failed-only',recoveredCount:recovered.size,source:'read-only render of the same exact official QUT course URLs'}},null,2)}\n`,'utf8')
  process.stdout.write(`QUT catalog complete: ${verifiedCount}/${audit.discoveredCount} verified exact programs; retried only ${recovered.size} prior failures.\n`)
}

const main=async()=>{
  const retryOnly=process.argv.includes('--retry-only')
  const retryDirectory=process.argv.find(argument=>argument.startsWith('--retry-dir='))?.slice('--retry-dir='.length)||'/tmp'
  if(retryOnly){await retryFailedOnly(retryDirectory);return}
  const discovered=new Map<string,{name:string;url:string;area:string}>()
  const failures:string[]=[]
  let completed=0
  const cursor={value:0}
  const areaWorker=async()=>{while(cursor.value<expectedAreas.length){const area=expectedAreas[cursor.value++];const url=`${rootCatalog}/${area}`;try{const page=await fetchOfficialText(url);const candidates=links(page).filter(validBachelorLink);for(const candidate of candidates)discovered.set(canonicalUrl(candidate.url),{...candidate,area});process.stdout.write(`[area ${++completed}/${expectedAreas.length}] ${area}: ${candidates.length} bachelor links\n`)}catch(error){failures.push(`${area}: ${String(error)}`);process.stdout.write(`[area ${++completed}/${expectedAreas.length}] ${area}: failed\n`)}}}
  await Promise.all(Array.from({length:4},()=>areaWorker()))
  if(discovered.size<25) throw new Error(`Only ${discovered.size} bachelor links were discovered; refusing to replace the catalog.`)
  const candidateList=[...discovered.values()]
  const verified:UndergraduateProgramIdentity[]=[]
  const excluded:Array<{url:string;reason:string}>=[]
  const verifyCursor={value:0}
  const verifyWorker=async()=>{while(verifyCursor.value<candidateList.length){const record=candidateList[verifyCursor.value++];try{const page=await fetchOfficialText(record.url);const title=titleFromPage(page);const officialName=/\bbachelor\b/i.test(title)&&title.length<220?title:record.name;if(!/\bbachelor\b/i.test(`${officialName} ${page.slice(0,12000)}`)){excluded.push({url:record.url,reason:'No current bachelor award evidence on the official course page.'});continue}verified.push(identityFromPage(officialName,record.url,`${rootCatalog}/${record.area}`));if(verified.length%10===0)process.stdout.write(`[verify] ${verified.length}/${candidateList.length} current program pages\n`)}catch(error){excluded.push({url:record.url,reason:String(error)})}}}
  await Promise.all(Array.from({length:6},()=>verifyWorker()))
  if(verified.length<25) throw new Error(`Only ${verified.length} exact pages passed verification; refusing to replace the catalog.`)
  const snapshot=JSON.parse(await readFile(snapshotPath,'utf8')) as Snapshot
  snapshot.records=[...snapshot.records.filter(record=>record.schoolId!==schoolId),...verified].sort((a,b)=>a.schoolId.localeCompare(b.schoolId)||a.officialName.localeCompare(b.officialName))
  const status:ProgramCatalogCoverage['status']=failures.length||excluded.some(item=>/HTTP|Timeout|fetch/i.test(item.reason))?'partial':'complete'
  snapshot.catalogs=[...(snapshot.catalogs||[]).filter(record=>record.schoolId!==schoolId),{schoolId,catalogUrl:rootCatalog,catalogAcademicYear:'2026–27 current catalog',platform:'QUT official undergraduate study-area catalog',status,discoveredCount:discovered.size,verifiedCount:verified.length,excludedCount:excluded.length,checkedAt,sourceUrls:[rootCatalog,...expectedAreas.map(area=>`${rootCatalog}/${area}`)],methodology:'Every undergraduate study area listed by QUT was traversed. Bachelor links were deduplicated by canonical official URL and re-read on the exact course page before import.',note:status==='complete'?`All ${expectedAreas.length} listed QUT undergraduate study areas were reconciled; ${verified.length} current bachelor and double-degree pages passed validation.`:`${verified.length} pages passed, but the catalog remains partial because ${failures.length} study-area reads or ${excluded.length} exact-page checks require another pass.`}]
  snapshot.unresolved=snapshot.unresolved.filter(record=>record.schoolId!==schoolId);snapshot.generatedAt=new Date().toISOString();snapshot.checkedAt=checkedAt;snapshot.methodology='Institution-level official undergraduate catalog ingestion with explicit complete/partial status. A single project page never counts as an institution catalog.'
  await writeFile(snapshotPath,`${JSON.stringify(snapshot,null,2)}\n`,'utf8')
  await writeFile(resolve(process.cwd(),'docs/qut-undergraduate-catalog-audit.json'),`${JSON.stringify({schoolId,checkedAt,status,areas:expectedAreas,failures,discoveredCount:discovered.size,verifiedCount:verified.length,excluded},null,2)}\n`,'utf8')
  process.stdout.write(`QUT catalog ${status}: ${verified.length} verified programs, ${excluded.length} exclusions.\n`)
}
await main()
