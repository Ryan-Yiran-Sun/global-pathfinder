import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { canonicalCatalogUrl, catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, readOfficialOrEvidence, type CatalogExclusion, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

const schoolId='bocconi', schoolName='Bocconi University', catalogUrl='https://www.unibocconi.it/en/programs/bachelor-science-programs'
const clean=(value:string)=>value.replace(/<[^>]+>/g,' ').replace(/&nbsp;/g,' ').replace(/&amp;/g,'&').replace(/\s+/g,' ').trim()
const main=async()=>{
  const html=await readOfficialOrEvidence(catalogUrl,resolve(process.cwd(),'docs/catalog-evidence/bocconi/bachelor-science-programs.html'),process.argv.includes('--refresh'),{minLength:500_000,timeoutMs:90_000})
  const start=html.indexOf('<h2>Our Programs</h2>'), end=html.indexOf('<h2>Need More Info?</h2>',start), section=html.slice(start,end)
  if(start<0||end<0)throw new Error(`${schoolName}: official program-table boundaries missing.`)
  const table=[...section.matchAll(/<td>[\s\S]*?<a href="([^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]*?<\/td>/g)].map(row=>({url:canonicalCatalogUrl(new URL(row[1],catalogUrl).toString()),name:clean(row[2])}))
  const tableRows=[...new Map(table.map(row=>[row.url,row])).values()]
  if(tableRows.length!==9)throw new Error(`${schoolName}: official Bachelor tables yielded ${tableRows.length}; expected 9.`)
  const lawMatch=html.match(/offers two flagship programs in the field of Law open to high school students:([\s\S]*?)<\/p>/i)?.[1]||''
  const lawRows=[...lawMatch.matchAll(/<a href="([^"]+)"[^>]*title="([^"]+)"[^>]*>/g)].map(row=>({url:canonicalCatalogUrl(new URL(row[1],catalogUrl).toString()),name:clean(row[2])}))
  if(lawRows.length!==2||!lawRows.some(row=>row.name==='Bachelor in Global Law')||!lawRows.some(row=>/laurea magistrale in giurisprudenza/i.test(row.name)))throw new Error(`${schoolName}: two high-school-entry law programmes not reconciled.`)
  const checkedAt=currentHongKongDate(), bachelorRows=[...tableRows,lawRows.find(row=>row.name==='Bachelor in Global Law')!]
  const records:UndergraduateProgramIdentity[]=bachelorRows.map((row,index)=>({id:`program-${schoolId}-${catalogSlug(row.name)}-${String(index+1).padStart(2,'0')}`,schoolId,officialName:row.name,degreeType:row.name==='Bachelor in Global Law'?'Bachelor in Global Law':'Bachelor of Science',subjectAreas:catalogSubjectAreas(row.name),programUrl:row.url,sourceUrl:catalogUrl,sourceName:'Bocconi official complete Bachelor of Science programs page',checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.99,note:'Exact current bachelor identity retained from Bocconi’s official Bachelor program table or the same page’s explicit high-school-entry law programme statement. Nested study plans and double-degree tracks are not promoted to separate parent degree identities.',canonicalProgramKey:row.url,catalogAcademicYear:`Live official catalogue checked ${checkedAt}`,catalogSourceUrl:catalogUrl,campus:'Milan',teachingLanguage:/economia aziendale/i.test(row.name)?['Italian']:['English'],attendanceMode:'full-time',deliveryMode:'on-campus',currentStatus:'current'}))
  const integrated=lawRows.find(row=>/laurea magistrale in giurisprudenza/i.test(row.name))!
  const exclusions:CatalogExclusion[]=[{officialName:'Integrated Master of Science in Law (Laurea magistrale in Giurisprudenza)',url:integrated.url,reason:'Five-year Integrated Master of Science in Law; open to high-school applicants but not a bachelor degree identity.'}]
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['unibocconi.it'],catalogAcademicYear:`Live official catalogue checked ${checkedAt}`,platform:'Bocconi official complete Bachelor and high-school-entry Law directory',sourceUrls:[catalogUrl,...bachelorRows.map(row=>row.url),integrated.url],checkedAt,discoveredCount:11,records,exclusions,unresolved:[],methodology:'Parsed all nine direct programme rows in the official Bachelor tables, separately reconciled the same page’s explicit two-program high-school-entry Law statement, retained the Bachelor in Global Law and explicitly excluded the five-year Integrated Master rather than misclassifying it as a bachelor.',note:'11 official undergraduate-entry degree rows = 10 verified bachelor identities + 1 explicit integrated-master exclusion + 0 unresolved.'}
  await writeCatalogAudit(resolve(process.cwd(),'docs/bocconi-undergraduate-catalog-audit.json'),result); if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: 11 = 10 verified + 1 excluded + 0 unresolved.\n`)
}
await main()
