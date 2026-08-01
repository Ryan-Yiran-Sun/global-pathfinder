import { mkdir } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { canonicalCatalogUrl, catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, readOfficialOrEvidence, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

type Row={name:string;degreeType:string;url:string}
type Configuration={schoolId:string;schoolName:string;catalogUrl:string;expectedDomains:string[];academicYear:string;pages:number;evidenceDirectory:string;auditPath:string;mode:'aston-cards'|'aberdeen-table';expectedTotal?:number}
const configurations:Record<string,Configuration>={
  aston:{schoolId:'catalog-united-kingdom-31',schoolName:'Aston University',catalogUrl:'https://www.aston.ac.uk/courses/undergraduate-degrees',expectedDomains:['aston.ac.uk'],academicYear:'September 2026 live undergraduate listing',pages:7,evidenceDirectory:'docs/catalog-evidence/aston/undergraduate-pages',auditPath:'docs/aston-undergraduate-catalog-audit.json',mode:'aston-cards'},
  aberdeen:{schoolId:'catalog-united-kingdom-28',schoolName:'University of Aberdeen',catalogUrl:'https://www.abdn.ac.uk/study/undergraduate/degree-programmes/',expectedDomains:['abdn.ac.uk'],academicYear:'2026 live undergraduate listing',pages:16,evidenceDirectory:'docs/catalog-evidence/aberdeen/undergraduate-pages',auditPath:'docs/aberdeen-undergraduate-catalog-audit.json',mode:'aberdeen-table',expectedTotal:397},
}
const key=process.argv.find(argument=>argument.startsWith('--institution='))?.slice('--institution='.length)
if(!key||!configurations[key])throw new Error(`Usage: tsx scripts/adapters/paginated-official-undergraduate-directory.ts --institution=${Object.keys(configurations).join('|')}`)
const configuration=configurations[key];const root=process.cwd();const refresh=process.argv.includes('--refresh')
const decode=(value:string)=>value.replace(/&amp;/gi,'&').replace(/&nbsp;|&#160;/gi,' ').replace(/&#8203;/g,'').replace(/&quot;/gi,'"').replace(/&#39;|&apos;/gi,"'").replace(/&#(\d+);/g,(_match,code:string)=>String.fromCodePoint(Number(code)))
const text=(value:string)=>decode(value.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim())
const parseAston=(html:string):Row[]=>[...html.matchAll(/<div[^>]+class=["'][^"']*course-list-card[^"']*["'][^>]*>[\s\S]*?<a[^>]+href=["']([^"']+)["'][^>]*>[\s\S]*?<h3[^>]+class=["'][^"']*course-title[^"']*["'][^>]*>([\s\S]*?)<\/h3>[\s\S]*?<h5[^>]+class=["'][^"']*program-type[^"']*["'][^>]*>([\s\S]*?)<\/h5>[\s\S]*?<\/div>\s*<\/a>/gi)].map(match=>({url:canonicalCatalogUrl(new URL(decode(match[1]),configuration.catalogUrl).toString()),name:text(match[2]),degreeType:text(match[3])})).filter(row=>/undergraduate/i.test(row.degreeType))
const parseAberdeen=(html:string):Row[]=>[...html.matchAll(/<tr[^>]*>\s*<td[^>]*>\s*<a[^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>\s*<\/td>\s*<td[^>]*>\s*<abbr[^>]+title=["']([^"']+)["'][^>]*>[\s\S]*?<\/abbr>\s*<\/td>\s*<td[^>]*>([\s\S]*?)<\/td>/gi)].map(match=>({url:canonicalCatalogUrl(new URL(decode(match[1]),configuration.catalogUrl).toString()),name:text(match[2]),degreeType:`${decode(match[3])} (${text(match[4])})`}))

const main=async()=>{
  const all:Row[]=[]
  for(let page=0;page<configuration.pages;page++){
    const url=configuration.mode==='aston-cards'?`${configuration.catalogUrl}?page=${page}`:`${configuration.catalogUrl}?page=${page+1}`
    const path=resolve(root,configuration.evidenceDirectory,`page-${String(page+1).padStart(2,'0')}.html`)
    const html=await readOfficialOrEvidence(url,path,refresh)
    const rows=configuration.mode==='aston-cards'?parseAston(html):parseAberdeen(html)
    if(!rows.length)throw new Error(`${configuration.schoolName}: page ${page+1} yielded zero official undergraduate rows.`)
    if(configuration.mode==='aberdeen-table'&&page<configuration.pages-1&&rows.length!==25)throw new Error(`Aberdeen: page ${page+1} expected 25 rows, found ${rows.length}.`)
    all.push(...rows)
  }
  const byUrl=new Map<string,Row>()
  for(const row of all){const current=byUrl.get(row.url);if(current&&current.name!==row.name)throw new Error(`${configuration.schoolName}: one URL has conflicting names ${current.name} / ${row.name}`);byUrl.set(row.url,row)}
  const rows=[...byUrl.values()]
  if(configuration.expectedTotal&&rows.length!==configuration.expectedTotal)throw new Error(`${configuration.schoolName}: expected ${configuration.expectedTotal} unique rows, found ${rows.length} (${all.length} raw).`)
  const checkedAt=currentHongKongDate()
  const records:UndergraduateProgramIdentity[]=rows.map((row,index)=>({id:`program-${configuration.schoolId}-${catalogSlug(row.name)}-${String(index+1).padStart(3,'0')}`,schoolId:configuration.schoolId,officialName:row.name,degreeType:row.degreeType,subjectAreas:catalogSubjectAreas(row.name),programUrl:row.url,sourceUrl:configuration.catalogUrl,sourceName:`${configuration.schoolName} official complete undergraduate directory`,checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.99,note:'Exact live undergraduate identity retained from every page of the official institution-wide undergraduate directory. Fees and application fields require separate evidence.',canonicalProgramKey:row.url,catalogAcademicYear:configuration.academicYear,catalogSourceUrl:configuration.catalogUrl,campus:'Confirm on exact program page',teachingLanguage:['English'],attendanceMode:'unknown',deliveryMode:'unknown',currentStatus:'current'}))
  const sourceUrls=Array.from({length:configuration.pages},(_,page)=>configuration.mode==='aston-cards'?`${configuration.catalogUrl}?page=${page}`:`${configuration.catalogUrl}?page=${page+1}`)
  const result:CatalogReconciliation={schoolId:configuration.schoolId,schoolName:configuration.schoolName,catalogUrl:configuration.catalogUrl,expectedDomains:configuration.expectedDomains,catalogAcademicYear:configuration.academicYear,platform:configuration.mode==='aston-cards'?'Drupal Views official undergraduate pagination':'Squiz/Funnelback official undergraduate pagination',sourceUrls,checkedAt,discoveredCount:records.length,records,exclusions:[],unresolved:[],methodology:`Traversed all ${configuration.pages} official undergraduate directory pages, asserted non-empty page boundaries${configuration.expectedTotal?` and the published ${configuration.expectedTotal}-result total`:''}, deduplicated by exact official URL and retained every listed undergraduate degree.`,note:`${all.length} raw page rows reconcile to ${records.length} unique exact undergraduate identities and 0 unresolved.`}
  const auditPath=resolve(root,configuration.auditPath);await mkdir(dirname(auditPath),{recursive:true});await writeCatalogAudit(auditPath,result)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${configuration.schoolName}: ${records.length} verified + 0 excluded + 0 unresolved across ${configuration.pages} official pages.\n`)
}
await main()
