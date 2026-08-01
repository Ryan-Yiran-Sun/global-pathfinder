import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { canonicalCatalogUrl, catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

const schoolId='catalog-australia-10'
const schoolName='University of Wollongong'
const catalogUrl='https://www.uow.edu.au/study/courses/?courseCalendar=undergraduate'
const evidenceDirectory=resolve(process.cwd(),'docs/catalog-evidence/uow/pages')
const publishedTotal=256
const publishedPages=26

type Row={officialName:string;programUrl:string;campus:string;duration:string;delivery:string}
const decode=(value:string)=>value.replace(/&amp;/g,'&').replace(/&#039;|&apos;/g,"'").replace(/&quot;/g,'"').replace(/&nbsp;/g,' ').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim()
const blockValue=(block:string,label:string)=>decode(block.match(new RegExp(`<span class="cf-course-item__factBox__heading">\\s*${label}\\s*</span>\\s*<span class="cf-course-item__factBox__text">([\\s\\S]*?)</span>`,'i'))?.[1]||'')
const parsePage=(html:string,page:number):Row[]=>{
  const denominator=Number(html.match(/of\s+([0-9]+)\s+courses/i)?.[1])
  if(denominator!==publishedTotal)throw new Error(`${schoolName}: page ${page} publishes denominator ${denominator||'missing'}, expected ${publishedTotal}.`)
  const rows:Row[]=[]
  const starts=[...html.matchAll(/<div class='cf-course-item'>/g)].map(match=>match.index)
  for(const [index,start] of starts.entries()){
    const block=html.slice(start,starts[index+1]??html.indexOf('<div class="cf-show-result pagination-box">',start))
    const heading=block.match(/<h3 class="cf-course-item__title"><a href="([^"]+)">([\s\S]*?)<\/a><\/h3>/i)
    if(!heading)continue
    rows.push({officialName:decode(heading[2]),programUrl:new URL(decode(heading[1]),catalogUrl).toString(),campus:blockValue(block,'Campus'),duration:blockValue(block,'Duration'),delivery:blockValue(block,'Delivery')})
  }
  const expected=page===publishedPages?publishedTotal-(publishedPages-1)*10:10
  if(rows.length!==expected)throw new Error(`${schoolName}: page ${page} yielded ${rows.length} course cards, expected ${expected}.`)
  return rows
}

const main=async()=>{
  const pages=await Promise.all(Array.from({length:publishedPages},(_,index)=>readFile(resolve(evidenceDirectory,`page-${index+1}.html`),'utf8')))
  const rows=pages.flatMap((html,index)=>parsePage(html,index+1))
  if(rows.length!==publishedTotal)throw new Error(`${schoolName}: expected ${publishedTotal} official undergraduate rows, received ${rows.length}.`)
  const keys=rows.map(row=>canonicalCatalogUrl(row.programUrl).toLowerCase())
  if(new Set(keys).size!==publishedTotal)throw new Error(`${schoolName}: official undergraduate directory contains duplicate exact programme URLs.`)
  const checkedAt=currentHongKongDate()
  const records:UndergraduateProgramIdentity[]=rows.map((row,index)=>({
    id:`program-uow-${String(index+1).padStart(3,'0')}-${catalogSlug(row.officialName)}`,
    schoolId,
    officialName:row.officialName,
    degreeType:/^Bachelor of Laws \(Graduate Entry\)$/i.test(row.officialName)?'Bachelor degree — graduate-entry route':/Bachelor/i.test(row.officialName)?'Bachelor degree':'Official undergraduate course',
    subjectAreas:catalogSubjectAreas(row.officialName),
    programUrl:row.programUrl,
    sourceUrl:catalogUrl,
    sourceName:'University of Wollongong official undergraduate Course Finder',
    checkedAt,
    status:'verified-identity',
    discoveryMethod:'official-course-catalog',
    confidence:.99,
    note:`Exact identity retained from the complete official undergraduate Finder. The directory publishes campus ${row.campus||'not specified'}, duration ${row.duration||'not specified'} and delivery ${row.delivery||'not specified'}. Named majors, double degrees, TAFE-diploma packaged bachelor pathways and the explicitly labelled graduate-entry LLB remain separate because UOW publishes each as a distinct undergraduate course URL. Fees and applicant-specific requirements require separate exact-page evidence.`,
    canonicalProgramKey:canonicalCatalogUrl(row.programUrl),
    catalogAcademicYear:`Live official undergraduate directory checked ${checkedAt}; no single academic year is printed in the result denominator`,
    catalogSourceUrl:catalogUrl,
    campus:row.campus||'Confirm on exact course page',
    teachingLanguage:['English'],
    attendanceMode:/part-time equivalent/i.test(row.duration)?'both':/full-time/i.test(row.duration)?'full-time':'unknown',
    deliveryMode:/online/i.test(row.delivery)?'online':/distance|mixed|flexible/i.test(row.delivery)?'hybrid':'on-campus',
    currentStatus:'current',
  }))
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['uow.edu.au'],catalogAcademicYear:`Live official undergraduate directory checked ${checkedAt}; no single academic year is printed in the result denominator`,platform:'University of Wollongong Terminalfour server-rendered Course Finder',sourceUrls:[catalogUrl],checkedAt,discoveredCount:publishedTotal,records,exclusions:[],unresolved:[],methodology:'Applied the publisher undergraduate calendar filter, asserted the official “of 256 courses” denominator on every one of the 26 result pages, parsed exactly 10 cards per page except the six-card final page, and required 256 unique exact programme URLs. Distinct majors, double degrees, packaged TAFE diploma + bachelor routes and the publisher-labelled graduate-entry LLB are retained exactly as separate undergraduate catalogue identities.',note:'256 official undergraduate Finder rows = 256 verified exact identities + 0 exclusions + 0 unresolved.'}
  await writeCatalogAudit(resolve(process.cwd(),'docs/uow-undergraduate-catalog-audit.json'),result)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: 256 = 256 verified + 0 excluded + 0 unresolved.\n`)
}

await main()
