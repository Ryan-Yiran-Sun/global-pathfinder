import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

const schoolId='bristol',schoolName='University of Bristol',catalogUrl='https://www.bristol.ac.uk/study/undergraduate/2027/',sitemapUrl='https://www.bristol.ac.uk/sitemap-all.xml',checkedAt=currentHongKongDate()
const evidencePath=resolve(process.cwd(),'docs/catalog-evidence/bristol/sitemap-all.official.xml')
const pageCache=resolve(process.cwd(),'docs/catalog-evidence/bristol/program-pages')
const credentials=['BVSc','BDS','MB ChB','MEng','MSci','MArts','MLibArts','MPharm','MPhys','MMath','MGeol','MRes','BEng','BSc','BA','LLB','CertHE']
const degree=(name:string)=>credentials.filter(item=>new RegExp(`\\b${item.replace(' ','\\s*')}\\b`,'i').test(name)).join(' / ')||'Undergraduate degree'
const clean=(value:string)=>value.replace(/&amp;/g,'&').replace(/&#39;/g,"'").replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim()
const main=async()=>{
 const xml=await readFile(evidencePath,'utf8')
 const urls=[...new Set([...xml.matchAll(/<loc>(https:\/\/www\.bristol\.ac\.uk\/study\/undergraduate\/2027\/[^<]+)<\/loc>/g)].map(match=>match[1]))]
 if(urls.length!==353)throw new Error(`${schoolName}: expected 353 exact 2027 sitemap objects, received ${urls.length}.`)
 const candidates=urls.filter(url=>{const parts=new URL(url).pathname.split('/').filter(Boolean).slice(3);return parts.length===2})
 const subjectPages=urls.filter(url=>new URL(url).pathname.split('/').filter(Boolean).slice(3).length===1)
 const utilityPages=urls.filter(url=>new URL(url).pathname.includes('/programme-template-settings'))
 if(candidates.length!==277||subjectPages.length!==64||utilityPages.length!==17)throw new Error(`${schoolName}: sitemap route-shape denominator changed.`)
 const exclusions:Array<{officialName:string;url:string;reason:string}>=[]
 const records:UndergraduateProgramIdentity[]=[]
 await mkdir(pageCache,{recursive:true});const pages=new Map<string,string>();let cursor=0
 const worker=async()=>{while(true){const index=cursor++;if(index>=candidates.length)return;const url=candidates[index],slug=new URL(url).pathname.split('/').filter(Boolean).at(-1) as string,path=resolve(pageCache,`${slug}.official.html`);let raw='';try{raw=await readFile(path,'utf8')}catch{for(let attempt=0;attempt<4&&!raw;attempt++){try{const response=await fetch(url,{headers:{'User-Agent':'Mozilla/5.0 GlobalPathFinderCatalogMaintainer/1.0','Accept':'text/html'},signal:AbortSignal.timeout(45_000)});if(response.ok)raw=await response.text()}catch{/* retry */}if(!raw)await new Promise(done=>setTimeout(done,900*(attempt+1)))}if(!raw)continue;await writeFile(path,raw,'utf8')}pages.set(url,raw)}}
 await Promise.all(Array.from({length:18},worker))
 for(const [index,url] of candidates.entries()){
  const slug=new URL(url).pathname.split('/').filter(Boolean).at(-1) as string,raw=pages.get(url)||'',name=clean(raw.match(/<title>([^<]+?)\s*\|\s*Study at Bristol/i)?.[1]||raw.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1]||'')
  if(!name)throw new Error(`${schoolName}: exact title unavailable for ${url}; page remains uncached.`)
  if(url.includes('/programme-template-settings')){exclusions.push({officialName:name,url,reason:'Official CMS utility object, not a student-facing award identity.'});continue}
  if(/^(?:international-foundation-programme|certhe-)/i.test(slug)){exclusions.push({officialName:name,url,reason:'The official 2027 undergraduate sitemap object is a foundation or CertHE pathway rather than a bachelor/integrated undergraduate degree.'});continue}
  records.push({id:`program-bristol-${catalogSlug(slug)}-${String(index+1).padStart(3,'0')}`,schoolId,officialName:name,degreeType:degree(name),subjectAreas:catalogSubjectAreas(name),programUrl:url,sourceUrl:sitemapUrl,sourceName:'University of Bristol official complete sitemap and exact 2027 course page',checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.998,note:'Exact current 2027 course route from the complete official sitemap; title and credential read from the exact applicant-facing page. Fees and admissions remain separate evidence chains.',canonicalProgramKey:url,catalogAcademicYear:'2027 entry',catalogSourceUrl:catalogUrl,campus:'Bristol',teachingLanguage:['English'],attendanceMode:'full-time',deliveryMode:'on-campus',currentStatus:'current'})
 }
 const allExclusions=[...new Map([...subjectPages.map(url=>({officialName:new URL(url).pathname.split('/').filter(Boolean).at(-1)||'Subject directory',url,reason:'Official 2027 undergraduate subject landing page, not an individual award identity.'})),...utilityPages.map(url=>({officialName:'Programme template settings object',url,reason:'Official CMS utility child object, not a student-facing award identity.'})),...exclusions].map(item=>[item.url,item])).values()]
 const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['bristol.ac.uk'],catalogAcademicYear:'2027 entry',platform:'University of Bristol complete official sitemap route inventory',sourceUrls:[sitemapUrl,...urls],checkedAt,discoveredCount:urls.length,records,exclusions:allExclusions,unresolved:[],methodology:'Enumerated every official /study/undergraduate/2027/ sitemap object. Retained exact two-segment current degree routes, explicitly excluded subject landing pages, CMS utility descendants and non-degree foundation/CertHE routes. The complete sitemap denominator is reconciled without pagination or inferred missing pages.',note:`${urls.length} official 2027 objects = ${records.length} exact degree identities + ${allExclusions.length} explicit non-degree/directory/utility exclusions + 0 unresolved.`}
 await writeCatalogAudit(resolve(process.cwd(),'docs/bristol-undergraduate-catalog-audit.json'),result)
 if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
 process.stdout.write(`${schoolName}: ${result.discoveredCount} = ${records.length} verified + ${allExclusions.length} excluded + 0 unresolved.\n`)
}
await main()
