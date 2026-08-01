import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { allSchools } from '../../src/data/schools'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { canonicalCatalogUrl, catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, type CatalogExclusion, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

type EvidenceRow={name:string;url:string;classification?:string;reason?:string}
type EvidenceSnapshot={schoolId:string;schoolName:string;catalogUrl:string;catalogAcademicYear:string;discoveredCount:number;rows:EvidenceRow[]}
const configurations={
  usc:{schoolId:'catalog-united-states-17',schoolName:'University of Southern California',expectedDomains:['catalogue.usc.edu'],evidencePath:'docs/catalog-evidence/usc/2026-27-programs.json',auditPath:'docs/usc-undergraduate-catalog-audit.json',bachelorCredential:/\((BA|BArch|BFA|BM|BS)\)\*?$/i},
} as const
const key=process.argv.find(argument=>argument.startsWith('--institution='))?.slice('--institution='.length) as keyof typeof configurations|undefined
if(!key||!configurations[key])throw new Error(`Usage: tsx scripts/adapters/acalog-program-list.ts --institution=${Object.keys(configurations).join('|')}`)
const configuration=configurations[key]
const checkedAt=currentHongKongDate()

const main=async()=>{
  const evidence=JSON.parse(await readFile(resolve(process.cwd(),configuration.evidencePath),'utf8')) as EvidenceSnapshot
  const school=allSchools.find(record=>record.id===configuration.schoolId)
  if(!school||school.name!==configuration.schoolName)throw new Error(`${key}: application school identity mismatch (${configuration.schoolId} resolves to ${school?.name||'missing'}).`)
  if(evidence.schoolId!==configuration.schoolId||evidence.schoolName!==configuration.schoolName||evidence.discoveredCount!==evidence.rows.length)throw new Error(`${key}: evidence identity/count mismatch.`)
  const rows=[...new Map(evidence.rows.map(row=>[canonicalCatalogUrl(row.url),{...row,url:canonicalCatalogUrl(row.url)}])).values()]
  if(rows.length!==evidence.discoveredCount)throw new Error(`${key}: ${evidence.discoveredCount} rows reduced to ${rows.length} canonical URLs.`)
  const records:UndergraduateProgramIdentity[]=[]
  const exclusions:CatalogExclusion[]=[]
  for(const [index,row] of rows.entries()){
    const credential=row.name.match(configuration.bachelorCredential)
    if(row.classification!=='accepted-bachelor'||!credential){exclusions.push({officialName:row.name,url:row.url,reason:row.reason||'Non-bachelor catalog row'});continue}
    records.push({id:`program-${configuration.schoolId}-${catalogSlug(row.name)}-${String(index+1).padStart(4,'0')}`,schoolId:configuration.schoolId,officialName:row.name.replace(/\*$/,''),degreeType:`Bachelor degree (${credential[1].toUpperCase()})`,subjectAreas:catalogSubjectAreas(row.name),programUrl:row.url,sourceUrl:evidence.catalogUrl,sourceName:`${configuration.schoolName} official Programs, Minors and Certificates catalog`,checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.98,note:'Exact bachelor-level identity reconciled from the complete current official catalog index. Every minor, certificate, graduate/professional and other non-bachelor row is retained as an explicit exclusion in the audit.',canonicalProgramKey:row.url,catalogAcademicYear:evidence.catalogAcademicYear,catalogSourceUrl:evidence.catalogUrl,campus:'Confirm on exact program page',teachingLanguage:['English'],attendanceMode:'unknown',deliveryMode:'unknown',currentStatus:'current'})
  }
  const result:CatalogReconciliation={schoolId:configuration.schoolId,schoolName:configuration.schoolName,catalogUrl:evidence.catalogUrl,expectedDomains:configuration.expectedDomains,catalogAcademicYear:evidence.catalogAcademicYear,platform:'Acalog Programs, Minors and Certificates',sourceUrls:[evidence.catalogUrl],checkedAt,discoveredCount:rows.length,records,exclusions,unresolved:[],methodology:'Reconciled every unique row in the current official Acalog program index. Accepted records must carry an explicit bachelor credential in the official title; minors, certificates, graduate/professional degrees and other non-bachelor rows are explicit exclusions.',note:`All ${rows.length} official index rows were reconciled: ${records.length} exact bachelor identities and ${exclusions.length} explicit exclusions.`}
  await writeCatalogAudit(resolve(process.cwd(),configuration.auditPath),result)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${configuration.schoolName} catalog complete: ${records.length} bachelor identities + ${exclusions.length} exclusions = ${rows.length} official rows.\n`)
}

await main()
