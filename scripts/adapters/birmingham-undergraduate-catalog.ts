import { mkdir, rename, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { UndergraduateProgramIdentity } from '../../src/types'
import {
  canonicalCatalogUrl,
  catalogSlug,
  catalogSubjectAreas,
  currentHongKongDate,
  readOfficialOrEvidence,
  type CatalogReconciliation,
  writeCatalogAudit,
} from '../lib/catalog-reconciliation'
import { writeJsonAtomic } from '../lib/atomic-json'

const root=process.cwd()
const schoolId='catalog-united-kingdom-7'
const schoolName='University of Birmingham'
const catalogUrl='https://www.birmingham.ac.uk/study/undergraduate/subjects'
const evidenceDirectory=resolve(root,'docs/catalog-evidence/united-kingdom/birmingham')
const refresh=process.argv.includes('--refresh')

type CourseRow={officialName:string;programUrl:string;courseType:string;ucasCode:string;subjectUrl:string}

const decode=(value:string)=>value
  .replace(/&amp;/gi,'&').replace(/&quot;/gi,'"').replace(/&#x27;|&#0*39;|&apos;/gi,"'")
  .replace(/&nbsp;/gi,' ').replace(/&#(\d+);/g,(_match,code:string)=>String.fromCodePoint(Number(code)))
const text=(value:string)=>decode(value.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim())
const absolute=(value:string)=>canonicalCatalogUrl(new URL(decode(value),catalogUrl).href)

export const parseBirminghamSubjectUrls=(html:string)=>[...new Set(
  [...html.matchAll(/href=["']([^"']*\/study\/undergraduate\/subjects\/[^"']+-courses)["']/gi)]
    .map(match=>absolute(match[1]))
    .filter(url=>new URL(url).hostname==='www.birmingham.ac.uk'),
)]

export const parseBirminghamCourseCards=(html:string,subjectUrl:string):CourseRow[]=>{
  const rows:CourseRow[]=[]
  for(const match of html.matchAll(/<li class=["'][^"']*listing-results__card[^"']*["']>[\s\S]*?<article[^>]*>([\s\S]*?)<\/article>/gi)){
    const card=match[1]
    const link=card.match(/<a[^>]+class=["'][^"']*listing-result-card__title[^"']*["'][^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/i)
      ||card.match(/<a[^>]+href=["']([^"']+)["'][^>]+class=["'][^"']*listing-result-card__title[^"']*["'][^>]*>([\s\S]*?)<\/a>/i)
    if(!link)continue
    const details=text(card)
    const courseType=details.match(/Course type:\s*([^]*?)(?=UCAS code:|$)/i)?.[1]?.trim()||''
    const ucasCode=card.match(/UCAS code:<\/span>\s*(?:<!--\s*-->)?\s*([A-Z0-9-]+)/i)?.[1]||''
    rows.push({officialName:text(link[2]),programUrl:absolute(link[1]),courseType,ucasCode,subjectUrl})
  }
  return rows
}

export const parseBirminghamExactPage=(html:string)=>{
  const heading=text(html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1]||'')
  const canonical=html.match(/<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)["']/i)?.[1]
    ||html.match(/<link[^>]+href=["']([^"']+)["'][^>]+rel=["']canonical["']/i)?.[1]
  const undergraduate=/undergraduate/i.test(text(html))
  return heading&&undergraduate?{heading,canonical:canonical?absolute(canonical):''}:null
}

const writeAtomic=async(path:string,value:string)=>{
  await mkdir(dirname(path),{recursive:true})
  const temporary=`${path}.${process.pid}.tmp`
  await writeFile(temporary,value,'utf8')
  await rename(temporary,path)
}

const pool=async<T,R>(items:T[],limit:number,task:(item:T,index:number)=>Promise<R>)=>{
  const output=Array<R>(items.length);let cursor=0
  await Promise.all(Array.from({length:Math.min(limit,items.length)},async()=>{while(cursor<items.length){const index=cursor++;output[index]=await task(items[index],index)}}))
  return output
}

export const buildBirminghamCatalog=async():Promise<CatalogReconciliation>=>{
  const indexHtml=await readOfficialOrEvidence(catalogUrl,resolve(evidenceDirectory,'undergraduate-subjects.official.html'),refresh,{minLength:150_000,timeoutMs:120_000})
  const subjectUrls=parseBirminghamSubjectUrls(indexHtml)
  if(subjectUrls.length!==44)throw new Error(`Birmingham expected 44 official undergraduate subject areas, found ${subjectUrls.length}.`)
  const subjectPages=await pool(subjectUrls,8,async(url,index)=>({url,html:await readOfficialOrEvidence(url,resolve(evidenceDirectory,'subjects',`${String(index+1).padStart(2,'0')}-${catalogSlug(url)}.official.html`),refresh,{minLength:100_000,timeoutMs:120_000})}))
  const displayedRows=subjectPages.flatMap(page=>parseBirminghamCourseCards(page.html,page.url))
  if(displayedRows.length<300)throw new Error(`Birmingham official subject pages exposed only ${displayedRows.length} displayed cards; expected the published 350+ scale.`)
  const rows=[...new Map(displayedRows.map(row=>[row.programUrl,row])).values()]
  const exact=await pool(rows,10,async(row,index)=>({row,page:parseBirminghamExactPage(await readOfficialOrEvidence(row.programUrl,resolve(evidenceDirectory,'programs',`${String(index+1).padStart(3,'0')}-${catalogSlug(row.officialName)}.official.html`),refresh,{minLength:60_000,timeoutMs:120_000}))}))
  const unresolved=exact.filter(item=>item.page===null)
  if(unresolved.length)throw new Error(`Birmingham has ${unresolved.length} exact undergraduate cards without a confirming exact page.`)
  const checkedAt=currentHongKongDate()
  const records:UndergraduateProgramIdentity[]=exact.map(({row,page},index)=>({
    id:`program-${schoolId}-${catalogSlug(row.officialName)}-${String(index+1).padStart(3,'0')}`,
    schoolId,officialName:page?.heading||row.officialName,
    degreeType:row.officialName.match(/\b(?:BA|BSc|BEng|MEng|LLB|MBChB|BDS|BNurs|MSci|MPharm|MEnvSci|MGeol|MPhys|MNatSc)\b/i)?.[0]||'Undergraduate degree',
    subjectAreas:catalogSubjectAreas(row.officialName),programUrl:row.programUrl,sourceUrl:row.subjectUrl,
    sourceName:'University of Birmingham official Undergraduate subject-area directories and exact course pages',checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.999,
    note:`Exact official undergraduate course card${row.courseType?`; ${row.courseType}`:''}${row.ucasCode?`; UCAS ${row.ucasCode}`:''}. Exact page confirms an undergraduate course identity.`,
    canonicalProgramKey:row.programUrl,catalogAcademicYear:'2026 live official undergraduate directory',catalogSourceUrl:catalogUrl,
    campus:/\/dubai\//.test(row.programUrl)?'Dubai':'Edgbaston, Birmingham',teachingLanguage:['English'],attendanceMode:'full-time',deliveryMode:'on-campus',currentStatus:'current',
  }))
  return {schoolId,schoolName,catalogUrl,expectedDomains:['birmingham.ac.uk'],catalogAcademicYear:'2026 live official undergraduate directory',platform:'Official Contensis subject-area course-card directories',sourceUrls:[catalogUrl,...subjectUrls,...rows.map(row=>row.programUrl)],checkedAt,discoveredCount:rows.length,records,exclusions:[],unresolved:[],methodology:`Exhausted all ${subjectUrls.length} subject areas published by the official Undergraduate subject index, parsed every exact course card, deduplicated courses repeated across subject areas by canonical URL, and required every retained URL to publish an exact undergraduate page.`,note:`${displayedRows.length} displayed cards across 44 official subject pages reconcile to ${records.length} unique exact undergraduate course identities + 0 exclusions + 0 unresolved.`}
}

const main=async()=>{
  const result=await buildBirminghamCatalog()
  const staging=resolve(root,'docs/import-staging/united-kingdom/catalogs',`${schoolId}.json`)
  await writeJsonAtomic(staging,result)
  await writeCatalogAudit(resolve(root,'docs/import-staging/united-kingdom/catalogs',`${schoolId}-audit.json`),result)
  await writeAtomic(resolve(evidenceDirectory,'manifest.json'),`${JSON.stringify({checkedAt:result.checkedAt,subjectCount:44,discoveredCount:result.discoveredCount,sourceUrls:result.sourceUrls},null,2)}\n`)
  process.stdout.write(`${schoolId}: ${result.discoveredCount} verified + 0 excluded + 0 unresolved.\n`)
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)await main()
