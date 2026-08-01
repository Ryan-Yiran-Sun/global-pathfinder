import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, readOfficialOrEvidence, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'
import { parseLoughboroughUndergraduateCourses } from '../lib/loughborough-catalog-reconciliation'

const schoolId='catalog-united-kingdom-11'
const schoolName='Loughborough University'
const catalogUrl='https://www.lboro.ac.uk/study/undergraduate/courses/'
const evidencePath=resolve(process.cwd(),'docs/catalog-evidence/loughborough/undergraduate-courses.html')

const main=async()=>{
  const rows=parseLoughboroughUndergraduateCourses(await readOfficialOrEvidence(catalogUrl,evidencePath,process.argv.includes('--refresh')),catalogUrl)
  const checkedAt=currentHongKongDate()
  const records:UndergraduateProgramIdentity[]=rows.map((row,index)=>({id:`program-${schoolId}-${catalogSlug(`${row.officialName}-${row.degreeType}`)}-${String(index+1).padStart(3,'0')}`,schoolId,officialName:row.officialName,degreeType:row.degreeType,subjectAreas:catalogSubjectAreas(row.officialName),programUrl:row.programUrl,sourceUrl:catalogUrl,sourceName:'Loughborough University official A-Z of undergraduate courses',checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.99,note:'Exact course and qualification identity retained from the official 2027-entry A-Z card. Integrated master awards remain valid undergraduate-entry routes because Loughborough publishes them inside this undergraduate catalogue. Fees, campus and applicant-route requirements require their own exact official evidence.',canonicalProgramKey:row.programUrl,catalogAcademicYear:'2027 entry',catalogSourceUrl:catalogUrl,campus:'Loughborough / London if stated on the exact course page',teachingLanguage:['English'],attendanceMode:'full-time',deliveryMode:'on-campus',currentStatus:'future'}))
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['lboro.ac.uk'],catalogAcademicYear:'2027 entry',platform:'Loughborough official single-page undergraduate course list',sourceUrls:[catalogUrl],checkedAt,discoveredCount:rows.length,records,exclusions:[],unresolved:[],methodology:'Parsed every official list--courses card and its printed qualification from the dedicated 2027-entry undergraduate A-Z, asserting all 124 cards and 124 unique exact URLs. Integrated undergraduate-entry master awards are retained exactly as published. No fees or admissions fields were inferred.',note:`${rows.length} official course cards = ${records.length} verified exact undergraduate course-and-award identities + 0 excluded + 0 unresolved.`}
  await writeCatalogAudit(resolve(process.cwd(),'docs/loughborough-undergraduate-catalog-audit.json'),result)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: ${rows.length} = ${records.length} verified + 0 excluded + 0 unresolved.\n`)
}

await main()
