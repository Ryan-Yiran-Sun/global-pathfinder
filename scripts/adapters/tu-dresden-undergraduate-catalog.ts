import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { canonicalCatalogUrl, catalogSlug, catalogSubjectAreas, currentHongKongDate, readOfficialOrEvidence, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'
import { writeJsonAtomic } from '../lib/atomic-json'

const root=process.cwd(),schoolId='catalog-germany-14',schoolName='TU Dresden',refresh=process.argv.includes('--refresh')
const base='https://tu-dresden.de/studium/vor-dem-studium/studienangebot/sins'
const resultUrl=`${base}/sins_start_results?studientyp=1&abschluss=2&listView=1`
const decode=(value:string)=>value.replace(/&amp;/gi,'&').replace(/&nbsp;/gi,' ').replace(/&shy;/gi,'').replace(/&#(\d+);/g,(_m,n:string)=>String.fromCodePoint(Number(n)))
const text=(value:string)=>decode(value.replace(/<script\b[\s\S]*?<\/script>/gi,' ').replace(/<style\b[\s\S]*?<\/style>/gi,' ').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim())
type Row={autoid:string;officialName:string;programUrl:string}
export const parseTuDresdenResults=(html:string):Row[]=>{
  const rows:Row[]=[]
  for(const match of html.matchAll(/<a[^>]+class=["'][^"']*teaser[^"']*["'][^>]+href=["']https:\/\/tu-dresden\.de\/sins\/(\d+)["'][^>]*>([\s\S]*?)<\/a>/gi)){
    const autoid=match[1],card=match[2],officialName=text(card.match(/<h2[^>]*>([\s\S]*?)<\/h2>/i)?.[1]||'')
    if(!officialName)throw new Error(`TU Dresden SINS ${autoid}: result card missing title.`)
    rows.push({autoid,officialName,programUrl:`${base}/sins_studiengang?autoid=${autoid}`})
  }
  return [...new Map(rows.map(row=>[row.autoid,row])).values()]
}
export const parseTuDresdenPage=(html:string)=>{
  const plain=text(html)
  const heading=text(html.match(/<h1[^>]+highlight-quick-info[^>]*>([\s\S]*?)<\/h1>/i)?.[1]||'').replace(/^Studiengang\s+/i,'').replace(/\s+akkreditiert$/i,'').trim()
  const quickInfo=new Map<string,string>()
  const quickInfoHtml=html.match(/<dl[^>]+quick-info-list[^>]*>([\s\S]*?)<\/dl>/i)?.[1]||''
  for(const pair of quickInfoHtml.matchAll(/<dt\b[^>]*>([\s\S]*?)<\/dt>\s*<dd\b[^>]*>([\s\S]*?)<\/dd>/gi)){
    quickInfo.set(text(pair[1]).toLocaleLowerCase('de-DE'),text(pair[2]))
  }
  const field=(label:RegExp)=>[...quickInfo.entries()].find(([key])=>label.test(key))?.[1]||''
  const degree=field(/^abschluss$/i)||plain.match(/Abschluss\s+(.+?)\s+Regelstudienzeit/i)?.[1]?.trim()||''
  const teachingLanguage=field(/^unterrichtssprache$/i)||plain.match(/Unterrichtssprache\s+(.+?)\s+Studiengebühren/i)?.[1]?.trim()||''
  const duration=field(/^regelstudienzeit/i)||plain.match(/Regelstudienzeit(?: Vollzeitstudium)?\s*(?:\(Teilzeitstudium\))?\s+(.+?)\s+Unterrichtssprache/i)?.[1]?.trim()||''
  const studyType=field(/^studienart\s*\(studientyp\)$/i)||plain.match(/Studienart\s*\(Studientyp\)\s+(.+?)\s+Studienbeginn/i)?.[1]?.trim()||''
  if(!/Bachelor/i.test(degree))throw new Error(`TU Dresden exact page missing Bachelor credential: ${degree||'missing'}`)
  return {heading,degree,teachingLanguage,duration,studyType}
}
const mapConcurrent=async<T,R>(items:T[],limit:number,fn:(item:T,index:number)=>Promise<R>)=>{const out=Array<R>(items.length);let cursor=0;await Promise.all(Array.from({length:Math.min(limit,items.length)},async()=>{while(cursor<items.length){const index=cursor++;out[index]=await fn(items[index],index)}}));return out}
export const main=async()=>{
  const resultHtml=await readOfficialOrEvidence(resultUrl,resolve(root,'docs/catalog-evidence/germany/tu-dresden/bachelor-results.html'),refresh,{minLength:40_000,timeoutMs:90_000})
  const rows=parseTuDresdenResults(resultHtml);if(rows.length!==28)throw new Error(`TU Dresden official Bachelor result expected 28 unique autoids, found ${rows.length}.`)
  const pages=await mapConcurrent(rows,3,async(row,index)=>{const html=await readOfficialOrEvidence(row.programUrl,resolve(root,'docs/catalog-evidence/germany/tu-dresden/programs',`${String(index+1).padStart(2,'0')}-${row.autoid}-${catalogSlug(row.officialName)}.html`),refresh,{minLength:45_000,timeoutMs:90_000});const exact=parseTuDresdenPage(html);return {...row,...exact}})
  const checkedAt=currentHongKongDate();const records:UndergraduateProgramIdentity[]=pages.map(page=>({id:`program-${schoolId}-${catalogSlug(page.heading||page.officialName)}-${page.autoid}`,schoolId,officialName:page.heading||page.officialName,degreeType:page.degree,subjectAreas:catalogSubjectAreas(page.heading||page.officialName),programUrl:canonicalCatalogUrl(page.programUrl),sourceUrl:resultUrl,sourceName:'TU Dresden official SINS Bachelor-filtered result endpoint and exact SINS pages',checkedAt,status:'verified-identity',discoveryMethod:'official-api',confidence:.999,note:`Official SINS autoid ${page.autoid}; ${page.duration||'duration published on exact page'}; ${page.studyType||'study type published on exact page'}. Teaching language is programme context only, not an applicant threshold. Fees and application evidence remain separate.`,canonicalProgramKey:`tud-sins:${page.autoid}`,catalogAcademicYear:'Information valid through May 2027',catalogSourceUrl:resultUrl,campus:'Dresden unless exact page states otherwise',teachingLanguage:page.teachingLanguage?[page.teachingLanguage]:[],attendanceMode:/Teilzeit/i.test(page.studyType+page.duration)?'unknown':'full-time',deliveryMode:/Fernstudium/i.test(page.studyType)?'online':'on-campus',currentStatus:'current'}))
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl:`${base}/sins_start`,expectedDomains:['tu-dresden.de'],catalogAcademicYear:'Information valid through May 2027',platform:'Official SINS result endpoint with Bachelor + undergraduate-entry filters and exact autoid pages',sourceUrls:[resultUrl,...rows.map(row=>row.programUrl)],checkedAt,discoveredCount:records.length,records,exclusions:[],unresolved:[],methodology:'Called the same public sins_start_results endpoint used by the official SINS page with studientyp=1 (undergraduate entry), abschluss=2 (Bachelor), and alphabetical listView=1. Deduplicated every official autoid, cached every exact sins_studiengang page with three controlled workers, and required each exact page to publish a Bachelor credential.',note:'28 official Bachelor-filtered SINS autoids = 28 verified exact identities + 0 excluded + 0 unresolved.'}
  await writeCatalogAudit(resolve(root,'docs/import-staging/germany/catalogs',`${schoolId}-audit.json`),result);await writeJsonAtomic(resolve(root,'docs/import-staging/germany/catalogs',`${schoolId}.json`),result);process.stdout.write('TU Dresden: 28 verified + 0 excluded + 0 unresolved.\n')
}
if(process.argv[1]?.endsWith('tu-dresden-undergraduate-catalog.ts'))await main()
