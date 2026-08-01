import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { catalogSlug, catalogSubjectAreas, currentHongKongDate, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

type DirectoryRow={directoryName:string;programUrl:string;slug:string}
export type LausanneProgramDetail={officialName:string;degreeAwarded:string;ects:number;duration:string;teachingLanguage:string[];modifiedAt:string|null}

const schoolId='catalog-switzerland-5'
const schoolName='University of Lausanne'
const catalogUrl='https://www.unil.ch/unil/en/home/menuinst/etudier/bachelors.html'
const evidenceRoot=resolve(process.cwd(),'docs/catalog-evidence/switzerland/lausanne')
const decode=(value:string)=>value.replace(/&nbsp;|&#160;/gi,' ').replace(/&amp;/gi,'&').replace(/&#0*39;|&apos;/gi,"'").replace(/&quot;/gi,'"').replace(/&eacute;/gi,'é').replace(/&rsquo;|&lsquo;/gi,"'").replace(/&ndash;/gi,'–').replace(/<br\s*\/?>/gi,'\n').replace(/<[^>]+>/g,' ').replace(/[ \t]+/g,' ').replace(/\s*\n\s*/g,'\n').trim()
const atomicWrite=async(path:string,value:string)=>{await mkdir(dirname(path),{recursive:true});const temporary=`${path}.${process.pid}.${Date.now()}.tmp`;await writeFile(temporary,value,'utf8');await rename(temporary,path)}

export const parseLausanneBachelorDirectory=(html:string):DirectoryRow[]=>{
  const denominator=decode(html.match(/post-header-excerpt[^>]*>([\s\S]*?)<\/p>/i)?.[1]||'')
  if(!/currently offers 15 Bachelors?' degree programmes/i.test(denominator))throw new Error('UNIL: official 15-programme publisher denominator is missing.')
  const section=html.match(/<h2[^>]*class="section-title"[^>]*>All Bachelor(?:&#039;|'|’|&rsquo;)s programmes<\/h2>([\s\S]*?)(?=<h2[^>]*class="section-title"[^>]*>How do you choose)/i)?.[1]
  if(!section)throw new Error('UNIL: “All Bachelor’s programmes” section is missing.')
  const rows:DirectoryRow[]=[]
  const pattern=/<a\s+href="(\/unil\/en\/home\/menuinst\/etudier\/bachelors\/([^"/]+)\.html)"\s+title="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi
  for(const match of section.matchAll(pattern))rows.push({programUrl:new URL(match[1],catalogUrl).toString(),slug:match[2],directoryName:decode(match[4]||match[3])})
  const unique=[...new Map(rows.map(row=>[row.programUrl,row])).values()]
  if(unique.length!==15)throw new Error(`UNIL: expected exactly 15 unique official programme links, found ${unique.length}.`)
  return unique
}

const tableValue=(html:string,label:string)=>{
  const escaped=label.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')
  const match=html.match(new RegExp(`<tr[^>]*>[\\s\\S]*?<th[^>]*>[\\s\\S]*?<p>${escaped}<\\/p>[\\s\\S]*?<td[^>]*>([\\s\\S]*?)<\\/td>[\\s\\S]*?<\\/tr>`,'i'))
  return match?decode(match[1]):''
}

export const parseLausanneProgramDetail=(html:string):LausanneProgramDetail=>{
  const officialName=decode(html.match(/<h1[^>]*class="post-header-title"[^>]*>([\s\S]*?)<\/h1>/i)?.[1]||html.match(/<meta\s+(?:name="og:title"\s+property="og:title"|property="og:title"\s+name="og:title")\s+content="([^"]+)"/i)?.[1]||'')
  const degreeAwarded=tableValue(html,'Degree Awarded')
  const ects=Number(tableValue(html,'ECTS Credits').match(/\d+/)?.[0])
  const duration=tableValue(html,'Duration')
  const language=tableValue(html,'Teaching Language')
  const modifiedAt=html.match(/name="dcterms.modified"\s+content="([^"]+)"/i)?.[1]||null
  if(!officialName||!/^Bachelor\b/i.test(officialName))throw new Error(`UNIL: exact page title is not a Bachelor credential: ${officialName||'(missing)'}`)
  if(!/\bBachelor\b/i.test(degreeAwarded))throw new Error(`${officialName}: Degree Awarded does not establish a Bachelor credential.`)
  if(!Number.isFinite(ects)||ects<120||ects>240)throw new Error(`${officialName}: invalid or missing ECTS value.`)
  if(!/semester/i.test(duration))throw new Error(`${officialName}: official duration is missing.`)
  if(!language)throw new Error(`${officialName}: official teaching language is missing.`)
  return {officialName,degreeAwarded,ects,duration,teachingLanguage:language.split(/[,;]|\n|\((?:certain|some)[^)]+\)/i).map(value=>value.trim()).filter(Boolean),modifiedAt}
}

export const buildLausanneCatalog=(rows:DirectoryRow[],details:Map<string,LausanneProgramDetail>,checkedAt=currentHongKongDate()):CatalogReconciliation=>{
  if(rows.length!==15||details.size!==15)throw new Error(`UNIL: detail closure failed (${details.size}/15).`)
  const records:UndergraduateProgramIdentity[]=rows.map((row,index)=>{
    const detail=details.get(row.programUrl)
    if(!detail)throw new Error(`UNIL: missing exact-page detail for ${row.programUrl}`)
    return {id:`program-${schoolId}-${catalogSlug(detail.officialName)}-${String(index+1).padStart(3,'0')}`,schoolId,officialName:detail.officialName,degreeType:detail.degreeAwarded,subjectAreas:catalogSubjectAreas(`${row.directoryName} ${detail.officialName}`),programUrl:row.programUrl,sourceUrl:row.programUrl,sourceName:'University of Lausanne exact official Bachelor programme page',checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.995,note:`Official directory label: ${row.directoryName}. Exact page confirms ${detail.degreeAwarded}, ${detail.ects} ECTS, ${detail.duration}, teaching language: ${detail.teachingLanguage.join(', ')}. Page modified ${detail.modifiedAt||'date not published'}.`,canonicalProgramKey:row.programUrl,catalogAcademicYear:`Live official catalogue checked ${checkedAt}`,catalogSourceUrl:catalogUrl,campus:'Lausanne',teachingLanguage:detail.teachingLanguage,attendanceMode:'both',deliveryMode:'on-campus',currentStatus:'current'}
  })
  return {schoolId,schoolName,catalogUrl,expectedDomains:['unil.ch'],catalogAcademicYear:`Live official catalogue checked ${checkedAt}`,platform:'UNIL Jahia complete Bachelor directory and exact programme pages',sourceUrls:[catalogUrl,...records.map(record=>record.programUrl)],checkedAt,discoveredCount:15,records,exclusions:[],unresolved:[],methodology:'Used the institution-published denominator stating that UNIL currently offers 15 Bachelor programmes; enumerated only the “All Bachelor’s programmes” block; then required every one of its 15 exact pages to confirm a Bachelor page title, Bachelor degree awarded, ECTS, duration and teaching language before acceptance.',note:'15 publisher-enumerated programmes = 15 exact-page-verified Bachelor identities + 0 exclusions + 0 unresolved.'}
}

const readCached=(path:string)=>readFile(path,'utf8').catch(error=>{if((error as NodeJS.ErrnoException).code==='ENOENT')return '';throw error})
const fetchOfficial=async(url:string)=>{const response=await fetch(url,{redirect:'follow',headers:{'User-Agent':'GlobalPathFinderCatalogMaintainer/1.0 (+educational data maintenance)','Accept':'text/html,application/xhtml+xml'},signal:AbortSignal.timeout(60_000)});if(!response.ok)throw new Error(`${url}: HTTP ${response.status}`);const html=await response.text();if(html.length<20_000)throw new Error(`${url}: unexpectedly short official page (${html.length} bytes).`);return html}

const main=async()=>{
  const refresh=process.argv.includes('--refresh')
  const directoryPath=resolve(evidenceRoot,'bachelors-directory.official.html')
  let directory=refresh?'':await readCached(directoryPath)
  if(!directory){directory=await fetchOfficial(catalogUrl);await atomicWrite(directoryPath,directory)}
  const rows=parseLausanneBachelorDirectory(directory),details=new Map<string,LausanneProgramDetail>(),cursor={value:0}
  await Promise.all(Array.from({length:Math.min(8,rows.length)},async()=>{while(cursor.value<rows.length){const row=rows[cursor.value++],path=resolve(evidenceRoot,'programs',`${row.slug}.official.html`);let html=refresh?'':await readCached(path);if(!html){html=await fetchOfficial(row.programUrl);await atomicWrite(path,html)}details.set(row.programUrl,parseLausanneProgramDetail(html))}}))
  const catalog=buildLausanneCatalog(rows,details)
  const stagePath=resolve(process.cwd(),`docs/import-staging/switzerland/catalogs/${schoolId}.json`)
  await atomicWrite(stagePath,`${JSON.stringify(catalog,null,2)}\n`)
  await writeCatalogAudit(resolve(process.cwd(),`docs/import-staging/switzerland/catalogs/${schoolId}.audit.json`),catalog)
  process.stdout.write(`${schoolName}: 15 = 15 verified + 0 excluded + 0 unresolved.\n`)
}

if(process.argv[1]?.endsWith('lausanne-official-undergraduate-catalog.ts'))await main()
