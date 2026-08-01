import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, readOfficialOrEvidence, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

const schoolId='catalog-singapore-0', schoolName='Singapore University of Technology and Design', catalogUrl='https://www.sutd.edu.sg/education/undergraduate/majors/', expectedTotal=5
const clean=(value:string)=>value.replace(/<[^>]+>/g,' ').replace(/&amp;/g,'&').replace(/&nbsp;/g,' ').replace(/\s+/g,' ').trim()
const main=async()=>{
  const html=await readOfficialOrEvidence(catalogUrl,resolve(process.cwd(),'docs/catalog-evidence/sutd/undergraduate-majors.html'),process.argv.includes('--refresh'),{minLength:300_000,timeoutMs:90_000})
  if(!/currently offers five undergraduate programmes/i.test(html))throw new Error(`${schoolName}: published five-program denominator missing.`)
  const rows=[...html.matchAll(/<a href="([^"]+)"[^>]*>(Bachelor of (?:Science|Engineering) \([^<]+\))<\/a>/gi)].map(row=>({url:new URL(row[1],catalogUrl).toString(),name:clean(row[2])}))
  const unique=[...new Map(rows.map(row=>[row.url,row])).values()]
  if(unique.length!==expectedTotal)throw new Error(`${schoolName}: ${unique.length} exact bachelor rows != ${expectedTotal} published programmes.`)
  const checkedAt=currentHongKongDate(), records:UndergraduateProgramIdentity[]=unique.map((row,index)=>({id:`program-${schoolId}-${catalogSlug(row.name)}-${index+1}`,schoolId,officialName:row.name,degreeType:row.name.match(/^Bachelor of [^(]+/)?.[0].trim()||'Bachelor degree',subjectAreas:catalogSubjectAreas(row.name),programUrl:row.url,sourceUrl:catalogUrl,sourceName:'SUTD official undergraduate majors directory',checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.99,note:'Exact bachelor identity retained from the official directory whose overview explicitly publishes a denominator of five current undergraduate programmes. Fees and application fields remain separate exact-page evidence.',canonicalProgramKey:row.url,catalogAcademicYear:`Live official directory checked ${checkedAt}`,catalogSourceUrl:catalogUrl,campus:'Singapore',teachingLanguage:['English'],attendanceMode:'full-time',deliveryMode:'on-campus',currentStatus:'current'}))
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['sutd.edu.sg'],catalogAcademicYear:`Live official directory checked ${checkedAt}`,platform:'SUTD official complete undergraduate majors directory',sourceUrls:[catalogUrl,...records.map(row=>row.programUrl)],checkedAt,discoveredCount:expectedTotal,records,exclusions:[],unresolved:[],methodology:'Asserted the institution-published denominator of five current undergraduate programmes, extracted every linked Bachelor of Science or Bachelor of Engineering identity, and reconciled all five exact official URLs.',note:'5 published undergraduate programmes = 5 verified exact identities + 0 exclusions + 0 unresolved.'}
  await writeCatalogAudit(resolve(process.cwd(),'docs/sutd-undergraduate-catalog-audit.json'),result); if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: 5 = 5 verified + 0 excluded + 0 unresolved.\n`)
}
await main()
