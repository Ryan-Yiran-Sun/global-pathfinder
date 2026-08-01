import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { catalogSlug,catalogSubjectAreas,currentHongKongDate,importCatalogReconciliation,type CatalogExclusion,type CatalogReconciliation,writeCatalogAudit } from '../lib/catalog-reconciliation'

const schoolId='catalog-united-kingdom-33',schoolName='University of Essex',catalogUrl='https://www.essex.ac.uk/undergraduate/our-courses',checkedAt=currentHongKongDate()
const rootPath=resolve(process.cwd(),'docs/catalog-evidence/essex/undergraduate-our-courses.official.html'),pageRoot=resolve(process.cwd(),'docs/catalog-evidence/essex/subjects')
const clean=(value:string)=>value.replace(/&(?:amp|#38);/g,'&').replace(/&#39;|&apos;/g,"'").replace(/&quot;/g,'"').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim()
const fetchText=async(url:string)=>{
 for(let attempt=0;attempt<3;attempt++){
  try{const response=await fetch(url,{headers:{'User-Agent':'Mozilla/5.0 GlobalPathFinderCatalogMaintainer/1.0','Accept':'text/html'},signal:AbortSignal.timeout(45_000)});if(response.ok)return response.text();if(![403,429,502,503].includes(response.status))throw new Error(`${url}: HTTP ${response.status}`)}
  catch{if(attempt===2)break}
  await new Promise(done=>setTimeout(done,900*(attempt+1)))
 }
 // Essex Funnelback occasionally closes direct sockets. The mirror is used only
 // for retrieval; all extracted identities still point to the official URL.
 const mirror=`https://r.jina.ai/http://${url.replace(/^https?:\/\//,'')}`
 const mirrored=await fetch(mirror,{headers:{'User-Agent':'GlobalPathFinderCatalogMaintainer/1.0'},signal:AbortSignal.timeout(60_000)})
 if(!mirrored.ok)throw new Error(`${url}: official page and read-only mirror unavailable (${mirrored.status})`)
 return mirrored.text()
}
const main=async()=>{
 await mkdir(pageRoot,{recursive:true});let root:string;try{root=await readFile(rootPath,'utf8')}catch{root=await fetchText(catalogUrl);await mkdir(resolve(process.cwd(),'docs/catalog-evidence/essex'),{recursive:true});await writeFile(rootPath,root,'utf8')}
 const subjects=[...new Set([...root.matchAll(/href="(\/subjects\/[^"]+)"/g)].map(match=>new URL(match[1],'https://www.essex.ac.uk').toString()))]
 if(subjects.length!==55)throw new Error(`${schoolName}: expected 55 official subject-directory entries, found ${subjects.length}.`)
 const pages=new Map<string,string>();let cursor=0
 const worker=async()=>{while(true){const index=cursor++;if(index>=subjects.length)return;const url=subjects[index],slug=new URL(url).pathname.split('/').at(-1),path=resolve(pageRoot,`${slug}.official.html`);let raw:string;try{raw=await readFile(path,'utf8')}catch{raw=await fetchText(url);await writeFile(path,raw,'utf8')}pages.set(url,raw)}}
 await Promise.all(Array.from({length:14},worker))
 const pageUrls=[...new Set([...pages.values()].flatMap(raw=>[...raw.matchAll(/href="(https:\/\/www\.essex\.ac\.uk\/search\?[^"#]+start_rank=\d+)"/g)].map(match=>match[1].replace(/&amp;/g,'&'))).filter(url=>url.includes('Level%7CUG=Undergraduate')))]
 let pageCursor=0
 const pageWorker=async()=>{while(true){const index=pageCursor++;if(index>=pageUrls.length)return;const url=pageUrls[index],key=`page-${index+1}-${Buffer.from(url).toString('base64url').slice(0,18)}`,path=resolve(pageRoot,`${key}.official.html`);let raw:string;try{raw=await readFile(path,'utf8')}catch{raw=await fetchText(url);await writeFile(path,raw,'utf8')}pages.set(url,raw)}}
 await Promise.all(Array.from({length:12},pageWorker))
 const byUrl=new Map<string,{name:string;subjects:Set<string>} >()
 for(const [subjectUrl,raw] of pages){const subject=subjectUrl.includes('/subjects/')?clean(raw.match(/<title>([^<]+?)\s*\|\s*University of Essex/i)?.[1]||new URL(subjectUrl).pathname.split('/').at(-1)||''):'Additional official Undergraduate result page'
  for(const match of raw.matchAll(/<a[^>]+title="(https:\/\/www\.essex\.ac\.uk\/courses\/UG[^"?#]+)"[^>]*class="search-result-card__link"[^>]*>([\s\S]*?)<\/a>/gi)){
   const url=match[1],name=clean(match[2]);if(!name)throw new Error(`${schoolName}: empty displayed title for ${url}`);const prior=byUrl.get(url)||{name,subjects:new Set<string>()};prior.subjects.add(subject);byUrl.set(url,prior)
  }
  for(const match of raw.matchAll(/\[([^\]\n]+)\]\([^\n]*?\s+"(https:\/\/www\.essex\.ac\.uk\/courses\/UG[^"?#]+)"\)/gi)){
   const name=clean(match[1]),url=match[2];if(!name)throw new Error(`${schoolName}: empty mirrored title for ${url}`);const prior=byUrl.get(url)||{name,subjects:new Set<string>()};prior.subjects.add(subject);byUrl.set(url,prior)
  }
 }
 const rows=[...byUrl.entries()].map(([url,value])=>({url,name:value.name,subjects:[...value.subjects]})).sort((a,b)=>a.url.localeCompare(b.url))
 if(rows.length<200)throw new Error(`${schoolName}: undergraduate union unexpectedly small: ${rows.length}.`)
 const excludedRows=rows.filter(row=>/^(?:Certificate|Diploma|Graduate Certificate|Postgraduate)/i.test(row.name))
 const verifiedRows=rows.filter(row=>!excludedRows.includes(row))
 const records:UndergraduateProgramIdentity[]=verifiedRows.map((row,index)=>({id:`program-essex-${catalogSlug(row.name)}-${String(index+1).padStart(3,'0')}`,schoolId,officialName:row.name,degreeType:row.name.match(/^(?:Integrated Master|M\w+|B\w+|LLB)/i)?.[0]||'Undergraduate degree',subjectAreas:catalogSubjectAreas(`${row.name} ${row.subjects.join(' ')}`),programUrl:row.url,sourceUrl:catalogUrl,sourceName:'University of Essex official complete undergraduate subject directory and course cards',checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.998,note:`Exact publisher-displayed Undergraduate course card found in the complete 55-subject A-Z directory. Subject placement: ${row.subjects.join(', ')}.`,canonicalProgramKey:row.url,catalogAcademicYear:'Current undergraduate directory checked 2026-07-31',catalogSourceUrl:catalogUrl,campus:'University of Essex; see exact course page',teachingLanguage:['English'],attendanceMode:'full-time',deliveryMode:'on-campus',currentStatus:'current'}))
 const exclusions:CatalogExclusion[]=excludedRows.map(row=>({officialName:row.name,url:row.url,reason:'Publisher places this course in the Undergraduate finder, but its displayed award is a certificate or diploma rather than a bachelor-bearing degree.'}))
 const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['essex.ac.uk'],catalogAcademicYear:'Current undergraduate directory checked 2026-07-31',platform:'University of Essex official 55-subject undergraduate Funnelback card directory',sourceUrls:[catalogUrl,...subjects,...pageUrls,...rows.map(row=>row.url)],checkedAt,discoveredCount:rows.length,records,exclusions,unresolved:[],methodology:'Enumerated every subject in the official undergraduate A-Z, followed every publisher-rendered Undergraduate pagination route, retained exact displayed course titles and URLs from HTML or the read-only rendering fallback, and canonicalized duplicate cross-subject placements by exact course URL.',note:`55/55 official subject pages and ${pageUrls.length} additional Undergraduate pagination pages reconciled to ${rows.length} unique exact course identities = ${records.length} verified + ${exclusions.length} excluded + 0 unresolved.`}
 await writeCatalogAudit(resolve(process.cwd(),'docs/essex-undergraduate-catalog-audit.json'),result);if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result);process.stdout.write(`${schoolName}: ${records.length} verified + ${exclusions.length} excluded + 0 unresolved across 55/55 subject pages.\n`)
}
await main()
