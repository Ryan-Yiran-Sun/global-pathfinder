import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { catalogSlug, catalogSubjectAreas, importCatalogReconciliation, type CatalogReconciliation } from '../lib/catalog-reconciliation'
import type { UndergraduateProgramIdentity } from '../../src/types'

type Evidence={sourceUrl:string;checkedAt:string;records:Array<{name:string;href:string;text:string}>}
const schoolId='catalog-singapore-1'
const schoolName='Singapore Institute of Technology'
const catalogUrl='https://www.singaporetech.edu.sg/undergraduate-programmes'
const evidence=JSON.parse(await readFile(resolve(process.cwd(),'docs/catalog-evidence/singapore/sit/undergraduate-programmes.browser.json'),'utf8')) as Evidence
const records:UndergraduateProgramIdentity[]=evidence.records.map((row,index)=>({id:`program-${schoolId}-${catalogSlug(row.name)}-${String(index+1).padStart(3,'0')}`,schoolId,officialName:row.name,degreeType:'Bachelor degree',subjectAreas:catalogSubjectAreas(row.name),programUrl:row.href,sourceUrl:evidence.sourceUrl,sourceName:'Singapore Institute of Technology official Undergraduate Programmes directory',checkedAt:evidence.checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:0.995,note:`Exact programme card in the official undergraduate directory. ${row.text}`,canonicalProgramKey:row.href,catalogAcademicYear:'Current official catalog',catalogSourceUrl:catalogUrl,campus:'Singapore',attendanceMode:'full-time',deliveryMode:'on-campus',currentStatus:'current'}))
const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['singaporetech.edu.sg'],catalogAcademicYear:'Current official catalog',platform:'Official Drupal undergraduate programme directory',sourceUrls:[catalogUrl,...records.map(row=>row.programUrl)],checkedAt:evidence.checkedAt,discoveredCount:records.length,records,exclusions:[],unresolved:[],methodology:'Read every unique programme card rendered by the official Undergraduate Programmes directory, excluding the separately presented non-degree talent-programme, minors and FAQ navigation tiles.',note:`${records.length} official degree cards = ${records.length} verified exact undergraduate identities + 0 exclusions + 0 unresolved.`}
await importCatalogReconciliation(result)
process.stdout.write(`${schoolId}: ${records.length} verified + 0 excluded + 0 unresolved.\n`)
