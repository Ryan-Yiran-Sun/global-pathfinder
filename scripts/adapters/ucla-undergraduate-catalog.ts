import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import {
  catalogSlug,
  catalogSubjectAreas,
  currentHongKongDate,
  importCatalogReconciliation,
  type CatalogExclusion,
  type CatalogReconciliation,
  writeCatalogAudit,
} from '../lib/catalog-reconciliation'

const schoolId='catalog-united-states-8'
const schoolName='University of California Los Angeles'
const catalogUrl='https://catalog.registrar.ucla.edu/sitemap.xml'
const evidencePath=resolve(process.cwd(),'docs/catalog-evidence/ucla/2026-major-pages.official.json')
const auditPath=resolve(process.cwd(),'docs/ucla-undergraduate-catalog-audit.json')
const expectedDiscovered=310
const expectedUndergraduate=145

type Evidence={checkedAt:string;catalogAcademicYear:string;sitemapIndexUrl:string;sitemapLastmod:string;discoveredCount:number;rows:Array<{url:string;title:string;degreeLevel:string;degreeObjective:string}>}

const degree=(objective:string)=>objective==='Bachelor of Arts'?'BA':objective==='Bachelor of Science'?'BS':objective==='Bachelor of Music'?'BM':objective

const main=async()=>{
  const evidence=JSON.parse(await readFile(evidencePath,'utf8')) as Evidence
  if(evidence.discoveredCount!==expectedDiscovered||evidence.rows.length!==expectedDiscovered)throw new Error(`${schoolName}: expected ${expectedDiscovered} unique 2026 major pages, received ${evidence.rows.length}.`)
  if(evidence.sitemapIndexUrl!==catalogUrl||evidence.sitemapLastmod!=='2026-07-06')throw new Error(`${schoolName}: official sitemap identity or edition marker changed.`)
  const urls=new Set(evidence.rows.map(row=>row.url.toLowerCase()))
  if(urls.size!==expectedDiscovered)throw new Error(`${schoolName}: 2026 sitemap major URLs are not unique.`)
  const undergraduate=evidence.rows.filter(row=>row.degreeLevel==='Undergraduate')
  if(undergraduate.length!==expectedUndergraduate)throw new Error(`${schoolName}: expected ${expectedUndergraduate} page-classified undergraduate majors, received ${undergraduate.length}.`)
  const unexpected=evidence.rows.filter(row=>!['Undergraduate','Graduate'].includes(row.degreeLevel))
  if(unexpected.length)throw new Error(`${schoolName}: ${unexpected.length} major pages have an unrecognized degree level.`)
  const checkedAt=currentHongKongDate()
  const records:UndergraduateProgramIdentity[]=undergraduate.map((row,index)=>({
    id:`program-${schoolId}-${catalogSlug(row.title)}-${String(index+1).padStart(3,'0')}`,
    schoolId,officialName:row.title,degreeType:degree(row.degreeObjective),subjectAreas:catalogSubjectAreas(row.title),
    programUrl:row.url,sourceUrl:catalogUrl,sourceName:'UCLA official 2026–27 CourseLoop catalog sitemap and exact major pages',checkedAt,
    status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.999,
    note:`Exact current undergraduate major identity retained because the official exact page classifies Degree Level as Undergraduate and Degree Objective as ${row.degreeObjective}.`,
    canonicalProgramKey:row.url,catalogAcademicYear:'2026–27',catalogSourceUrl:catalogUrl,campus:'UCLA',teachingLanguage:['English'],attendanceMode:'full-time',deliveryMode:'on-campus',currentStatus:'current',
  }))
  const exclusions:CatalogExclusion[]=evidence.rows.filter(row=>row.degreeLevel==='Graduate').map(row=>({officialName:row.title,url:row.url,reason:`Official exact major page classifies Degree Level as Graduate and Degree Objective as ${row.degreeObjective}; outside school-leaver undergraduate scope.`}))
  const result:CatalogReconciliation={
    schoolId,schoolName,catalogUrl,expectedDomains:['catalog.registrar.ucla.edu'],catalogAcademicYear:'2026–27',
    platform:'UCLA CourseLoop official sitemap plus exact-page Degree Level classification',sourceUrls:[catalogUrl,...evidence.rows.map(row=>row.url)],checkedAt,
    discoveredCount:expectedDiscovered,records,exclusions,unresolved:[],
    methodology:'Enumerated every unique /major/2026/ URL in all ten full sitemap partitions published by the official UCLA catalog, fetched every exact official page concurrently, and classified it solely from the embedded official Degree Level and Degree Objective fields. Graduate pages remain explicit denominator exclusions; no credential was inferred from URL text.',
    note:`${expectedDiscovered} unique official 2026 major pages = ${records.length} exact undergraduate identities + ${exclusions.length} page-confirmed graduate exclusions + 0 unresolved. The sitemap contained three duplicate URL occurrences across partitions, removed before the unique-page denominator.`,
  }
  await writeCatalogAudit(auditPath,result)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: ${expectedDiscovered} = ${records.length} verified + ${exclusions.length} excluded + 0 unresolved.\n`)
}

await main()
