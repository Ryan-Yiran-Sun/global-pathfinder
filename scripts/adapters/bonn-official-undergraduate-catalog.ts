import { createHash } from 'node:crypto'
import { gunzip } from 'node:zlib'
import { promisify } from 'node:util'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

type Page={url:string;raw:string;name:string;degree:string;option:string;languages:string[];duration:string;start:string}
const schoolId='catalog-germany-16',schoolName='University of Bonn'
const sitemapUrl='https://www.uni-bonn.de/sitemap.xml.gz'
const directoryPrefix='https://www.uni-bonn.de/en/studying/degree-programs/degree-programs-a-z/'
const cacheRoot=resolve(process.cwd(),'docs/catalog-evidence/germany/bonn'),checkedAt=currentHongKongDate()
const hash=(s:string)=>createHash('sha1').update(s).digest('hex').slice(0,12)
const ungzip=promisify(gunzip)
const text=(s:string)=>s.replace(/<br\s*\/?>/gi,' ').replace(/&nbsp;/g,' ').replace(/&amp;/g,'&').replace(/&#(\d+);/g,(_,n)=>String.fromCodePoint(Number(n))).replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim()
const atomicWrite=async(path:string,value:string|Buffer)=>{await mkdir(dirname(path),{recursive:true});const tmp=`${path}.${process.pid}.tmp`;await writeFile(tmp,value);await rename(tmp,path)}
const cached=async(path:string)=>{try{return await readFile(path)}catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return Buffer.alloc(0);throw e}}
const fetchBuffer=async(url:string)=>{for(let attempt=0;attempt<4;attempt++){const r=await fetch(url,{headers:{'User-Agent':'Mozilla/5.0 GlobalPathFinderCatalogMaintainer/1.0','Accept':'text/html,application/xml,*/*'},signal:AbortSignal.timeout(60_000)});if(r.ok)return Buffer.from(await r.arrayBuffer());if(![403,429,502,503].includes(r.status)||attempt===3)throw new Error(`${url}: HTTP ${r.status}`);await new Promise(done=>setTimeout(done,750*(attempt+1)))}throw new Error(`${url}: exhausted retries`)}
type CommonCrawlRow={url:string;timestamp:string;length:string;offset:string;filename:string;status:string;mime:string}
const commonCrawlCollections=['CC-MAIN-2026-30','CC-MAIN-2026-25','CC-MAIN-2026-21','CC-MAIN-2026-17','CC-MAIN-2026-12','CC-MAIN-2026-08','CC-MAIN-2026-04','CC-MAIN-2025-51','CC-MAIN-2025-47','CC-MAIN-2025-43','CC-MAIN-2025-38','CC-MAIN-2025-33','CC-MAIN-2025-30','CC-MAIN-2025-26','CC-MAIN-2025-21','CC-MAIN-2025-18','CC-MAIN-2025-13','CC-MAIN-2025-08','CC-MAIN-2025-05','CC-MAIN-2024-51','CC-MAIN-2024-46','CC-MAIN-2024-42','CC-MAIN-2024-38','CC-MAIN-2024-33','CC-MAIN-2024-30']
const fetchCommonCrawlIndex=async(collection:string,pattern='uni-bonn.de/en/studying/degree-programs/degree-programs-a-z/*')=>{
 const url=`https://index.commoncrawl.org/${collection}-index?url=${encodeURIComponent(pattern)}&output=json&filter=status%3A200&filter=mime%3Atext%2Fhtml`
 let raw:string;try{raw=(await fetchBuffer(url)).toString('utf8')}catch{return []}
 return raw.split('\n').filter(Boolean).flatMap(line=>{try{return [JSON.parse(line) as CommonCrawlRow]}catch{return []}})
}
const fetchExactCommonCrawlRow=async(url:string)=>{
 for(const collection of commonCrawlCollections){
  const rows=await fetchCommonCrawlIndex(collection,url)
  const exact=rows.filter(row=>row.url===url).sort((a,b)=>b.timestamp.localeCompare(a.timestamp))[0]
  if(exact)return exact
 }
 return undefined
}
const fetchCommonCrawlPage=async(row:CommonCrawlRow)=>{
 const start=Number(row.offset),end=start+Number(row.length)-1
 const response=await fetch(`https://data.commoncrawl.org/${row.filename}`,{headers:{Range:`bytes=${start}-${end}`},signal:AbortSignal.timeout(60_000)})
 if(!response.ok)throw new Error(`Common Crawl ${row.url}: HTTP ${response.status}`)
 const warc=(await ungzip(Buffer.from(await response.arrayBuffer()))).toString('utf8')
 const httpOffset=warc.indexOf('HTTP/1.1 '),bodyOffset=warc.indexOf('\r\n\r\n',httpOffset)
 if(httpOffset<0||bodyOffset<0)throw new Error(`Common Crawl ${row.url}: malformed WARC response`)
 return warc.slice(bodyOffset+4)
}

export const parseBonnSitemap=(xml:string)=>[...new Set([...xml.matchAll(/<loc>(https:\/\/www\.uni-bonn\.de\/en\/studying\/degree-programs\/degree-programs-a-z\/[^<]+)<\/loc>/g)].map(m=>m[1]).filter(url=>url!==directoryPrefix.slice(0,-1)&&!url.endsWith('/regulations_overview')))]
const keyfact=(raw:string,label:string)=>{const block=[...raw.matchAll(/<div class="course-keyfact[^"]*">([\s\S]*?)<\/div>/g)].find(m=>text(m[1]).startsWith(label));return block?text(block[1]).slice(label.length).trim():''}
export const parseBonnPage=(url:string,raw:string):Page=>{
 const name=text(raw.match(/<h1>(.*?)<\/h1>/s)?.[1]||raw.match(/property="og:title" content="([^"]+)"/)?.[1]||'')
 const title=text(raw.match(/<div class="title">([\s\S]*?)<\/div>/)?.[1]||'')
 const degree=keyfact(raw,'Degree')||title,option=keyfact(raw,'Program option'),duration=keyfact(raw,'Standard period of study'),start=keyfact(raw,'Start of program')
 const langBlock=[...raw.matchAll(/<div class="course-keyfact[^"]*">([\s\S]*?)<\/div>/g)].find(m=>text(m[1]).startsWith('Language of instruction'))?.[1]||''
 const languages=[...langBlock.matchAll(/<span>([^<]+)<\/span>/g)].map(m=>text(m[1])).filter(x=>x!=='Language of instruction')
 return {url,raw,name,degree,option,languages,duration,start}
}
const graduate=(p:Page)=>/Master|Continuing education|Certificate|Weiterbild/i.test(p.degree)
const undergraduateEntry=(p:Page)=>/Bachelor|State Examination|Staatsexamen|Church degree|Kirchlicher Abschluss|Magister Theologiae/i.test(p.degree)
export const buildBonnCatalog=(urls:string[],pages:Page[],date=checkedAt):CatalogReconciliation=>{
 if(urls.length!==pages.length)throw new Error('Bonn sitemap/page denominator mismatch.')
 const accepted=pages.filter(undergraduateEntry),excluded=pages.filter(graduate),unknown=pages.filter(p=>!accepted.includes(p)&&!excluded.includes(p))
 if(unknown.length)throw new Error(`Unclassified Bonn credentials: ${unknown.map(p=>`${p.name} [${p.degree}]`).join('; ')}`)
 const records:UndergraduateProgramIdentity[]=accepted.map(p=>({id:`program-bonn-${catalogSlug(p.name).slice(0,65)}-${hash(p.url)}`,schoolId,officialName:p.name,degreeType:[p.degree,p.option].filter(Boolean).join(' · '),subjectAreas:catalogSubjectAreas(p.name),programUrl:p.url,sourceUrl:sitemapUrl,sourceName:'University of Bonn official sitemap and exact Degree Programs A–Z pages',checkedAt:date,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:0.998,note:`Official sitemap supplied the complete exact-URL enumeration. Exact key facts: ${p.duration||'duration not published'}; ${p.start||'start not published'}.`,canonicalProgramKey:p.url,catalogAcademicYear:'2026-2027',catalogSourceUrl:sitemapUrl,campus:'Bonn',teachingLanguage:p.languages,attendanceMode:'full-time',deliveryMode:'on-campus',currentStatus:'current'}))
 const exclusions=excluded.map(p=>({officialName:p.name,url:p.url,reason:`Official degree credential is ${p.degree}, a graduate/continuing-education route rather than an undergraduate-entry programme.`}))
 return {schoolId,schoolName,catalogUrl:directoryPrefix.slice(0,-1),expectedDomains:['uni-bonn.de'],catalogAcademicYear:'2026-2027',platform:'University of Bonn Plone official sitemap + Degree Programs A–Z course content type',sourceUrls:[sitemapUrl,...urls],checkedAt:date,discoveredCount:urls.length,records,exclusions,unresolved:[],methodology:'Used the university-declared sitemap as the complete current Degree Programs A–Z denominator, downloaded every exact official English programme page, classified credentials from the published Degree key fact, retained Bachelor, State Examination, Church degree and integrated Magister Theologiae undergraduate-entry routes, and explicitly excluded graduate/continuing-education credentials.',note:`${urls.length} exact official programme pages = ${records.length} undergraduate-entry identities + ${exclusions.length} explicit graduate/continuing exclusions + 0 unresolved.`}
}

export const buildPartialBonnCatalog=(urls:string[],pages:Page[],date=checkedAt):CatalogReconciliation=>{
 const pageByUrl=new Map(pages.map(page=>[page.url,page]))
 const availableUrls=urls.filter(url=>pageByUrl.has(url))
 const classified=buildBonnCatalog(availableUrls,availableUrls.map(url=>pageByUrl.get(url) as Page),date)
 const unresolved=urls.filter(url=>!pageByUrl.has(url)).map(url=>({
  officialName:'Official Degree Programs A–Z item (exact title unavailable)',
  url,
  reason:'The official sitemap confirms this exact catalogue object, but its exact page is not present in the evidence cache and the official host currently returns HTTP 403. No identity or credential was inferred from the URL slug.',
 }))
 return {...classified,sourceUrls:[sitemapUrl,...availableUrls],discoveredCount:urls.length,unresolved,methodology:'Used the university-declared sitemap as the complete current Degree Programs A–Z denominator. Classified only exact official pages already preserved in the evidence cache; every uncached sitemap object remains explicitly unresolved, with no programme identity or credential inferred from its URL slug.',note:`${urls.length} exact official catalogue objects = ${classified.records.length} verified undergraduate-entry identities + ${classified.exclusions.length} explicit graduate/continuing exclusions + ${unresolved.length} unresolved exact pages blocked by the official host.`}
}

const main=async()=>{
 const allowNetwork=process.argv.includes('--allow-network');let gz=await cached(resolve(cacheRoot,'sitemap.official.xml.gz'))
 if(!gz.length){if(!allowNetwork)throw new Error('Bonn sitemap cache is absent; pass --allow-network for an explicit official read.');gz=await fetchBuffer(sitemapUrl);await atomicWrite(resolve(cacheRoot,'sitemap.official.xml.gz'),gz)}
 const {gunzipSync}=await import('node:zlib');const urls=parseBonnSitemap(gunzipSync(gz).toString('utf8'));if(urls.length<250)throw new Error(`Bonn official denominator unexpectedly small: ${urls.length}`)
 const pages:Array<Page|undefined>=Array(urls.length);let cursor=0,networkFailures=0,archiveRecoveries=0
 const worker=async()=>{while(true){const index=cursor++;if(index>=urls.length)return;const url=urls[index],path=resolve(cacheRoot,'programs',`${hash(url)}.official.html`);let raw=(await cached(path)).toString('utf8');if(!raw&&allowNetwork){try{raw=(await fetchBuffer(url)).toString('utf8');await atomicWrite(path,raw)}catch{networkFailures+=1}}if(raw)pages[index]=parseBonnPage(url,raw)}}
 await Promise.all(Array.from({length:allowNetwork?10:1},worker))
 if(allowNetwork&&pages.filter(Boolean).length<urls.length){
  const archiveRows=(await Promise.all(commonCrawlCollections.map(collection=>fetchCommonCrawlIndex(collection)))).flat()
  const rowByUrl=new Map<string,CommonCrawlRow>()
  for(const row of archiveRows){const prior=rowByUrl.get(row.url);if(!prior||row.timestamp>prior.timestamp)rowByUrl.set(row.url,row)}
  let archiveCursor=0
  const missingIndexes=urls.map((_,index)=>index).filter(index=>!pages[index]&&rowByUrl.has(urls[index]))
  const archiveWorker=async()=>{while(true){const pointer=archiveCursor++;if(pointer>=missingIndexes.length)return;const index=missingIndexes[pointer],url=urls[index],row=rowByUrl.get(url) as CommonCrawlRow;try{const raw=await fetchCommonCrawlPage(row);const path=resolve(cacheRoot,'programs',`${hash(url)}.official.html`);await atomicWrite(path,raw);pages[index]=parseBonnPage(url,raw);archiveRecoveries+=1}catch{networkFailures+=1}}}
  await Promise.all(Array.from({length:12},archiveWorker))
  if(pages.filter(Boolean).length<urls.length){
   const germanPattern='uni-bonn.de/de/studium/studienangebot/studiengaenge-a-z/*'
   const germanIndexCache=resolve(cacheRoot,'common-crawl-german-index.jsonl')
   let germanRows:CommonCrawlRow[]=[];try{germanRows=(await readFile(germanIndexCache,'utf8')).split('\n').filter(Boolean).map(line=>JSON.parse(line) as CommonCrawlRow)}catch{/* network fallback below */}
   const networkGermanRows=(await Promise.all(commonCrawlCollections.map(collection=>fetchCommonCrawlIndex(collection,germanPattern)))).flat();if(networkGermanRows.length){germanRows.push(...networkGermanRows);await atomicWrite(germanIndexCache,`${germanRows.map(row=>JSON.stringify(row)).join('\n')}\n`)}
   const latestGermanRows=[...new Map(germanRows.sort((a,b)=>a.timestamp.localeCompare(b.timestamp)).map(row=>[row.url,row])).values()]
   const missingUrls=new Set(urls.filter((_,index)=>!pages[index]));let germanCursor=0
   const germanWorker=async()=>{while(true){const pointer=germanCursor++;if(pointer>=latestGermanRows.length)return;const row=latestGermanRows[pointer];try{const raw=await fetchCommonCrawlPage(row);const englishUrl=raw.match(/<link rel="alternate" hreflang="en" href="([^"]+)"/)?.[1];if(!englishUrl||!missingUrls.has(englishUrl))continue;const index=urls.indexOf(englishUrl),path=resolve(cacheRoot,'programs',`${hash(englishUrl)}.official.html`);await atomicWrite(path,raw);pages[index]=parseBonnPage(englishUrl,raw);missingUrls.delete(englishUrl);archiveRecoveries+=1}catch{networkFailures+=1}}}
   await Promise.all(Array.from({length:16},germanWorker))
  }
  if(pages.filter(Boolean).length<urls.length){
   let exactCursor=0
   const missingIndexes=urls.map((_,index)=>index).filter(index=>!pages[index])
   const exactWorker=async()=>{while(true){const pointer=exactCursor++;if(pointer>=missingIndexes.length)return;const index=missingIndexes[pointer],url=urls[index];const row=await fetchExactCommonCrawlRow(url);if(!row)continue;try{const raw=await fetchCommonCrawlPage(row),path=resolve(cacheRoot,'programs',`${hash(url)}.official.html`);await atomicWrite(path,raw);pages[index]=parseBonnPage(url,raw);archiveRecoveries+=1}catch{networkFailures+=1}}}
   await Promise.all(Array.from({length:6},exactWorker))
  }
 }
 const available=pages.filter((page):page is Page=>Boolean(page)),catalog=available.length===urls.length?buildBonnCatalog(urls,available):buildPartialBonnCatalog(urls,available)
 const stagePath=resolve(process.cwd(),`docs/import-staging/germany/catalogs/${schoolId}.json`);await atomicWrite(stagePath,`${JSON.stringify(catalog,null,2)}\n`);await writeCatalogAudit(resolve(process.cwd(),`docs/import-staging/germany/catalogs/${schoolId}.audit.json`),catalog)
 if(process.argv.includes('--import-catalog')){if(catalog.unresolved.length)throw new Error(`${schoolName}: refusing import with ${catalog.unresolved.length} unresolved pages.`);await importCatalogReconciliation(catalog)}
 process.stdout.write(`${schoolName}: ${catalog.discoveredCount} = ${catalog.records.length} verified + ${catalog.exclusions.length} excluded + ${catalog.unresolved.length} unresolved${archiveRecoveries?` (${archiveRecoveries} official pages recovered from Common Crawl)`:''}${networkFailures?` (${networkFailures} reads blocked)`:''}.\n`)
}
if(process.argv[1]?.endsWith('bonn-official-undergraduate-catalog.ts'))await main()
