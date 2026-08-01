import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { canonicalCatalogUrl, catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, type CatalogExclusion, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

const schoolId='oxford',schoolName='University of Oxford',catalogUrl='https://www.ox.ac.uk/admissions/undergraduate/courses/undergraduate-course-listing-a-z',expectedTotal=52
const clean=(value:string)=>value.replace(/&amp;/g,'&').replace(/&#039;/g,"'").replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim()
const main=async()=>{
 const html=await readFile(resolve(process.cwd(),'docs/catalog-evidence/oxford/undergraduate-a-z.rendered-table.official.html'),'utf8')
 const rows=[...new Map([...html.matchAll(/<a[^>]+href="([^"]*\/admissions\/undergraduate\/courses\/course-listing\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/g)].map(match=>{const url=canonicalCatalogUrl(new URL(match[1],catalogUrl).toString());return [url,{name:clean(match[2]),url}]})).values()]
 if(rows.length!==expectedTotal)throw new Error(`${schoolName}: expected ${expectedTotal} official A-Z rows, found ${rows.length}.`)
 const checkedAt=currentHongKongDate(),records:UndergraduateProgramIdentity[]=[],exclusions:CatalogExclusion[]=[]
 rows.forEach((row,index)=>{
  if(row.name==='Medicine (graduate entry)'){exclusions.push({officialName:row.name,url:row.url,reason:'Official A-Z row explicitly identifies a graduate-entry Medicine route.'});return}
  records.push({id:`program-${schoolId}-${catalogSlug(row.name)}-${String(index+1).padStart(2,'0')}`,schoolId,officialName:row.name,degreeType:/^Foundation Year/.test(row.name)?'Foundation Year':'Oxford undergraduate course',subjectAreas:catalogSubjectAreas(row.name),programUrl:row.url,sourceUrl:catalogUrl,sourceName:'University of Oxford official undergraduate courses A-Z',checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.999,note:'Exact current identity retained from Oxford’s official complete undergraduate A-Z. Course-specific award, tests, written work, portfolio, fees and deadlines remain separate exact-page evidence fields.',canonicalProgramKey:row.url,catalogAcademicYear:`Live official A-Z checked ${checkedAt}`,catalogSourceUrl:catalogUrl,campus:'Oxford',teachingLanguage:['English'],attendanceMode:'full-time',deliveryMode:'on-campus',currentStatus:'current'})
 })
 const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['ox.ac.uk'],catalogAcademicYear:`Live official A-Z checked ${checkedAt}`,platform:'Oxford official undergraduate course listing A-Z',sourceUrls:[catalogUrl,...rows.map(row=>row.url)],checkedAt,discoveredCount:rows.length,records,exclusions,unresolved:[],methodology:'Enumerated every exact link in the official Undergraduate course listing A-Z, asserted 52 unique course URLs, retained all school-leaver undergraduate and foundation-year routes, and explicitly excluded the sole row labelled graduate entry.',note:`52 official A-Z rows = ${records.length} verified undergraduate-entry routes + ${exclusions.length} explicit graduate-entry exclusion + 0 unresolved.`}
 await writeCatalogAudit(resolve(process.cwd(),'docs/oxford-undergraduate-catalog-audit.json'),result);if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result);process.stdout.write(`${schoolName}: 52 = ${records.length} verified + ${exclusions.length} excluded + 0 unresolved.\n`)
}
await main()
