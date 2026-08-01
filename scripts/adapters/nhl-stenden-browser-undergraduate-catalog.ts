import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { catalogSlug, catalogSubjectAreas, importCatalogReconciliation, type CatalogReconciliation } from '../lib/catalog-reconciliation'
import type { UndergraduateProgramIdentity } from '../../src/types'
type Evidence={sourceUrl:string;checkedAt:string;publisherCount:number;bachelorFilterCount:number;records:Array<{name:string;href:string}>}
const schoolId='catalog-netherlands-17',schoolName='NHL Stenden University of Applied Sciences',catalogUrl='https://www.nhlstenden.com/en/courses'
const evidence=JSON.parse(await readFile(resolve(process.cwd(),'docs/catalog-evidence/netherlands/nhl-stenden/courses.browser.json'),'utf8')) as Evidence
const isExcluded=(name:string)=>/\(Master\)|Master's|\(AD\)/i.test(name)
const accepted=evidence.records.filter(row=>!isExcluded(row.name))
const exclusions=evidence.records.filter(row=>isExcluded(row.name)).map(row=>({officialName:row.name,url:row.href,reason:/\(AD\)/i.test(row.name)?'Associate Degree, not bachelor.':'Master’s degree, not bachelor.'}))
const records:UndergraduateProgramIdentity[]=accepted.map((row,index)=>({id:`program-${schoolId}-${catalogSlug(row.name)}-${String(index+1).padStart(3,'0')}`,schoolId,officialName:row.name,degreeType:'Bachelor',subjectAreas:catalogSubjectAreas(row.name),programUrl:row.href,sourceUrl:evidence.sourceUrl,sourceName:'NHL Stenden official Course overview',checkedAt:evidence.checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:0.995,note:'Exact bachelor programme in the official English course overview.',canonicalProgramKey:row.href,catalogAcademicYear:'Current official catalog',catalogSourceUrl:catalogUrl,campus:'Netherlands',teachingLanguage:['English'],attendanceMode:'full-time',deliveryMode:'on-campus',currentStatus:'current'}))
if(evidence.records.length!==evidence.publisherCount||records.length!==evidence.bachelorFilterCount)throw new Error(`${schoolId}: official denominator mismatch.`)
const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['nhlstenden.com'],catalogAcademicYear:'Current official catalog',platform:'Official Drupal paginated course overview',sourceUrls:[catalogUrl,...evidence.records.map(x=>x.href)],checkedAt:evidence.checkedAt,discoveredCount:evidence.publisherCount,records,exclusions,unresolved:[],methodology:'Read both pages of the official English Course overview and reconciled the publisher-displayed 29 degrees and Bachelor facet count of 19; explicitly excluded master and associate-degree rows.',note:`29 official course rows = ${records.length} bachelor identities + ${exclusions.length} explicit non-bachelor exclusions + 0 unresolved.`}
await importCatalogReconciliation(result)
process.stdout.write(`${schoolId}: 29 = ${records.length} verified + ${exclusions.length} excluded + 0 unresolved.\n`)
