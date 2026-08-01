import { createHash } from 'node:crypto'
import { execFile } from 'node:child_process'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { promisify } from 'node:util'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { catalogSlug, catalogSubjectAreas, currentHongKongDate, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

export type CuhkDirectoryRow={name:string;programUrl:string}
export type CuhkExactProgram={name:string;programmeCode:string;jupasCode:string;faculty:string;studyPeriod:string;openFor:string[]}
const schoolId='catalog-hong-kong-0',schoolName='The Chinese University of Hong Kong',checkedAt=currentHongKongDate()
const catalogUrl='https://admission.cuhk.edu.hk/programmes/'
const cacheRoot=resolve(process.cwd(),'docs/catalog-evidence/hong-kong/cuhk')
const execFileAsync=promisify(execFile)
const clean=(value:string)=>value.replace(/&amp;|&#038;/gi,'&').replace(/&#39;|&apos;/gi,"'").replace(/&nbsp;/gi,' ').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim()
const hash=(value:string)=>createHash('sha1').update(value).digest('hex').slice(0,12)
const atomicWrite=async(path:string,value:string)=>{await mkdir(dirname(path),{recursive:true});const temp=`${path}.${process.pid}.${Date.now()}.tmp`;await writeFile(temp,value,'utf8');await rename(temp,path)}
const cached=async(path:string)=>{try{return await readFile(path,'utf8')}catch(error){if((error as NodeJS.ErrnoException).code==='ENOENT')return '';throw error}}
const fetchOfficial=async(url:string,min=10_000)=>{let last:unknown;for(let attempt=1;attempt<=4;attempt++){try{const {stdout}=await execFileAsync('curl',['--fail','--location','--silent','--show-error','--max-time','60','--user-agent','GlobalPathFinderCatalogMaintainer/1.0',url],{maxBuffer:8_000_000,encoding:'utf8'});if(stdout.length<min)throw new Error(`${url}: unexpectedly short response (${stdout.length})`);return stdout}catch(error){last=error;if(attempt<4)await new Promise(resolveDelay=>setTimeout(resolveDelay,attempt*750))}}throw last}

export const parseCuhkDirectory=(html:string):CuhkDirectoryRow[]=>{
 const displayed=[...html.matchAll(/<a\s+href="(https:\/\/admission\.cuhk\.edu\.hk\/programme\/[^"?#]+\/)"\s+class="text6 name_text">([\s\S]*?)<\/a>/gi)].map(match=>({programUrl:match[1],name:clean(match[2])}))
 const byUrl=new Map<string,CuhkDirectoryRow>();for(const row of displayed){const existing=byUrl.get(row.programUrl);if(existing&&existing.name!==row.name)throw new Error(`CUHK directory assigns conflicting names to ${row.programUrl}`);byUrl.set(row.programUrl,row)}
 if(displayed.length!==99||byUrl.size!==84)throw new Error(`CUHK official denominator changed: ${displayed.length} displayed rows, ${byUrl.size} unique programme URLs.`)
 return [...byUrl.values()]
}
const tableValue=(html:string,label:string)=>{const pattern=new RegExp(`<h6[^>]*class="mobile_show"[^>]*>${label}<\\/h6>\\s*<div[^>]*>([\\s\\S]*?)<\\/div>\\s*<\\/td>`,'i');return clean(html.match(pattern)?.[1]||'')}
export const parseCuhkExactPage=(html:string,row:CuhkDirectoryRow):CuhkExactProgram=>{
 const name=clean(html.match(/<div class="programme_detail_section_title[\s\S]*?<h2[^>]*>([\s\S]*?)<\/h2>/i)?.[1]||'')
 const programmeCode=tableValue(html,'Programme Code'),faculty=tableValue(html,'Faculty'),studyPeriod=tableValue(html,'Study Period'),openForText=tableValue(html,'Open for')
 const jupasCode=clean(html.match(/class="jupas_btn"[^>]*>\s*([^<]+)</i)?.[1]||'')
 const canonical=html.match(/<link rel="canonical" href="([^"]+)"/i)?.[1]
 if(!name||!programmeCode||!faculty||!studyPeriod||!openForText)throw new Error(`CUHK exact page lacks required programme identity fields: ${row.programUrl}`)
 if(!canonical||decodeURI(canonical)!==decodeURI(row.programUrl))throw new Error(`CUHK canonical mismatch: ${row.programUrl} -> ${canonical||'(missing)'}`)
 if(!/CUHK Undergraduate Admissions/i.test(html)||!/Programme Introduction/i.test(html))throw new Error(`CUHK page does not establish current undergraduate programme context: ${row.programUrl}`)
 return {name,programmeCode,jupasCode,faculty,studyPeriod,openFor:openForText.split(/\s*\/\s*/).filter(Boolean)}
}
export const buildCuhkCatalog=(rows:CuhkDirectoryRow[],pages:Map<string,CuhkExactProgram>,date=checkedAt):CatalogReconciliation=>{
 if(rows.length!==84||pages.size!==84)throw new Error(`CUHK exact-page closure failed (${pages.size}/84).`)
 const records:UndergraduateProgramIdentity[]=rows.map((row,index)=>{const page=pages.get(row.programUrl);if(!page)throw new Error(`CUHK missing ${row.programUrl}`);return {id:`program-cuhk-${catalogSlug(page.name)}-${hash(row.programUrl)}-${String(index+1).padStart(3,'0')}`,schoolId,officialName:page.name,degreeType:page.name,subjectAreas:catalogSubjectAreas(`${page.faculty} ${page.name}`),programUrl:row.programUrl,sourceUrl:row.programUrl,sourceName:'CUHK Undergraduate Admissions official programme directory and exact programme page',checkedAt:date,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.998,note:`Programme code ${page.programmeCode}${page.jupasCode?`; JUPAS code ${page.jupasCode}`:''}; Faculty of ${page.faculty}; study period ${page.studyPeriod}; open for ${page.openFor.join(', ')}. Application routes are attributes of one canonical programme page and are therefore not duplicated as separate identities.`,canonicalProgramKey:row.programUrl,catalogAcademicYear:'2026 admissions catalogue',catalogSourceUrl:catalogUrl,campus:'Hong Kong',teachingLanguage:[],attendanceMode:'full-time',deliveryMode:'on-campus',currentStatus:'current'}})
 return {schoolId,schoolName,catalogUrl,expectedDomains:['cuhk.edu.hk'],catalogAcademicYear:'2026 admissions catalogue',platform:'CUHK Undergraduate Admissions WordPress programme directory and exact programme pages',sourceUrls:[catalogUrl,...rows.map(row=>row.programUrl)],checkedAt:date,discoveredCount:84,records,exclusions:[],unresolved:[],methodology:'Enumerated all 99 programme rows displayed across the official faculty tables, canonicalized the 15 repeated faculty/filter appearances to 84 unique exact programme URLs, and required every exact page to confirm its canonical URL, programme code, faculty, study period, application routes, undergraduate-admissions context and programme introduction. The five application channels remain structured attributes because CUHK publishes them on one canonical programme identity page.',note:'84 unique official programme URLs = 84 exact-page-verified undergraduate programme identities + 0 exclusions + 0 unresolved.'}
}
const main=async()=>{const refresh=process.argv.includes('--refresh'),directoryPath=resolve(cacheRoot,'programmes.official.html');let directory=refresh?'':await cached(directoryPath);if(!directory){directory=await fetchOfficial(catalogUrl,100_000);await atomicWrite(directoryPath,directory)}const rows=parseCuhkDirectory(directory),pages=new Map<string,CuhkExactProgram>(),cursor={value:0};await Promise.all(Array.from({length:10},async()=>{while(cursor.value<rows.length){const row=rows[cursor.value++],path=resolve(cacheRoot,'programs',`${hash(row.programUrl)}.official.html`);let html=refresh?'':await cached(path);if(!html){html=await fetchOfficial(row.programUrl,25_000);await atomicWrite(path,html)}pages.set(row.programUrl,parseCuhkExactPage(html,row))}}));const catalog=buildCuhkCatalog(rows,pages);const output=resolve(process.cwd(),`docs/import-staging/hong-kong/catalogs/${schoolId}.json`);await atomicWrite(output,`${JSON.stringify(catalog,null,2)}\n`);await writeCatalogAudit(resolve(process.cwd(),`docs/import-staging/hong-kong/catalogs/${schoolId}.audit.json`),catalog);process.stdout.write(`${schoolName}: 84 = 84 verified + 0 excluded + 0 unresolved.\n`)}
if(process.argv[1]?.endsWith('cuhk-official-undergraduate-catalog.ts'))await main()
