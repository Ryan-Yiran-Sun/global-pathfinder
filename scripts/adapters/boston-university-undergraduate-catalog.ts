import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import {
  canonicalCatalogUrl,
  catalogSlug,
  catalogSubjectAreas,
  currentHongKongDate,
  importCatalogReconciliation,
  readOfficialOrEvidence,
  type CatalogExclusion,
  type CatalogReconciliation,
  writeCatalogAudit,
} from '../lib/catalog-reconciliation'

const schoolId='catalog-united-states-15'
const schoolName='Boston University'
const catalogUrl='https://www.bu.edu/academics/degree-programs/'
const evidencePath=resolve(process.cwd(),'docs/catalog-evidence/boston-university/degree-programs.html')
const auditPath=resolve(process.cwd(),'docs/boston-university-undergraduate-catalog-audit.json')

const decode=(value:string)=>value
  .replace(/&nbsp;|&#160;/gi,' ').replace(/&amp;|&#038;/gi,'&').replace(/&quot;/gi,'"')
  .replace(/&#39;|&apos;/gi,"'").replace(/&#(\d+);/g,(_match,code:string)=>String.fromCodePoint(Number(code)))
  .replace(/&#x([0-9a-f]+);/gi,(_match,code:string)=>String.fromCodePoint(Number.parseInt(code,16)))
const text=(value:string)=>decode(value.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim())
const exactUrl=(href:string)=>{
  const decoded=decode(href).trim()
  const normalized=/^academics\//i.test(decoded)?`/${decoded}`:decoded
  return canonicalCatalogUrl(new URL(normalized,catalogUrl).toString())
}
const bachelorCredential=/^(?:BA|BS|BFA|BM|BMus|BLS|BSBA)(?:\b|[-/ ]|$)/i

type DirectoryAnchor={subject:string;credential:string;url:string;row:number;anchor:number}

const main=async()=>{
  const checkedAt=currentHongKongDate()
  const html=await readOfficialOrEvidence(catalogUrl,evidencePath,process.argv.includes('--refresh'),{minLength:150_000,timeoutMs:90_000})
  if(!/<span\s+id=["']mj["']>Undergraduate Majors<\/span>/i.test(html))throw new Error('Boston University: official Undergraduate Majors filter boundary not found.')
  const listItems=[...html.matchAll(/<li\s+class=["']([^"']*)["'][^>]*>([\s\S]*?)<\/li>/gi)]
    .filter(match=>match[1].split(/\s+/).includes('mj'))
  if(listItems.length<170)throw new Error(`Boston University: expected the complete A-Z Undergraduate Majors result set, received ${listItems.length} rows.`)
  const discovered:DirectoryAnchor[]=[]
  for(const [rowIndex,item] of listItems.entries()){
    const subject=text(item[2].split(/\s*\(<a/i)[0]).replace(/\s+[A-Z]{2,8}$/,'').trim()||`Undergraduate major row ${rowIndex+1}`
    // The maintained directory contains one valid but unquoted absolute href.
    const anchors=[...item[2].matchAll(/<a[^>]+href=(?:["']([^"']+)["']|([^\s>]+))[^>]*>([\s\S]*?)<\/a>/gi)]
    if(!anchors.length)throw new Error(`Boston University: Undergraduate Major row ${rowIndex+1} (${subject}) has no official program link.`)
    for(const [anchorIndex,anchor] of anchors.entries())discovered.push({subject,credential:text(anchor[3]),url:exactUrl(anchor[1]||anchor[2]),row:rowIndex+1,anchor:anchorIndex+1})
  }
  if(discovered.length<390)throw new Error(`Boston University: expected every linked credential in the Undergraduate Majors A-Z rows, received ${discovered.length}.`)

  const records:UndergraduateProgramIdentity[]=[]
  const exclusions:CatalogExclusion[]=[]
  const acceptedUrls=new Set<string>()
  for(const item of discovered){
    const accelerated=/accelerated degree completion program/i.test(item.credential)
    const bachelor=bachelorCredential.test(item.credential)||accelerated
    if(!bachelor){
      exclusions.push({officialName:`${item.subject} — ${item.credential||'unlabelled credential'}`,url:item.url,reason:'Credential link inside an Undergraduate Majors subject row is a minor, certificate, graduate, doctoral or other non-bachelor route.'})
      continue
    }
    if(acceptedUrls.has(item.url.toLowerCase())){
      exclusions.push({officialName:`${item.subject} — ${item.credential}`,url:item.url,reason:'Duplicate navigation alias to a bachelor identity already retained from the same complete official A-Z directory.'})
      continue
    }
    acceptedUrls.add(item.url.toLowerCase())
    const officialName=`${item.subject} (${item.credential})`
    records.push({id:`program-${schoolId}-${catalogSlug(officialName)}-${String(item.row).padStart(3,'0')}-${String(item.anchor).padStart(2,'0')}`,schoolId,officialName,degreeType:accelerated?'Accelerated bachelor degree completion':item.credential,subjectAreas:catalogSubjectAreas(item.subject),programUrl:item.url,sourceUrl:catalogUrl,sourceName:'Boston University official Degree Programs A-Z, Undergraduate Majors filter',checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.99,note:'Exact bachelor or bachelor-entry combined-degree identity retained from the complete official A-Z directory. Every linked non-bachelor credential and duplicate navigation alias in an Undergraduate Majors row remains explicitly reconciled in the audit.',canonicalProgramKey:item.url,catalogAcademicYear:'Live official catalog checked 2026-07-31',catalogSourceUrl:catalogUrl,campus:'Boston University campus stated on exact program page',teachingLanguage:['English'],attendanceMode:'unknown',deliveryMode:'unknown',currentStatus:'current'})
  }
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['bu.edu'],catalogAcademicYear:'Live official catalog checked 2026-07-31',platform:'Boston University WordPress complete Degree Programs A-Z with Undergraduate Majors filter',sourceUrls:[catalogUrl],checkedAt,discoveredCount:discovered.length,records,exclusions,unresolved:[],methodology:'Enumerated every official list row carrying the site Undergraduate Majors (mj) classification and reconciled every linked credential inside those rows. Explicit bachelor credentials and bachelor-entry combined/accelerated routes are retained; graduate degrees, minors, certificates, doctoral/professional routes and duplicate aliases are explicit exclusions. A missing link, missing filter boundary or unexpectedly small denominator fails the import.',note:`${discovered.length} linked credentials across ${listItems.length} official Undergraduate Majors rows = ${records.length} unique exact bachelor identities + ${exclusions.length} explicit exclusions + 0 unresolved.`}
  await writeCatalogAudit(auditPath,result)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: ${discovered.length} = ${records.length} verified + ${exclusions.length} excluded + 0 unresolved across ${listItems.length} Undergraduate Majors rows.\n`)
}

await main()
