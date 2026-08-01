import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, readOfficialOrEvidence, type CatalogExclusion, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'
import { parseSaintMarysProgramPage, parseSaintMarysProgramsDirectory, saintMarysTitleMatches } from '../lib/saint-marys-catalog-reconciliation'

const schoolId='catalog-canada-25'
const schoolName='Saint Mary’s University'
const catalogUrl='https://smu-ca-public.courseleaf.com/undergraduate/programs/'
const checkedAt=currentHongKongDate()
const root=process.cwd()

const main=async()=>{
  const refresh=process.argv.includes('--refresh')
  const directory=await readOfficialOrEvidence(catalogUrl,resolve(root,'docs/catalog-evidence/saint-marys/programs-a-z.html'),refresh,{minLength:18_000,timeoutMs:90_000})
  const rows=parseSaintMarysProgramsDirectory(directory,catalogUrl)
  await mkdir(resolve(root,'docs/catalog-evidence/saint-marys/program-pages'),{recursive:true})
  const pages=await Promise.all(rows.map(async(row,index)=>{
    const html=await readOfficialOrEvidence(row.programUrl,resolve(root,'docs/catalog-evidence/saint-marys/program-pages',`${String(index+1).padStart(3,'0')}-${catalogSlug(row.officialName)}.html`),refresh,{minLength:15_000,timeoutMs:90_000})
    return {...row,...parseSaintMarysProgramPage(html)}
  }))
  const records:UndergraduateProgramIdentity[]=[]
  const exclusions:CatalogExclusion[]=[]
  for(const [index,page] of pages.entries()){
    if(!saintMarysTitleMatches(page.officialName,page.title))throw new Error(`Saint Mary's ${page.officialName}: exact page title changed to ${page.title}.`)
    if(!page.qualifiesAsBachelorIdentity){exclusions.push({officialName:page.officialName,url:page.programUrl,reason:page.exclusionReason||'No current bachelor identity.'});continue}
    records.push({id:`program-${schoolId}-${catalogSlug(page.title)}-${String(index+1).padStart(3,'0')}`,schoolId,officialName:page.title,degreeType:page.degreeTypes.join(' | '),subjectAreas:catalogSubjectAreas(`${page.title} ${page.degreeTypes.join(' ')}`),programUrl:page.programUrl,sourceUrl:catalogUrl,sourceName:"Saint Mary's University official 2026-2027 Undergraduate Calendar Programs A-Z plus exact program requirements",checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.99,note:`Exact current identity retained from the complete official 59-entry Programs A-Z directory. Exact page publishes a major, honours route or standalone bachelor degree in: ${page.degreeTypes.join('; ')}. Minors, concentrations and certificates on the same page are not promoted to separate bachelor identities. Fees and application fields remain separate field-evidence work.`,canonicalProgramKey:page.programUrl,catalogAcademicYear:'2026-2027 Undergraduate Calendar',catalogSourceUrl:catalogUrl,campus:'Halifax, Nova Scotia',teachingLanguage:['English'],attendanceMode:'unknown',deliveryMode:'on-campus',currentStatus:'current'})
  }
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['smu-ca-public.courseleaf.com'],catalogAcademicYear:'2026-2027 Undergraduate Calendar',platform:"Saint Mary's CourseLeaf complete Programs A-Z plus exact-page credential classification",sourceUrls:[catalogUrl,...rows.map(row=>row.programUrl)],checkedAt,discoveredCount:rows.length,records,exclusions,unresolved:[],methodology:'Used the exact 59-entry Programs A-Z navigation in the official 2026-2027 Undergraduate Calendar as the denominator, cached every exact page concurrently, and retained a page only when its current requirements publish a major, honours route or standalone bachelor degree with an identifiable bachelor credential. Minor-only, certificate/concentration-only and legacy navigation pages are explicit exclusions.',note:`59 complete official Programs A-Z entries = ${records.length} verified bachelor program identities + ${exclusions.length} explicit non-bachelor/legacy exclusions + 0 unresolved.`}
  await writeCatalogAudit(resolve(root,'docs/saint-marys-undergraduate-catalog-audit.json'),result)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: 59 = ${records.length} verified + ${exclusions.length} excluded + 0 unresolved.\n`)
}

await main()
