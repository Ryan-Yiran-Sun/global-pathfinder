import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { allSchools } from '../../src/data/schools'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { canonicalCatalogUrl, catalogSlug, catalogSubjectAreas, importCatalogReconciliation, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

type EvidenceRow={name:string;url:string;classification:'accepted-bachelor'|'excluded';degreeType?:string;reason?:string;canonicalProgramKey?:string}
type EvidenceSnapshot={schoolId:string;schoolName:string;catalogUrl:string;catalogAcademicYear:string;checkedAt:string;accessMethod:string;methodology:string;discoveredCount:number;rows:EvidenceRow[]}

const configurations={
  eduhk:{
    schoolId:'catalog-hong-kong-3',
    schoolName:'The Education University of Hong Kong',
    expectedDomains:['apply.eduhk.hk'],
    evidencePath:'docs/catalog-evidence/hong-kong/eduhk/2026-undergraduate-programmes.json',
    auditPath:'docs/eduhk-undergraduate-catalog-audit.json',
    platform:'EdUHK official undergraduate programme directory',
  },
  hkust:{
    schoolId:'hkust',
    schoolName:'Hong Kong University of Science and Technology',
    expectedDomains:['join.hkust.edu.hk','eabu.hkust.edu.hk','wbb.hkust.edu.hk','prog-crs.hkust.edu.hk'],
    evidencePath:'docs/catalog-evidence/hong-kong/hkust/2026-undergraduate-programmes.json',
    auditPath:'docs/hkust-undergraduate-catalog-audit.json',
    platform:'HKUST official undergraduate admissions directory and linked current joint-program sites',
  },
} as const

const key=process.argv.find(argument=>argument.startsWith('--institution='))?.slice('--institution='.length) as keyof typeof configurations|undefined
if(!key||!configurations[key])throw new Error(`Usage: tsx scripts/adapters/hong-kong-official-program-list.ts --institution=${Object.keys(configurations).join('|')}`)
const configuration=configurations[key]

const degreeType=(row:EvidenceRow)=>{
  if(row.degreeType)return row.degreeType
  const awards=[...row.name.matchAll(/Bachelor of ([A-Za-z ]+?)(?: \(Honours\))?(?= in | and Bachelor|$)/g)].map(match=>`Bachelor of ${match[1].trim()}`)
  return awards.length>1?'Combined bachelor degrees':awards[0]||'Undergraduate bachelor degree'
}

const main=async()=>{
  const evidence=JSON.parse(await readFile(resolve(process.cwd(),configuration.evidencePath),'utf8')) as EvidenceSnapshot
  const school=allSchools.find(record=>record.id===configuration.schoolId)
  if(!school||school.name!==configuration.schoolName)throw new Error(`${key}: school identity mismatch.`)
  if(evidence.schoolId!==configuration.schoolId||evidence.schoolName!==configuration.schoolName)throw new Error(`${key}: evidence institution mismatch.`)
  const rows=[...new Map(evidence.rows.map(row=>[row.canonicalProgramKey||canonicalCatalogUrl(row.url),{...row,url:canonicalCatalogUrl(row.url)}])).values()]
  if(rows.length!==evidence.discoveredCount)throw new Error(`${key}: ${rows.length} unique evidence rows != ${evidence.discoveredCount} discovered.`)
  const exclusions=rows.filter(row=>row.classification==='excluded').map(row=>({officialName:row.name,url:row.url,reason:row.reason||'Official non-bachelor undergraduate route.'}))
  const records=rows.filter(row=>row.classification==='accepted-bachelor').map((row,index):UndergraduateProgramIdentity=>{
    if(!/^(?:BEng|BSc|BBA|Bachelor)\b/i.test(row.name))throw new Error(`${key}: accepted row does not carry an exact bachelor award: ${row.name}`)
    return {id:`program-${configuration.schoolId}-${catalogSlug(row.name)}-${String(index+1).padStart(3,'0')}`,schoolId:configuration.schoolId,officialName:row.name,degreeType:degreeType(row),subjectAreas:catalogSubjectAreas(row.name),programUrl:row.url,sourceUrl:evidence.catalogUrl,sourceName:`${configuration.schoolName} official undergraduate programme directory`,checkedAt:evidence.checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.99,note:'Exact current bachelor award and official programme URL are listed in the institution undergraduate directory. Fees and applicant-route requirements require separate field-level evidence.',canonicalProgramKey:row.canonicalProgramKey||row.url,catalogAcademicYear:evidence.catalogAcademicYear,catalogSourceUrl:evidence.catalogUrl,campus:'Confirm on exact programme page',teachingLanguage:['English'],attendanceMode:'full-time',deliveryMode:'on-campus',currentStatus:'current'}
  })
  const result:CatalogReconciliation={schoolId:configuration.schoolId,schoolName:configuration.schoolName,catalogUrl:evidence.catalogUrl,expectedDomains:configuration.expectedDomains,catalogAcademicYear:evidence.catalogAcademicYear,platform:configuration.platform,sourceUrls:[evidence.catalogUrl],checkedAt:evidence.checkedAt,discoveredCount:rows.length,records,exclusions,unresolved:[],methodology:evidence.methodology,note:`All ${rows.length} unique official directory entries were reconciled to ${records.length} exact bachelor awards and ${exclusions.length} explicit non-bachelor exclusions. Evidence access: ${evidence.accessMethod}.`}
  await writeCatalogAudit(resolve(process.cwd(),configuration.auditPath),result)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${configuration.schoolName} catalog complete: ${records.length} exact bachelor programmes; ${exclusions.length} explicit exclusions.\n`)
}

await main()
