import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, readOfficialOrEvidence, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'
import { parseErasmusBachelorPage, parseRadboudBachelorPage, type DrupalStudyFinderPage } from '../lib/drupal-study-finder-reconciliation'

type Configuration={
  schoolId:string
  schoolName:string
  catalogUrl:string
  expectedDomains:string[]
  expectedTotal:number
  pageSize:number
  pages:number
  evidenceDirectory:string
  auditPath:string
  parser:(html:string,catalogUrl:string,pageIndex:number)=>DrupalStudyFinderPage
}

const configurations:Record<string,Configuration>={
  erasmus:{schoolId:'catalog-netherlands-1',schoolName:'Erasmus University Rotterdam',catalogUrl:'https://www.eur.nl/en/education/bachelor/overview',expectedDomains:['eur.nl'],expectedTotal:28,pageSize:10,pages:3,evidenceDirectory:'docs/catalog-evidence/erasmus/bachelor-overview',auditPath:'docs/erasmus-undergraduate-catalog-audit.json',parser:parseErasmusBachelorPage},
  radboud:{schoolId:'catalog-netherlands-6',schoolName:'Radboud University',catalogUrl:'https://www.ru.nl/en/education/bachelors/overview',expectedDomains:['ru.nl'],expectedTotal:52,pageSize:20,pages:3,evidenceDirectory:'docs/catalog-evidence/radboud/bachelor-overview',auditPath:'docs/radboud-undergraduate-catalog-audit.json',parser:parseRadboudBachelorPage},
}

const key=process.argv.find(argument=>argument.startsWith('--institution='))?.slice('--institution='.length)
if(!key||!configurations[key])throw new Error(`Usage: tsx scripts/adapters/drupal-study-finder-undergraduate-catalog.ts --institution=${Object.keys(configurations).join('|')}`)
const configuration=configurations[key]
const root=process.cwd()
const refresh=process.argv.includes('--refresh')

const main=async()=>{
  const pages=await Promise.all(Array.from({length:configuration.pages},async(_,pageIndex)=>{
    const url=`${configuration.catalogUrl}?page=${pageIndex}`
    const evidencePath=resolve(root,configuration.evidenceDirectory,`page-${String(pageIndex+1).padStart(2,'0')}.html`)
    const html=await readOfficialOrEvidence(url,evidencePath,refresh)
    return {url,pageIndex,parsed:configuration.parser(html,configuration.catalogUrl,pageIndex)}
  }))
  for(const {pageIndex,parsed} of pages){
    const expectedStart=pageIndex*configuration.pageSize+1
    const expectedEnd=Math.min(configuration.expectedTotal,expectedStart+configuration.pageSize-1)
    if(parsed.publishedTotal!==configuration.expectedTotal)throw new Error(`${configuration.schoolName}: official total changed to ${parsed.publishedTotal}; expected ${configuration.expectedTotal}.`)
    if(parsed.displayedStart!==expectedStart||parsed.displayedEnd!==expectedEnd)throw new Error(`${configuration.schoolName}: page ${pageIndex+1} range is ${parsed.displayedStart}-${parsed.displayedEnd}; expected ${expectedStart}-${expectedEnd}.`)
    if(parsed.rows.length!==expectedEnd-expectedStart+1)throw new Error(`${configuration.schoolName}: page ${pageIndex+1} yielded ${parsed.rows.length} rows; expected ${expectedEnd-expectedStart+1}.`)
  }
  const rows=pages.flatMap(page=>page.parsed.rows)
  const byUrl=new Map<string,(typeof rows)[number]>()
  for(const row of rows){
    const current=byUrl.get(row.programUrl)
    if(current&&current.officialName!==row.officialName)throw new Error(`${configuration.schoolName}: one official URL has conflicting names ${current.officialName} / ${row.officialName}.`)
    byUrl.set(row.programUrl,row)
  }
  if(byUrl.size!==configuration.expectedTotal)throw new Error(`${configuration.schoolName}: ${rows.length} official rows reconcile to ${byUrl.size} unique URLs; expected ${configuration.expectedTotal}.`)
  const checkedAt=currentHongKongDate()
  const records:UndergraduateProgramIdentity[]=[...byUrl.values()].map((row,index)=>({
    id:`program-${configuration.schoolId}-${catalogSlug(row.officialName)}-${String(index+1).padStart(3,'0')}`,
    schoolId:configuration.schoolId,
    officialName:row.officialName,
    degreeType:row.degreeType,
    subjectAreas:catalogSubjectAreas(row.officialName),
    programUrl:row.programUrl,
    sourceUrl:configuration.catalogUrl,
    sourceName:`${configuration.schoolName} official complete bachelor overview`,
    checkedAt,
    status:'verified-identity',
    discoveryMethod:'official-course-catalog',
    confidence:.99,
    note:`Exact current bachelor identity retained from the institution-wide official directory${row.duration?`; listed duration: ${row.duration}`:''}. Language is retained only when displayed by the official card. Fees and application fields require separate project-page evidence.`,
    canonicalProgramKey:row.programUrl,
    catalogAcademicYear:`Live official catalogue checked ${checkedAt}`,
    catalogSourceUrl:configuration.catalogUrl,
    campus:'Confirm on exact program page',
    teachingLanguage:row.teachingLanguage,
    attendanceMode:'unknown',
    deliveryMode:'unknown',
    currentStatus:'current',
  }))
  const sourceUrls=pages.map(page=>page.url)
  const result:CatalogReconciliation={schoolId:configuration.schoolId,schoolName:configuration.schoolName,catalogUrl:configuration.catalogUrl,expectedDomains:configuration.expectedDomains,catalogAcademicYear:`Live official catalogue checked ${checkedAt}`,platform:'Drupal official study finder with published result total and pagination',sourceUrls,checkedAt,discoveredCount:records.length,records,exclusions:[],unresolved:[],methodology:`Fetched all ${configuration.pages} pages of the institution-wide official bachelor finder concurrently, asserted every published page range and the ${configuration.expectedTotal}-result denominator, then reconciled exact official names and URLs without expanding tracks or translating programme identities.`,note:`${records.length} published bachelor rows = ${records.length} verified exact identities + 0 exclusions + 0 unresolved.`}
  await writeCatalogAudit(resolve(root,configuration.auditPath),result)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${configuration.schoolName}: ${records.length} = ${records.length} verified + 0 excluded + 0 unresolved across ${configuration.pages} cached official pages.\n`)
}

await main()
