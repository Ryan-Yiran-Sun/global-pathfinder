import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { allSchools } from '../../src/data/schools'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { canonicalCatalogUrl, catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

type EvidenceRow={name:string;url:string;classification:string;reason?:string}
type EvidenceSnapshot={schoolId:string;schoolName:string;catalogUrl:string;catalogAcademicYear:string;discoveredCount:number;rows:EvidenceRow[]}
const configurations={
  michiganstate:{schoolId:'catalog-united-states-43',schoolName:'Michigan State University',expectedDomains:['reg.msu.edu'],evidencePath:'docs/catalog-evidence/michigan-state/current-undergraduate-programs.json',auditPath:'docs/michigan-state-undergraduate-catalog-audit.json',credential:/\((BA|BFA|BLA|BMUS|BS|BSN)\)$/i,allowsExclusions:true},
  iowastate:{schoolId:'catalog-united-states-42',schoolName:'Iowa State University',expectedDomains:['catalog.iastate.edu'],evidencePath:'docs/catalog-evidence/iowa-state/2026-27-undergraduate-majors.json',auditPath:'docs/iowa-state-undergraduate-catalog-audit.json',credential:/\b(B\.A\.?|B\.S\.?|B\.Arch\.?|B\.F\.A\.?|B\.B\.A\.?|B\.I\.D\.?|B\.L\.A\.?|B\.L\.S\.?)/i,allowsExclusions:true},
  wisconsin:{schoolId:'catalog-united-states-14',schoolName:'University of Wisconsin–Madison',expectedDomains:['guide.wisc.edu'],evidencePath:'docs/catalog-evidence/wisconsin/2026-27-undergraduate-programs.json',auditPath:'docs/wisconsin-undergraduate-catalog-audit.json',credential:/,\s*(BA|BBA|BFA|BLA|BLS|BM|BNS|BS(?:\s+(?:AMEP|Nutrition and Dietetics))?|BSE|BSN|BSW|JBA|JBS)(?:\s*\(|\s*$)/i,allowsExclusions:true},
  minnesota:{schoolId:'catalog-united-states-25',schoolName:'University of Minnesota',expectedDomains:['umtc.catalog.prod.coursedog.com'],evidencePath:'docs/catalog-evidence/minnesota/2026-27-programs.json',auditPath:'docs/minnesota-undergraduate-catalog-audit.json',credential:/\b(B\.A\.|B\.A\.E\.M\.|B\.A\.Sc\.|B\.B\.B\.E\.|B\.Bm\.E\.|B\.C\.E\.|B\.Ch\.E\.|B\.Comp\.E\.|B\.D\.A\.|B\.E\.E\.|B\.Env\.E|B\.F\.A\.|B\.GeoE\.|B\.I\.S\.|B\.I\.Sy\.E\.|B\.M\.E\.|B\.Mat\.S\.E\.|B\.S\.|B\.S\.Astrop\.|B\.S\.B\.?|B\.S\.Chem\.|B\.S\.D\.H\.|B\.S\.Math\.|B\.S\.N\.|BA|BM|BMus\.?|BNS|BSW|JBA|JBS|B\.S\. Comp\.Sc\.|BS Nutrition and Dietetics|B S D S|Bachelor of Landscape Architecture)$/i,allowsExclusions:true},
  princeton:{schoolId:'catalog-united-states-2',schoolName:'Princeton University',expectedDomains:['ua.princeton.edu'],evidencePath:'docs/catalog-evidence/princeton/2025-26-majors.json',auditPath:'docs/princeton-undergraduate-catalog-audit.json',credential:/\((A\.B\.|B\.S\.E\.)\)$|(?:^|\s)(B\.S\.E\.)$/i,allowsExclusions:false},
  yale:{schoolId:'catalog-united-states-3',schoolName:'Yale University',expectedDomains:['catalog.yale.edu'],evidencePath:'docs/catalog-evidence/yale/2026-27-majors.json',auditPath:'docs/yale-undergraduate-catalog-audit.json',credential:/\((B\.A\.|B\.S\.|B\.A\. or B\.S\.)\)$/i,allowsExclusions:false},
} as const
const key=process.argv.find(argument=>argument.startsWith('--institution='))?.slice('--institution='.length) as keyof typeof configurations|undefined
if(!key||!configurations[key])throw new Error(`Usage: tsx scripts/adapters/official-major-list.ts --institution=${Object.keys(configurations).join('|')}`)
const configuration=configurations[key]
const checkedAt=currentHongKongDate()
const exactCatalogUrl=(value:string)=>{const url=new URL(value);return url.toString().replace(/\/$/,'')}
const platformFor=(institution:string)=>institution==='minnesota'?'Coursedog paginated program catalog':institution==='wisconsin'||institution==='iowastate'?'CourseLeaf undergraduate program list':'Official undergraduate major list'

const main=async()=>{
  const evidence=JSON.parse(await readFile(resolve(process.cwd(),configuration.evidencePath),'utf8')) as EvidenceSnapshot
  const school=allSchools.find(record=>record.id===configuration.schoolId)
  if(!school||school.name!==configuration.schoolName)throw new Error(`${key}: school identity mismatch.`)
  if(evidence.schoolId!==configuration.schoolId||evidence.schoolName!==configuration.schoolName||evidence.rows.length!==evidence.discoveredCount)throw new Error(`${key}: evidence identity/count mismatch.`)
  const rows=[...new Map(evidence.rows.map(row=>[`${canonicalCatalogUrl(row.url)}::${row.name}`,{...row,url:exactCatalogUrl(row.url)}])).values()]
  const exclusions=rows.filter(row=>row.classification==='excluded').map(row=>({officialName:row.name,url:row.url,reason:(row as EvidenceRow&{reason?:string}).reason||'Non-bachelor undergraduate pathway'}))
  if(exclusions.length&&!configuration.allowsExclusions)throw new Error(`${key}: official major-only source unexpectedly contained exclusions.`)
  const records=rows.filter(row=>row.classification==='accepted-bachelor').map((row,index):UndergraduateProgramIdentity=>{
    const award=row.name.match(configuration.credential)?.slice(1).find(Boolean)
    if(row.classification!=='accepted-bachelor'||!award)throw new Error(`${key}: non-bachelor row leaked into the official major list: ${row.name}`)
    return {id:`program-${configuration.schoolId}-${catalogSlug(row.name)}-${String(index+1).padStart(3,'0')}`,schoolId:configuration.schoolId,officialName:row.name,degreeType:`Bachelor degree (${award})`,subjectAreas:catalogSubjectAreas(row.name),programUrl:row.url,sourceUrl:evidence.catalogUrl,sourceName:`${configuration.schoolName} official undergraduate major list`,checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.99,note:'Exact current major identity is listed in the institution official undergraduate major directory. Requirements, fees and admission claims require separate field-level evidence.',canonicalProgramKey:row.url,catalogAcademicYear:evidence.catalogAcademicYear,catalogSourceUrl:evidence.catalogUrl,campus:'Confirm on exact program page',teachingLanguage:['English'],attendanceMode:'full-time',deliveryMode:'on-campus',currentStatus:'current'}
  })
  const result:CatalogReconciliation={schoolId:configuration.schoolId,schoolName:configuration.schoolName,catalogUrl:evidence.catalogUrl,expectedDomains:configuration.expectedDomains,catalogAcademicYear:evidence.catalogAcademicYear,platform:platformFor(key),sourceUrls:[evidence.catalogUrl],checkedAt,discoveredCount:rows.length,records,exclusions,unresolved:[],methodology:configuration.allowsExclusions?'Traversed the complete official Undergraduate Degrees list; retained every primary bachelor credential and explicitly excluded additional-major and non-degree preprofessional pathways.':'Traversed the complete official undergraduate major list and retained every unique exact major URL carrying the published bachelor award. The source is already scoped to undergraduate majors, so no minor or graduate rows enter the denominator.',note:`All ${rows.length} current official undergraduate rows were reconciled to ${records.length} bachelor identities and ${exclusions.length} explicit exclusions.`}
  await writeCatalogAudit(resolve(process.cwd(),configuration.auditPath),result)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${configuration.schoolName} catalog complete: ${records.length}/${rows.length} exact official undergraduate majors.\n`)
}

await main()
