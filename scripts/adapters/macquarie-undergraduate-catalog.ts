import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { canonicalCatalogUrl, catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, type CatalogExclusion, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

type Row={title:string;code:string;lines:string[];uri:string}
type Evidence={officialSearchTotal:number;pages:number;results:Row[]}
const schoolId='macquarie'
const schoolName='Macquarie University'
const catalogUrl='https://coursehandbook.mq.edu.au/search?ct=course&siteYear=2026'
const apiUrl='https://coursehandbook.mq.edu.au/api/search/search-academic-items'
const evidencePath=resolve(process.cwd(),'docs/catalog-evidence/macquarie/handbook-course-search-2020-2027.official.json')
const searchTotal=1484
const publishedYear='2026'
const expectedYearTotal=176

const main=async()=>{
  const evidence=JSON.parse(await readFile(evidencePath,'utf8')) as Evidence
  if(evidence.officialSearchTotal!==searchTotal||evidence.pages!==15||evidence.results.length!==searchTotal)throw new Error(`${schoolName}: expected the complete ${searchTotal}-row official Handbook course search across 15 pages.`)
  const yearRows=new Map<string,Row>()
  for(const row of evidence.results.filter(row=>row.uri.startsWith(`/${publishedYear}/courses/`)))yearRows.set(row.uri,row)
  const rows=[...yearRows.values()]
  if(rows.length!==expectedYearTotal)throw new Error(`${schoolName}: expected ${expectedYearTotal} unique ${publishedYear} course identities from the complete official search, received ${rows.length}.`)
  if(rows.some(row=>!row.title||!row.code||!row.lines.includes('Course')))throw new Error(`${schoolName}: one or more official ${publishedYear} course rows lacks its exact title, code, or Course classification.`)
  const checkedAt=currentHongKongDate()
  const records:UndergraduateProgramIdentity[]=[]
  const exclusions:CatalogExclusion[]=[]
  for(const [index,row] of rows.entries()){
    const programUrl=canonicalCatalogUrl(new URL(row.uri,'https://coursehandbook.mq.edu.au').toString())
    const undergraduate=row.lines.includes('Undergraduate')
    if(!undergraduate||!/^Bachelor\b/i.test(row.title)){
      exclusions.push({officialName:row.title,url:programUrl,reason:!undergraduate?`Official ${publishedYear} course is classified ${row.lines.filter(line=>line!=='Course').join(', ')||'outside Undergraduate'}`:'Undergraduate Diploma award without a Bachelor degree'})
      continue
    }
    records.push({id:`program-macquarie-${String(index+1).padStart(3,'0')}-${catalogSlug(row.title)}`,schoolId,officialName:row.title,degreeType:/Honours/i.test(row.title)?'Bachelor honours degree':'Bachelor degree',subjectAreas:catalogSubjectAreas(row.title),programUrl,sourceUrl:catalogUrl,sourceName:'Macquarie University official CourseLoop Handbook search',checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.99,note:`Exact ${publishedYear} Handbook identity retained from the complete official course search. Official course code: ${row.code}. Delivery variants such as OUA and NMJI remain separate because Macquarie publishes distinct course codes and URLs. Fees and applicant-specific requirements remain separate field-level evidence.`,canonicalProgramKey:programUrl,catalogAcademicYear:`Macquarie University Handbook ${publishedYear}`,catalogSourceUrl:catalogUrl,campus:'Confirm on exact Handbook course page',teachingLanguage:['English'],attendanceMode:'unknown',deliveryMode:/OUA/i.test(row.title)?'online':'unknown',currentStatus:'current'})
  }
  if(records.length+exclusions.length!==expectedYearTotal)throw new Error(`${schoolName}: reconciliation invariant failed.`)
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['coursehandbook.mq.edu.au'],catalogAcademicYear:`Macquarie University Handbook ${publishedYear}`,platform:'Macquarie CourseLoop complete official Handbook search',sourceUrls:[catalogUrl,apiUrl],checkedAt,discoveredCount:expectedYearTotal,records,exclusions,unresolved:[],methodology:`Reproduced the official CourseLoop Handbook course search in deterministic 100-row pages until all ${searchTotal} published cross-edition results were collected, isolated every unique /${publishedYear}/courses/ identity, asserted the resulting ${expectedYearTotal}-course edition denominator, retained every row explicitly classified Undergraduate whose title awards a Bachelor degree, and assigned an explicit exclusion to the Undergraduate diploma and every postgraduate course.`,note:`${expectedYearTotal} complete official ${publishedYear} Handbook course identities = ${records.length} verified Bachelor identities + ${exclusions.length} diploma or non-undergraduate exclusions + 0 unresolved. The partially published 2027 edition is not substituted for the complete ${publishedYear} edition.`}
  await writeCatalogAudit(resolve(process.cwd(),'docs/macquarie-undergraduate-catalog-audit.json'),result)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: ${expectedYearTotal} = ${records.length} verified + ${exclusions.length} excluded + 0 unresolved.\n`)
}
await main()
