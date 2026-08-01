import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { allSchools } from '../../src/data/schools'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { canonicalCatalogUrl, catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, type CatalogExclusion, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

type EvidenceRow={name:string;url:string;classification?:string;reason?:string}
type EvidenceSnapshot={schoolId:string;schoolName:string;catalogUrl:string;catalogAcademicYear:string;discoveredCount:number;rows:EvidenceRow[]}
const configurations={
  ucdavis:{schoolId:'catalog-united-states-27',schoolName:'University of California Davis',expectedDomains:['catalog.ucdavis.edu'],evidencePath:'docs/catalog-evidence/uc-davis/2026-27-programs.json',auditPath:'docs/uc-davis-undergraduate-catalog-audit.json',mode:'classification-long-award'},
  stanford:{schoolId:'catalog-united-states-0',schoolName:'Stanford University',expectedDomains:['bulletin.stanford.edu'],evidencePath:'docs/catalog-evidence/stanford/current-programs.json',auditPath:'docs/stanford-undergraduate-catalog-audit.json',mode:'classification'},
  penn:{schoolId:'catalog-united-states-5',schoolName:'University of Pennsylvania',expectedDomains:['catalog.upenn.edu'],evidencePath:'docs/catalog-evidence/penn/current-programs.json',auditPath:'docs/penn-undergraduate-catalog-audit.json',mode:'metadata-major'},
  cornell:{schoolId:'catalog-united-states-6',schoolName:'Cornell University',expectedDomains:['catalog.cornell.edu'],evidencePath:'docs/catalog-evidence/cornell/current-programs.json',auditPath:'docs/cornell-undergraduate-catalog-audit.json',mode:'credential-suffix'},
} as const
const key=process.argv.find(argument=>argument.startsWith('--institution='))?.slice('--institution='.length) as keyof typeof configurations|undefined
if(!key||!configurations[key])throw new Error(`Usage: tsx scripts/adapters/courseleaf-programs-catalog.ts --institution=${Object.keys(configurations).join('|')}`)
const configuration=configurations[key]
const checkedAt=currentHongKongDate()
const bachelorCredential=/\((BA|BS|BFA|BArch|BLA|BMus)(?:\/([A-Z]+))?\)$/i
const exclusionReason=(name:string)=>/\(Minor\)$/i.test(name)?'Minor, not a bachelor degree identity':/\((?:MS|MA|MEng|MPS|MBA|MFA|PhD|DVM|JD|LLM|MHA|MILR|MPH|MArch|MMH|MEd|DMA|JSD|MAT)\)$/i.test(name)?'Graduate or professional degree, not a bachelor degree identity':'Non-bachelor catalog row'
const metadataBachelorCredential=/,\s*(BA|BAAS|BAS|BFA|BS|BSE|BSN)(?::|$)/i
const parentheticalBachelorCredential=/\((BA|BAS|BFA|BMus|BS)\)$/i
const longBachelorCredential=/Bachelor of (Arts|Science)/i

const main=async()=>{
  const evidence=JSON.parse(await readFile(resolve(process.cwd(),configuration.evidencePath),'utf8')) as EvidenceSnapshot
  if(evidence.schoolId!==configuration.schoolId||evidence.schoolName!==configuration.schoolName||evidence.discoveredCount!==evidence.rows.length)throw new Error(`${key}: evidence snapshot identity/count mismatch.`)
  const school=allSchools.find(record=>record.id===configuration.schoolId)
  if(!school||school.name!==configuration.schoolName)throw new Error(`${key}: application school identity mismatch (${configuration.schoolId} resolves to ${school?.name||'missing'}, expected ${configuration.schoolName}).`)
  const rows=[...new Map(evidence.rows.map(row=>[canonicalCatalogUrl(row.url),{name:row.name,url:canonicalCatalogUrl(row.url),classification:row.classification,reason:row.reason}])).values()]
  if(rows.length!==evidence.discoveredCount)throw new Error(`${key}: ${evidence.discoveredCount} evidence rows reduced to ${rows.length} unique URLs.`)
  const records:UndergraduateProgramIdentity[]=[]
  const exclusions:CatalogExclusion[]=[]
  for(const [index,row] of rows.entries()){
    const credential=configuration.mode==='metadata-major'?row.name.match(metadataBachelorCredential):configuration.mode==='classification'?row.name.match(parentheticalBachelorCredential):configuration.mode==='classification-long-award'?row.name.match(longBachelorCredential):row.name.match(bachelorCredential)
    const accepted=configuration.mode==='metadata-major'?row.classification==='accepted-bachelor-major':configuration.mode==='classification'||configuration.mode==='classification-long-award'?row.classification==='accepted-bachelor':Boolean(credential)
    if(!accepted||!credential){exclusions.push({officialName:row.name,url:row.url,reason:row.reason||exclusionReason(row.name)});continue}
    records.push({id:`program-${configuration.schoolId}-${catalogSlug(row.name)}-${String(index+1).padStart(3,'0')}`,schoolId:configuration.schoolId,officialName:row.name,degreeType:`Bachelor degree (${credential.slice(1).filter(Boolean).join('/')})`,subjectAreas:catalogSubjectAreas(row.name),programUrl:row.url,sourceUrl:evidence.catalogUrl,sourceName:`${configuration.schoolName} official Programs A-Z catalog`,checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.98,note:'Exact bachelor-level identity retained from the complete official Programs A-Z catalog. Every non-bachelor row is separately classified in the institution audit.',canonicalProgramKey:row.url,catalogAcademicYear:evidence.catalogAcademicYear,catalogSourceUrl:evidence.catalogUrl,campus:'Confirm on exact program page',teachingLanguage:['English'],attendanceMode:'unknown',deliveryMode:'unknown',currentStatus:'current'})
  }
  const methodology=configuration.mode==='metadata-major'?'Traversed the complete official Programs A-Z index and used the catalog display metadata to retain only Undergraduate + Bachelor\'s + Major rows. Graduate programs, minors, certificates and post-baccalaureate pathways are explicit exclusions.':configuration.mode==='classification'?'Traversed every official paginated program card, saved each page as resumable evidence, deduplicated canonical program URLs and retained only cards with an awarded bachelor credential. Minor, PhD-minor, graduate/professional and other pathways are explicit exclusions.':configuration.mode==='classification-long-award'?'Parsed the complete official Programs & Degrees section and accepted every unique row explicitly labelled Bachelor of Arts or Bachelor of Science. Minor, master, doctoral and designated-emphasis rows are explicit exclusions.':'Traversed the complete official Programs A-Z index, deduplicated canonical program URLs and accepted only rows carrying an awarded bachelor credential. Minor, graduate/professional and other non-bachelor rows are retained as explicit exclusions.'
  const result:CatalogReconciliation={schoolId:configuration.schoolId,schoolName:configuration.schoolName,catalogUrl:evidence.catalogUrl,expectedDomains:configuration.expectedDomains,catalogAcademicYear:evidence.catalogAcademicYear,platform:configuration.mode==='classification'?'Coursedog paginated program catalog':'CourseLeaf Programs A-Z',sourceUrls:[evidence.catalogUrl],checkedAt,discoveredCount:rows.length,records,exclusions,unresolved:[],methodology,note:`All ${rows.length} official Programs A-Z rows were reconciled: ${records.length} exact bachelor identities and ${exclusions.length} explicit non-bachelor exclusions.`}
  await writeCatalogAudit(resolve(process.cwd(),configuration.auditPath),result)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${configuration.schoolName} catalog complete: ${records.length} bachelor identities + ${exclusions.length} exclusions = ${rows.length} official rows.\n`)
}

await main()
