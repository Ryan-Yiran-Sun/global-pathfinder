import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, readOfficialOrEvidence, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'
import { parseEpflBachelorPrograms } from '../lib/epfl-catalog-reconciliation'

const schoolId='catalog-switzerland-0'
const schoolName='EPFL'
const catalogUrl='https://www.epfl.ch/education/bachelor/programs/'
const root=process.cwd()

const main=async()=>{
  const html=await readOfficialOrEvidence(catalogUrl,resolve(root,'docs/catalog-evidence/epfl/bachelors-programs.html'),process.argv.includes('--refresh'))
  const rows=parseEpflBachelorPrograms(html,catalogUrl)
  const checkedAt=currentHongKongDate()
  const records:UndergraduateProgramIdentity[]=rows.map((row,index)=>({id:`program-${schoolId}-${catalogSlug(row.officialName)}-${String(index+1).padStart(3,'0')}`,schoolId,officialName:row.officialName,degreeType:'Bachelor programme',subjectAreas:catalogSubjectAreas(row.officialName),programUrl:row.programUrl,sourceUrl:catalogUrl,sourceName:'EPFL official Bachelor’s programs directory',checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.99,note:'Exact current bachelor programme retained from the complete official Bachelor’s programs page. Teaching language, fees and application fields are intentionally left for their own official evidence instead of being inferred from institution-wide rules.',canonicalProgramKey:row.programUrl,catalogAcademicYear:`Live official catalogue checked ${checkedAt}`,catalogSourceUrl:catalogUrl,campus:'Lausanne',teachingLanguage:[],attendanceMode:'unknown',deliveryMode:'unknown',currentStatus:'current'}))
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['epfl.ch'],catalogAcademicYear:`Live official catalogue checked ${checkedAt}`,platform:'EPFL official single-page Bachelor programme directory',sourceUrls:[catalogUrl],checkedAt,discoveredCount:records.length,records,exclusions:[],unresolved:[],methodology:'Scoped the official Bachelor’s programs page, retained every unique exact programme link beneath /education/bachelor/programs/, and excluded only the directory self-link and navigation outside that programme section.',note:'13 official programme links = 13 verified exact bachelor identities + 0 exclusions + 0 unresolved.'}
  await writeCatalogAudit(resolve(root,'docs/epfl-undergraduate-catalog-audit.json'),result)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: ${records.length} = ${records.length} verified + 0 excluded + 0 unresolved.\n`)
}

await main()
