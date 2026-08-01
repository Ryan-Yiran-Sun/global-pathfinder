import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

const schoolId='catalog-united-kingdom-10',schoolName='University of Bath'
const sitemapUrl='https://www.bath.ac.uk/sitemap.xml',catalogUrl='https://www.bath.ac.uk/courses/undergraduate-2027/'
const cacheRoot=resolve(process.cwd(),'docs/catalog-evidence/bath/2027'),checkedAt=currentHongKongDate()
const hash=(value:string)=>createHash('sha1').update(value).digest('hex').slice(0,14)
const clean=(value:string)=>value.replace(/&amp;/g,'&').replace(/&#39;|&apos;/g,"'").replace(/&quot;/g,'"').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim()
const cached=async(path:string)=>{try{return await readFile(path,'utf8')}catch(error){if((error as NodeJS.ErrnoException).code==='ENOENT')return '';throw error}}
const save=async(path:string,value:string)=>{await mkdir(dirname(path),{recursive:true});await writeFile(path,value,'utf8')}
const fetchOfficial=async(url:string)=>{for(let attempt=0;attempt<5;attempt++){const response=await fetch(url,{headers:{accept:'text/html,application/xml','user-agent':'Mozilla/5.0 GlobalPathFinderCatalogMaintainer/1.0'},signal:AbortSignal.timeout(60_000)});const body=await response.text();if(response.ok&&!/File not found|403 Forbidden/i.test(body))return body;if(attempt===4)throw new Error(`${url}: HTTP ${response.status}`);await new Promise(done=>setTimeout(done,500*(attempt+1)))}throw new Error(url)}
const parsePage=(url:string,html:string)=>{
  const hero=html.match(/<h1 id="main-content"[^>]*>([\s\S]*?)<\/h1>/)?.[1]||''
  const name=clean(hero.replace(/<span>[\s\S]*?<\/span>/,'')),award=clean(hero.match(/<span>([\s\S]*?)<\/span>/)?.[1]||'')
  if(!name||!award||!/^(?:B|M|F)[A-Za-z]+|LLB/i.test(award))throw new Error(`${url}: exact course title/award unavailable (${name} / ${award}).`)
  return {url,name,award}
}

const main=async()=>{
  const refresh=process.argv.includes('--refresh')
  const sitemapPath=resolve(cacheRoot,'sitemap.official.xml')
  let sitemap=refresh?'':await cached(sitemapPath);if(!sitemap){sitemap=await fetchOfficial(sitemapUrl);await save(sitemapPath,sitemap)}
  const urls=[...new Set([...sitemap.matchAll(/<loc>(https:\/\/www\.bath\.ac\.uk\/courses\/undergraduate-2027\/[^<]+)<\/loc>/g)].map(match=>match[1]).filter(url=>new URL(url).pathname.split('/').filter(Boolean).length>=4))]
  if(urls.length!==184)throw new Error(`${schoolName}: official sitemap denominator changed (${urls.length}/184).`)
  const pages:Array<{url:string;name:string;award:string}|undefined>=Array(urls.length);let cursor=0
  await Promise.all(Array.from({length:14},async()=>{while(true){const index=cursor++;if(index>=urls.length)return;const url=urls[index],path=resolve(cacheRoot,'programs',`${hash(url)}.official.html`);let html=refresh?'':await cached(path);if(!html){html=await fetchOfficial(url);await save(path,html)}pages[index]=parsePage(url,html)}}))
  const parsed=pages.filter((page):page is NonNullable<typeof page>=>Boolean(page));if(parsed.length!==urls.length)throw new Error(`${schoolName}: exact-page closure failed (${parsed.length}/${urls.length}).`)
  const records:UndergraduateProgramIdentity[]=parsed.map((page,index)=>({id:`program-bath-${catalogSlug(`${page.name}-${page.award}`)}-${String(index+1).padStart(3,'0')}`,schoolId,officialName:`${page.name} ${page.award}`,degreeType:page.award,subjectAreas:catalogSubjectAreas(`${page.name} ${page.award}`),programUrl:page.url,sourceUrl:sitemapUrl,sourceName:'University of Bath official sitemap and exact 2027 undergraduate course pages',checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.999,note:'Official sitemap supplied the complete 2027 course URL denominator and the exact page confirmed the published course title and award.',canonicalProgramKey:page.url,catalogAcademicYear:'2027/28 entry',catalogSourceUrl:catalogUrl,campus:/University of Plymouth/i.test(page.name)?'University of Plymouth route':'Bath',teachingLanguage:['English'],attendanceMode:'full-time',deliveryMode:'on-campus',currentStatus:'current'}))
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['bath.ac.uk'],catalogAcademicYear:'2027/28 entry',platform:'University of Bath official sitemap + exact course pages',sourceUrls:[sitemapUrl,...urls],checkedAt,discoveredCount:urls.length,records,exclusions:[],unresolved:[],methodology:'Used the university official sitemap to enumerate every URL exactly two levels below /courses/undergraduate-2027/ (subject/course). Downloaded every exact page concurrently and required each page to publish an exact course title and undergraduate award before acceptance.',note:'184 official 2027 exact course URLs = 184 exact-page-verified undergraduate identities + 0 exclusions + 0 unresolved.'}
  await writeCatalogAudit(resolve(process.cwd(),'docs/bath-undergraduate-catalog-audit.json'),result)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: 184 = 184 verified + 0 excluded + 0 unresolved.\n`)
}
await main()
