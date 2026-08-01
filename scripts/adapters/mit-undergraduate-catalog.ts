import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { canonicalCatalogUrl, catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, readOfficialOrEvidence, type CatalogExclusion, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

const schoolId='mit'
const schoolName='Massachusetts Institute of Technology'
const catalogUrl='https://catalog.mit.edu/degree-charts/'
const evidencePath=resolve(process.cwd(),'docs/catalog-evidence/mit/2025-26-degree-charts.html')
const auditPath=resolve(process.cwd(),'docs/mit-undergraduate-catalog-audit.json')
const checkedAt=currentHongKongDate()
const decode=(value:string)=>value.replace(/&amp;/gi,'&').replace(/&#0*39;|&#x0*27;/gi,"'").replace(/&#8203;|&#x200b;/gi,'').replace(/&#x2011;|&#8209;/gi,'-').replace(/&nbsp;|&#160;/gi,' ').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim()
const officialName=(label:string)=>decode(label).replace(/\s*\((?:Course\s*)?[^)]+\)\s*$/i,'').trim()

const main=async()=>{
  const refresh=process.argv.includes('--refresh')
  const importSnapshot=!process.argv.includes('--audit-only')
  const html=await readOfficialOrEvidence(catalogUrl,evidencePath,refresh)
  const currentSection=html.match(/id=["']undergraduatedegreestextcontainer["'][\s\S]*?(?=<div id=["']graduatedegreestextcontainer["'])/)?.[0]
  if(!currentSection)throw new Error('MIT current undergraduate degree-chart section was not found.')
  const raw=[...currentSection.matchAll(/<a[^>]+href=["']([^"']*degree-charts\/[^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi)].map(match=>({programUrl:canonicalCatalogUrl(new URL(match[1],catalogUrl).toString()),label:decode(match[2])}))
  const deduped=[...new Map(raw.map(row=>[row.programUrl,row])).values()]
  if(raw.length!==58||deduped.length!==55)throw new Error(`MIT catalog structure changed: expected 58 displayed current links and 55 unique URLs; found ${raw.length} and ${deduped.length}.`)
  const exclusions:CatalogExclusion[]=[]
  const records:UndergraduateProgramIdentity[]=[]
  for(const [index,row] of deduped.entries()){
    if(/\/Second\s*Major\b/i.test(row.label)){exclusions.push({officialName:row.label,url:row.programUrl,reason:'MIT labels this as a second-major-only pathway, not a standalone primary bachelor major.'});continue}
    const name=officialName(row.label)
    records.push({id:`program-mit-${catalogSlug(name)}-${String(index+1).padStart(3,'0')}`,schoolId,officialName:name,degreeType:'Bachelor of Science (SB)',subjectAreas:catalogSubjectAreas(name),programUrl:row.programUrl,sourceUrl:catalogUrl,sourceName:'MIT official current undergraduate degree charts',checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.99,note:'Exact current SB degree-chart identity reconciled against the complete Undergraduate Degree Charts section. Program requirements, costs and admission claims require separate field-level evidence.',canonicalProgramKey:row.programUrl,catalogAcademicYear:'2025–26',catalogSourceUrl:catalogUrl,campus:'Cambridge, Massachusetts',teachingLanguage:['English'],attendanceMode:'full-time',deliveryMode:'on-campus',currentStatus:'current'})
  }
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['catalog.mit.edu'],catalogAcademicYear:'2025–26',platform:'MIT CourseLeaf degree charts',sourceUrls:[catalogUrl],checkedAt,discoveredCount:deduped.length,records,exclusions,unresolved:[],methodology:'Parsed only the official current Undergraduate Degree Charts tab, deduplicated repeated school/interdisciplinary listings by canonical degree-chart URL and explicitly excluded the pathway labelled by MIT as Second Major.',note:`The official current section exposed ${raw.length} displayed links and ${deduped.length} unique degree-chart URLs. ${records.length} standalone SB identities were retained; ${exclusions.length} second-major-only pathway was explicitly excluded.`}
  await writeCatalogAudit(auditPath,result)
  if(importSnapshot)await importCatalogReconciliation(result)
  process.stdout.write(`MIT catalog complete: ${records.length} exact SB identities + ${exclusions.length} explicit exclusion = ${deduped.length} unique official rows.\n`)
}

await main()
