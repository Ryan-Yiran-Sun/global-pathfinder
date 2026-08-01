import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { catalogSlug, catalogSubjectAreas, importCatalogReconciliation, type CatalogExclusion, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

type Row={title:string;url:string}
type Evidence={sourceUrl:string;checkedAt:string;declaredCount:number;rows:Row[]}

const schoolId='catalog-united-kingdom-24'
const schoolName='University of Leicester'
const catalogUrl='https://le.ac.uk/study/undergraduates/courses/26-27'
const evidencePath=resolve(process.cwd(),'docs/catalog-evidence/leicester/2026-27-programmes.rendered.official.json')
const credentials=['MBiolSci','MBChB','BMidwif','MPharm','MOptom','MChem','MGeol','MPhys','MMath','MComp','MEng','MSci','BEng','BSc','LLB','BA']

const cleanName=(value:string)=>value.replace(/\s*\(PDF\s*,?\s*\d+\s*kb\)\s*$/i,'').trim()
const degreeType=(name:string)=>{
  const found=credentials.filter(item=>new RegExp(`\\b${item}\\b`).test(name))
  return found.length?found.join(' / '):/Foundation Year/i.test(name)?'Foundation Year':'Undergraduate degree'
}
const restrictedRoute=(name:string)=>/\b(?:Dalian|CQMU|DL|DLI|top-up|apprenticeship)\b/i.test(name)

const main=async()=>{
  const evidence=JSON.parse(await readFile(evidencePath,'utf8')) as Evidence
  const rows=[...new Map(evidence.rows.map(row=>[row.url,{...row,title:cleanName(row.title)}])).values()]
  if(evidence.declaredCount!==121||rows.length!==evidence.declaredCount)throw new Error(`${schoolName}: official directory invariant failed (${rows.length}/${evidence.declaredCount}).`)
  const records:UndergraduateProgramIdentity[]=[]
  const exclusions:CatalogExclusion[]=[]
  rows.forEach((row,index)=>{
    if(/\bCPD\b/i.test(row.title)){
      exclusions.push({officialName:row.title,url:row.url,reason:'Official directory row is a continuing professional development course rather than an undergraduate degree identity.'})
      return
    }
    if(/Graduate Entry/i.test(row.title)){
      exclusions.push({officialName:row.title,url:row.url,reason:'Official directory row is explicitly a graduate-entry route and is outside the school-leaver undergraduate-entry scope.'})
      return
    }
    const restricted=restrictedRoute(row.title)
    records.push({
      id:`program-leicester-${catalogSlug(row.title)}-${String(index+1).padStart(3,'0')}`,
      schoolId,
      officialName:row.title,
      degreeType:degreeType(row.title),
      subjectAreas:catalogSubjectAreas(row.title),
      programUrl:row.url,
      sourceUrl:catalogUrl,
      sourceName:'University of Leicester official undergraduate programmes 2026/27 directory',
      checkedAt:evidence.checkedAt,
      status:'verified-identity',
      discoveryMethod:'official-course-catalog',
      confidence:.999,
      note:restricted?'Exact identity retained from the complete official directory. This is a restricted, partner, distance, top-up or apprenticeship route; eligibility and delivery location must be checked on the exact official document.':'Exact undergraduate-entry identity retained from the complete official 2026/27 programme-document directory.',
      canonicalProgramKey:row.url,
      catalogAcademicYear:'2026/27',
      catalogSourceUrl:catalogUrl,
      campus:restricted?'See exact official programme document':'Leicester',
      teachingLanguage:['English'],
      currentStatus:'current',
    })
  })
  const result:CatalogReconciliation={
    schoolId,schoolName,catalogUrl,expectedDomains:['le.ac.uk'],catalogAcademicYear:'2026/27',platform:'Leicester complete official undergraduate programme-document directory',sourceUrls:[catalogUrl,...rows.map(row=>row.url)],checkedAt:evidence.checkedAt,discoveredCount:rows.length,records,exclusions,unresolved:[],
    methodology:'Enumerated every unique programme-document link rendered in the university official 2026/27 undergraduate directory. Undergraduate degrees, integrated masters, named foundation routes and explicitly labelled partner/distance/top-up/apprenticeship routes remain exact identities; CPD and graduate-entry rows are explicitly excluded.',
    note:`121 official rows = ${records.length} verified undergraduate-entry identities + ${exclusions.length} explicit exclusions + 0 unresolved. Restricted routes are retained and visibly labelled rather than silently presented as ordinary school-leaver options.`,
  }
  await writeCatalogAudit(resolve(process.cwd(),'docs/leicester-undergraduate-catalog-audit.json'),result)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: 121 = ${records.length} verified + ${exclusions.length} excluded + 0 unresolved.\n`)
}

await main()
