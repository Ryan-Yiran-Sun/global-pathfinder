import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { canonicalCatalogUrl, catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, readOfficialOrEvidence, type CatalogExclusion, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

const schoolId='catalog-united-states-39', schoolName='Worcester Polytechnic Institute', catalogUrl='https://www.wpi.edu/academics/study', expectedTotal=192
const clean=(value:string)=>value.replace(/&amp;/g,'&').replace(/&#0?39;/g,"'").replace(/&quot;/g,'"').replace(/\s+/g,' ').trim()
const main=async()=>{
  const html=await readOfficialOrEvidence(catalogUrl,resolve(process.cwd(),'docs/catalog-evidence/wpi/degree-finder.html'),process.argv.includes('--refresh'),{minLength:300_000,timeoutMs:90_000})
  const table=html.match(/<tbody>([\s\S]*?)<\/tbody>/)?.[1]||''
  const all=[...table.matchAll(/<a title="([^"]+)" class="button" href="([^"]+)">([^<]+)<\/a>/g)].map(row=>({name:clean(row[1].replace(/^Degree in /,'')),url:canonicalCatalogUrl(new URL(row[2],catalogUrl).toString()),level:clean(row[3]).toLowerCase()}))
  const rows=[...new Map(all.map(row=>[`${row.url}::${row.name}::${row.level}`,row])).values()]
  if(rows.length!==expectedTotal)throw new Error(`${schoolName}: ${rows.length} unique official degree buttons; expected ${expectedTotal}.`)
  const checkedAt=currentHongKongDate(), records:UndergraduateProgramIdentity[]=[], exclusions:CatalogExclusion[]=[]
  rows.forEach((row,index)=>{
    if(row.level!=='bachelor'){exclusions.push({officialName:row.name,url:row.url,reason:`Official WPI Degree Finder level is ${row.level||'not bachelor'}, not bachelor.`});return}
    const degreeType=/-ba$/.test(row.url)?'Bachelor of Arts':'Bachelor of Science'
    records.push({id:`program-${schoolId}-${catalogSlug(row.name)}-${String(index+1).padStart(3,'0')}`,schoolId,officialName:row.name,degreeType,subjectAreas:catalogSubjectAreas(`${row.name} ${degreeType}`),programUrl:row.url,sourceUrl:catalogUrl,sourceName:'WPI official complete Degree Finder',checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.99,note:'Exact current bachelor identity retained because the official Degree Finder labels this exact program button “bachelor”. Every other level in the same complete finder is explicitly excluded. Fees and application fields remain separate exact-page evidence.',canonicalProgramKey:row.url,catalogAcademicYear:`Live official Degree Finder checked ${checkedAt}`,catalogSourceUrl:catalogUrl,campus:'Worcester, Massachusetts',teachingLanguage:['English'],attendanceMode:'full-time',deliveryMode:'on-campus',currentStatus:'current'})
  })
  if(records.length!==38||exclusions.length!==154)throw new Error(`${schoolName}: expected 38 bachelor + 154 exclusions; got ${records.length} + ${exclusions.length}.`)
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['wpi.edu'],catalogAcademicYear:`Live official Degree Finder checked ${checkedAt}`,platform:'WPI complete server-rendered Degree Finder',sourceUrls:[catalogUrl,...rows.map(row=>row.url)],checkedAt,discoveredCount:expectedTotal,records,exclusions,unresolved:[],methodology:'Parsed every official credential action inside the complete server-rendered Degree Finder table, removed only exact duplicate title/URL/level renderings, retained buttons explicitly labelled bachelor, and explicitly excluded every remaining minor, certificate, master and doctoral identity.',note:'192 unique official Degree Finder credential entries = 38 verified bachelor identities + 154 explicit exclusions + 0 unresolved.'}
  await writeCatalogAudit(resolve(process.cwd(),'docs/wpi-undergraduate-catalog-audit.json'),result); if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: 192 = 38 verified + 154 excluded + 0 unresolved.\n`)
}
await main()
