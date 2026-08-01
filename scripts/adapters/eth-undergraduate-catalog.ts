import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

const schoolId='eth',schoolName='ETH Zurich',catalogUrl='https://ethz.ch/en/studies/bachelor/bachelors-degree-programmes.html'
const decode=(value:string)=>value.replace(/&amp;/g,'&').replace(/&#39;|&apos;/g,"'").replace(/&nbsp;/g,' ').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim()

export const parseEthBachelorProgrammes=(html:string)=>{
  const section=html.match(/<h2>Bachelor’s degree programmes are divided into the following areas:<\/h2>([\s\S]*?)<img\b[^>]*alt="Degree Programmes"/i)?.[1]
  if(!section)throw new Error('ETH: bachelor programme section missing.')
  const rows:Array<{officialName:string;programUrl:string}>=[]
  const pattern=/<a\s+class="eth-link"\s+href="([^"]*\/bachelors-degree-programmes\/[^"]+\.html)"[^>]*>([\s\S]*?)<\/a>/gi
  for(const match of section.matchAll(pattern))rows.push({programUrl:new URL(match[1],'https://ethz.ch').toString(),officialName:decode(match[2])})
  return [...new Map(rows.map(row=>[row.programUrl,row])).values()]
}

const main=async()=>{
  const html=await readFile(resolve(process.cwd(),'docs/catalog-evidence/next-batch/eth-bachelor-programmes.html'),'utf8'),rows=parseEthBachelorProgrammes(html)
  if(rows.length!==23||new Set(rows.map(row=>row.programUrl)).size!==23)throw new Error(`${schoolName}: expected 23 unique official programme links, found ${rows.length}.`)
  const checkedAt=currentHongKongDate()
  const records:UndergraduateProgramIdentity[]=rows.map((row,index)=>({id:`program-${schoolId}-${catalogSlug(row.officialName)}-${String(index+1).padStart(3,'0')}`,schoolId,officialName:row.officialName,degreeType:'Bachelor programme',subjectAreas:catalogSubjectAreas(row.officialName),programUrl:row.programUrl,sourceUrl:catalogUrl,sourceName:'ETH Zurich official complete Bachelor’s degree programmes directory',checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.99,note:'Exact current bachelor programme retained from the institution-wide official directory. ETH explicitly states that all bachelor programmes begin in German; fees and application evidence are maintained separately.',canonicalProgramKey:row.programUrl,catalogAcademicYear:`Live official catalogue checked ${checkedAt}`,catalogSourceUrl:catalogUrl,campus:'Zurich',teachingLanguage:['German'],attendanceMode:'full-time',deliveryMode:'on-campus',currentStatus:'current'}))
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['ethz.ch'],catalogAcademicYear:`Live official catalogue checked ${checkedAt}`,platform:'ETH Zurich AEM single-page complete Bachelor directory',sourceUrls:[catalogUrl,...records.map(record=>record.programUrl)],checkedAt,discoveredCount:23,records,exclusions:[],unresolved:[],methodology:'Scoped the official page section explicitly titled “Bachelor’s degree programmes are divided into the following areas”, retained every unique exact programme link in its five published subject groups, and asserted the full 23-link denominator.',note:'23 official Bachelor programme links = 23 verified exact identities + 0 exclusions + 0 unresolved.'}
  await writeCatalogAudit(resolve(process.cwd(),'docs/eth-undergraduate-catalog-audit.json'),result);if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: 23 = 23 verified + 0 excluded + 0 unresolved.\n`)
}
if(process.argv[1]?.endsWith('eth-undergraduate-catalog.ts'))await main()
