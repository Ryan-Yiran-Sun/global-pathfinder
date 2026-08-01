import { createHash } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { catalogSlug, catalogSubjectAreas, currentHongKongDate, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

type ApiRow={code:string;title:string;type:string[];typeShow:string[];category:string[];categoryShow:string[];content:string;link:string}
type ApiGroup={id:string;title:string;list:ApiRow[]}
export type HkbuRow=ApiRow&{faculty:string;programUrl:string}
const schoolId='catalog-hong-kong-1',schoolName='Hong Kong Baptist University',checkedAt=currentHongKongDate()
const catalogUrl='https://admissions.hkbu.edu.hk/en/programmes.html'
const endpoint='https://admissions.hkbu.edu.hk/content/ao/en/jcr:content/root/layoutcontainer/layoutcontainer_992749188/programmesearch_copy_2038947330.programmesearch.json'
const cacheRoot=resolve(process.cwd(),'docs/catalog-evidence/hong-kong/hkbu')
const hash=(value:string)=>createHash('sha1').update(value).digest('hex').slice(0,12)
const clean=(value:string)=>value.replace(/&amp;/gi,'&').replace(/&#39;/gi,"'").replace(/&nbsp;/gi,' ').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim()
const atomicWrite=async(path:string,value:string)=>{await mkdir(dirname(path),{recursive:true});const temp=`${path}.${process.pid}.${Date.now()}.tmp`;await writeFile(temp,value,'utf8');await rename(temp,path)}
const cached=async(path:string)=>{try{return await readFile(path,'utf8')}catch(error){if((error as NodeJS.ErrnoException).code==='ENOENT')return '';throw error}}
const fetchOfficial=async(url:string,min=2_000)=>{const response=await fetch(url,{headers:{'User-Agent':'GlobalPathFinderCatalogMaintainer/1.0','Accept':'text/html,application/json'},signal:AbortSignal.timeout(60_000)});if(!response.ok)throw new Error(`${url}: HTTP ${response.status}`);const text=await response.text();if(text.length<min)throw new Error(`${url}: unexpectedly short official response (${text.length}).`);return text}

export const parseHkbuDirectory=(json:string):HkbuRow[]=>{
 const groups=JSON.parse(json) as ApiGroup[]
 const rows=groups.flatMap(group=>group.list.map(row=>({...row,faculty:group.title,programUrl:new URL(row.link,catalogUrl).toString()})))
 if(groups.length!==7||rows.length!==88||new Set(rows.map(row=>row.programUrl)).size!==88)throw new Error(`HKBU official API denominator changed: ${groups.length} groups, ${rows.length} rows, ${new Set(rows.map(row=>row.programUrl)).size} URLs.`)
 if(rows.some(row=>!row.title||!row.link||!row.categoryShow.length||!row.typeShow.length))throw new Error('HKBU official API contains an incomplete admissions-route row.')
 return rows
}
export const parseHkbuExactPage=(html:string,row:HkbuRow)=>{
 const title=clean(html.match(/<meta property="og:title" content="([^"]+)"/i)?.[1]||html.match(/<title>([\s\S]*?)<\/title>/i)?.[1]||'').replace(/\s*\|\s*HKBU Undergraduate Admissions.*$/i,'')
 const body=clean(html)
 const route=row.categoryShow.join(' / ')
 const credentialConfirmed=/Bachelor/i.test(row.title)?/Bachelor/i.test(title)||body.includes(clean(row.title.replace(/\s*\((?:Year 1|Senior Year)[^)]*\)\s*$/i,''))):/[⼠士]/.test(row.title)&&/[⼠士]/.test(title)
 if(!title||!credentialConfirmed)throw new Error(`HKBU exact page does not confirm its Bachelor credential: ${row.title} -> ${title||'(missing)'}`)
 if(row.code&&!body.includes(clean(row.code)))throw new Error(`HKBU exact page does not confirm programme code ${row.code}: ${row.programUrl}`)
 if(/Senior Year/i.test(route)&&!/Senior Year/i.test(body))throw new Error(`HKBU exact page does not confirm Senior Year route: ${row.programUrl}`)
 if(/Year 1/i.test(route)&&!/Year 1/i.test(body))throw new Error(`HKBU exact page does not confirm Year 1 route: ${row.programUrl}`)
 return {title,body}
}
export const buildHkbuCatalog=(rows:HkbuRow[],pages:Map<string,{title:string;body:string}>,date=checkedAt):CatalogReconciliation=>{
 if(rows.length!==88||pages.size!==88)throw new Error(`HKBU exact-page closure failed (${pages.size}/88).`)
 const records:UndergraduateProgramIdentity[]=rows.map((row,index)=>{const page=pages.get(row.programUrl);if(!page)throw new Error(`HKBU missing ${row.programUrl}`);const route=row.categoryShow.join(' / '),audience=row.typeShow.join(' / ');return {id:`program-hkbu-${catalogSlug(row.title)}-${hash(row.programUrl)}-${String(index+1).padStart(3,'0')}`,schoolId,officialName:row.title,degreeType:row.title,subjectAreas:catalogSubjectAreas(`${row.faculty} ${row.title}`),programUrl:row.programUrl,sourceUrl:endpoint,sourceName:'HKBU Undergraduate Admissions official AEM programme search API and exact programme page',checkedAt:date,status:'verified-identity',discoveryMethod:'official-api',confidence:.998,note:`Official admissions route ${route}; applicant route(s): ${audience}; programme code ${row.code||'official page does not assign a JUPAS code'}; exact page title ${page.title}. Route variants remain separate because the publisher gives each a distinct URL and admissions audience.`,canonicalProgramKey:row.programUrl,catalogAcademicYear:'2026 admissions catalogue',catalogSourceUrl:catalogUrl,campus:'Hong Kong',teachingLanguage:[],attendanceMode:'full-time',deliveryMode:'on-campus',currentStatus:'current'}})
 return {schoolId,schoolName,catalogUrl,expectedDomains:['hkbu.edu.hk'],catalogAcademicYear:'2026 admissions catalogue',platform:'HKBU Admissions AEM programme search JSON and exact programme pages',sourceUrls:[catalogUrl,endpoint,...rows.map(row=>row.programUrl)],checkedAt:date,discoveredCount:88,records,exclusions:[],unresolved:[],methodology:'Used every row returned by the official Admissions programme-search component: 7 faculty groups and 88 distinct admissions-route URLs. Each exact page had to confirm the published Bachelor credential, programme code when present, and Year 1/Senior Year route. English, Mainland JEE and senior-year routes are not collapsed because they are separately published application identities.',note:'88 official admissions-route records = 88 exact-page-verified Bachelor application identities + 0 exclusions + 0 unresolved.'}
}
const main=async()=>{const refresh=process.argv.includes('--refresh'),apiPath=resolve(cacheRoot,'programmesearch.official.json');let json=refresh?'':await cached(apiPath);if(!json){json=await fetchOfficial(endpoint,10_000);JSON.parse(json);await atomicWrite(apiPath,json)}const rows=parseHkbuDirectory(json),pages=new Map<string,{title:string;body:string}>(),cursor={value:0};await Promise.all(Array.from({length:10},async()=>{while(cursor.value<rows.length){const row=rows[cursor.value++],path=resolve(cacheRoot,'programs',`${hash(row.programUrl)}.official.html`);let html=refresh?'':await cached(path);if(!html){html=await fetchOfficial(row.programUrl,20_000);await atomicWrite(path,html)}pages.set(row.programUrl,parseHkbuExactPage(html,row))}}));const catalog=buildHkbuCatalog(rows,pages);await atomicWrite(resolve(process.cwd(),`docs/import-staging/hong-kong/catalogs/${schoolId}.json`),`${JSON.stringify(catalog,null,2)}\n`);await writeCatalogAudit(resolve(process.cwd(),`docs/import-staging/hong-kong/catalogs/${schoolId}.audit.json`),catalog);process.stdout.write(`${schoolName}: 88 = 88 verified + 0 excluded + 0 unresolved.\n`)}
if(process.argv[1]?.endsWith('hkbu-official-undergraduate-catalog.ts'))await main()
