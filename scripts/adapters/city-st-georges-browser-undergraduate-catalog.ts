import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { catalogSlug, catalogSubjectAreas, importCatalogReconciliation, type CatalogReconciliation } from '../lib/catalog-reconciliation'
import type { UndergraduateProgramIdentity } from '../../src/types'

type Evidence={sourceUrl:string;checkedAt:string;publisherCount:number;records:Array<{name:string;href:string}>}
const schoolId='catalog-united-kingdom-35'
const schoolName='City St George’s University of London'
const catalogUrl='https://www.citystgeorges.ac.uk/prospective-students/courses?collection=city%7Esp-web2020-courses&num_ranks=100&f%C2%B1Level%7Clevel%5B%5D=Undergraduate%20degree'
const evidence=JSON.parse(await readFile(resolve(process.cwd(),'docs/catalog-evidence/united-kingdom/city-st-georges/undergraduate-courses.browser.json'),'utf8')) as Evidence
const degreePattern=/\b(iBSc|BSc|BA|BEng|MEng|LLB|MSci|MOptom|MBBS|BMus|BMid|BNurs)\b(?:\s*\(Hons\))?/
const records:UndergraduateProgramIdentity[]=evidence.records.map((row,index)=>{
  const degree=row.name.match(degreePattern)?.[0]
  if(!degree)throw new Error(`${schoolId}: unresolved degree label for ${row.name}`)
  return {id:`program-${schoolId}-${catalogSlug(row.name)}-${String(index+1).padStart(3,'0')}`,schoolId,officialName:row.name,degreeType:degree,subjectAreas:catalogSubjectAreas(row.name),programUrl:row.href,sourceUrl:evidence.sourceUrl,sourceName:'City St George’s official undergraduate course finder',checkedAt:evidence.checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:0.995,note:'Exact current course row returned by the official Undergraduate degree filter.',canonicalProgramKey:row.href,catalogAcademicYear:'2026/27 and 2027/28 where published',catalogSourceUrl:catalogUrl,campus:row.href.includes('bayes.')?'Clerkenwell':'London',attendanceMode:'full-time',deliveryMode:'on-campus',currentStatus:'current'}
})
if(records.length!==evidence.publisherCount)throw new Error(`${schoolId}: official count mismatch.`)
const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['citystgeorges.ac.uk'],catalogAcademicYear:'2026/27 and 2027/28 where published',platform:'Official Funnelback undergraduate course finder',sourceUrls:[catalogUrl,...records.map(row=>row.programUrl)],checkedAt:evidence.checkedAt,discoveredCount:records.length,records,exclusions:[],unresolved:[],methodology:'Applied the official Undergraduate degree filter and requested all 100 possible results in one publisher-sorted response; reconciled the publisher-displayed 97-course denominator to 97 unique exact course URLs.',note:`${records.length} official undergraduate results = ${records.length} verified exact identities + 0 exclusions + 0 unresolved.`}
await importCatalogReconciliation(result)
process.stdout.write(`${schoolId}: ${records.length} verified + 0 excluded + 0 unresolved.\n`)
