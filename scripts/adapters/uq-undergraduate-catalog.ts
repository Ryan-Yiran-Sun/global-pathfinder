import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ProgramCatalogCoverage, UndergraduateProgramIdentity } from '../../src/types'

type Snapshot={generatedAt:string;checkedAt:string;methodology:string;records:UndergraduateProgramIdentity[];catalogs?:ProgramCatalogCoverage[];unresolved:Array<{schoolId:string;schoolName:string;reason:string;checkedAt?:string}>}
type Card={officialName:string;programUrl:string;campus?:string}

const schoolId='catalog-australia-2'
const rootCatalog='https://study.uq.edu.au/study-options/programs'
const query='search=&studentType=international&type=program&year=2027&level%5BUndergraduate%5D=Undergraduate'
const snapshotPath=resolve(process.cwd(),'src/data/program-identities.verified.json')
const auditPath=resolve(process.cwd(),'docs/uq-undergraduate-catalog-audit.json')
const checkedAt=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Hong_Kong',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())
const decode=(value:string)=>value.replace(/&amp;/g,'&').replace(/&#0*39;|&#x0*27;/gi,"'").replace(/&quot;/g,'"').replace(/&nbsp;/g,' ')
const clean=(value:string)=>decode(value.replace(/<[^>]+>/g,' ')).replace(/\s+/g,' ').trim()
const normalize=(value:string)=>value.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/&/g,'and').replace(/[^a-z0-9]+/g,' ').trim()
const slug=(value:string)=>normalize(value).replace(/\s+/g,'-').slice(0,100)
const subjectAreas=(name:string)=>[...new Set(normalize(name).split(' ').filter(term=>term.length>2&&!['bachelor','bachelors','honours','degree','with','and','the','diploma'].includes(term)))].slice(0,16)
const pageUrl=(page:number)=>`${rootCatalog}?${query}${page?`&page=${page}`:''}`
const parseTotal=(html:string)=>Number(html.match(/of\s*<span class="counter">\s*(\d+)\s*<\/span>\s*results/i)?.[1]||0)
const parseCards=(html:string):Card[]=>[...html.matchAll(/<div about="(\/study-options\/programs\/[^"?#]+)"[\s\S]*?<h3 class="card__title">([\s\S]*?)<\/h3>[\s\S]*?<div class="card__actions">([\s\S]*?)<\/div>\s*<\/div>\s*<\/div>\s*<\/div>/g)].map(match=>({programUrl:`https://study.uq.edu.au${match[1]}`,officialName:clean(match[2]),campus:clean(match[3]).match(/^(.+?)(?:\d+(?:\.\d+)?\s+Years|$)/i)?.[1]?.trim()}))
const fetchPage=async(url:string)=>{const response=await fetch(url,{headers:{'User-Agent':'GlobalPathFinderCatalogMaintainer/1.0'},signal:AbortSignal.timeout(60_000)});if(!response.ok)throw new Error(`${url}: HTTP ${response.status}`);return response.text()}
const readPages=async()=>{
  const inputDir=process.argv.find(argument=>argument.startsWith('--input-dir='))?.slice('--input-dir='.length)
  const first=inputDir?await readFile(resolve(inputDir,'uq-undergraduate-filtered.html'),'utf8'):await fetchPage(pageUrl(0))
  const total=parseTotal(first)
  if(!total) throw new Error('UQ official result total was not found; refusing to import.')
  const pageCount=Math.ceil(total/30)
  const pages=[first]
  for(let page=1;page<pageCount;page++) pages.push(inputDir?await readFile(resolve(inputDir,`uq-undergraduate-${page}.html`),'utf8'):await fetchPage(pageUrl(page)))
  return {total,pages}
}

const main=async()=>{
  const snapshot=JSON.parse(await readFile(snapshotPath,'utf8')) as Snapshot
  const prior=snapshot.catalogs?.find(record=>record.schoolId===schoolId)
  if(prior?.status==='complete'&&!process.argv.includes('--refresh')&&!process.argv.some(argument=>argument.startsWith('--input-dir='))){process.stdout.write(`UQ catalog already complete (${prior.verifiedCount}/${prior.discoveredCount}); skipped. Use --refresh to reconcile a new catalog year.\n`);return}
  const {total,pages}=await readPages()
  if(pages.some(page=>parseTotal(page)!==total)) throw new Error('UQ page totals disagree; refusing to replace the catalog.')
  const cards=pages.flatMap(parseCards)
  const byUrl=new Map(cards.map(card=>[card.programUrl,card]))
  if(cards.length!==total||byUrl.size!==total) throw new Error(`UQ invariant failed: official total=${total}, cards=${cards.length}, unique URLs=${byUrl.size}.`)
  const records=[...byUrl.values()].map((card,index):UndergraduateProgramIdentity=>({id:`program-uq-${slug(card.officialName)}-${String(index+1).padStart(3,'0')}`,schoolId,officialName:card.officialName,degreeType:card.officialName.startsWith('Bachelors of')?'Double bachelor degree':card.officialName.match(/^Bachelor of [^(/]+/)?.[0]?.trim()||'Undergraduate bachelor degree',subjectAreas:subjectAreas(card.officialName),programUrl:card.programUrl,sourceUrl:rootCatalog,sourceName:'University of Queensland official undergraduate program finder',checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.98,note:'Exact 2027 international undergraduate program identity reconciled against the complete filtered UQ program finder. Requirements, fees and deadlines require field-level verification on the linked page.',canonicalProgramKey:card.programUrl,catalogAcademicYear:'2027',catalogSourceUrl:pageUrl(0),campus:card.campus,teachingLanguage:['English'],attendanceMode:'full-time',deliveryMode:'on-campus',currentStatus:'future'}))
  snapshot.records=[...snapshot.records.filter(record=>record.schoolId!==schoolId),...records].sort((a,b)=>a.schoolId.localeCompare(b.schoolId)||a.officialName.localeCompare(b.officialName))
  const coverage:ProgramCatalogCoverage={schoolId,catalogUrl:pageUrl(0),catalogAcademicYear:'2027',platform:'UQ Drupal Views program finder',status:'complete',discoveredCount:total,verifiedCount:records.length,excludedCount:0,checkedAt,sourceUrls:pages.map((_,page)=>pageUrl(page)),methodology:'Applied the official Undergraduate level, International student, Program and 2027 filters; traversed every result page; extracted exact award names and canonical program URLs from all official cards; reconciled the visible official total.',note:`All ${total} results in the official filtered 2027 international undergraduate program catalog were reconciled across ${pages.length} pages.`}
  snapshot.catalogs=[...(snapshot.catalogs||[]).filter(record=>record.schoolId!==schoolId),coverage]
  snapshot.unresolved=snapshot.unresolved.filter(record=>record.schoolId!==schoolId);snapshot.generatedAt=new Date().toISOString();snapshot.checkedAt=checkedAt;snapshot.methodology='Institution-level official undergraduate catalog ingestion with explicit complete/partial status. A complete catalog must reconcile the official total to verified records plus explicit exclusions.'
  await writeFile(snapshotPath,`${JSON.stringify(snapshot,null,2)}\n`,'utf8')
  await writeFile(auditPath,`${JSON.stringify({...coverage,pageCount:pages.length,uniqueProgramUrls:byUrl.size,filter:{studentType:'international',type:'program',level:'Undergraduate',year:'2027'}},null,2)}\n`,'utf8')
  process.stdout.write(`UQ catalog complete: ${records.length}/${total} exact undergraduate programs across ${pages.length} official pages.\n`)
}

await main()
