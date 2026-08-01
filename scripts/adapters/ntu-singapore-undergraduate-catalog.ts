import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, readOfficialJsonOrEvidence, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

type ApiItem={title:string;url:string;tag:string|null;description:string|null;target:string|null}
type ApiResponse={totalPages:number;totalItems:number;items:ApiItem[]}
const root=process.cwd(),schoolId='ntu-sg',schoolName='Nanyang Technological University'
const catalogUrl='https://www.ntu.edu.sg/admissions/undergraduate-programmes'
const endpoint='https://www.ntu.edu.sg/admissions/undergraduate-programmes/GetProgrammes/'
const evidenceDirectory=resolve(root,'docs/catalog-evidence/singapore/ntu/current-undergraduate-programmes-api')
const checkedAt=currentHongKongDate()

const main=async()=>{
  const refresh=process.argv.includes('--refresh')
  const first=JSON.parse(await readOfficialJsonOrEvidence(`${endpoint}?page=1`,resolve(evidenceDirectory,'page-01.json'),refresh,{minLength:5_000,timeoutMs:90_000})) as ApiResponse
  if(first.totalPages!==22||first.totalItems!==219||first.items.length!==10)throw new Error(`NTU: expected official denominator 22 pages / 219 items / 10 first-page rows; found ${first.totalPages}/${first.totalItems}/${first.items.length}.`)
  const pages=await Promise.all(Array.from({length:first.totalPages-1},async(_,offset)=>{
    const page=offset+2
    return JSON.parse(await readOfficialJsonOrEvidence(`${endpoint}?page=${page}`,resolve(evidenceDirectory,`page-${String(page).padStart(2,'0')}.json`),refresh,{minLength:3_000,timeoutMs:90_000})) as ApiResponse
  }))
  const payloads=[first,...pages]
  for(const [index,payload] of payloads.entries())if(payload.totalPages!==first.totalPages||payload.totalItems!==first.totalItems||payload.items.length!==(index===21?9:10))throw new Error(`NTU: page ${index+1} denominator mismatch.`)
  const rows=payloads.flatMap(payload=>payload.items)
  if(rows.length!==first.totalItems)throw new Error(`NTU: ${rows.length} rows != official total ${first.totalItems}.`)
  if(rows.some(row=>!row.title.trim()||!row.url.startsWith('/')))throw new Error('NTU: official programme row lacks title or same-domain URL.')
  const urls=rows.map(row=>new URL(row.url,catalogUrl).toString())
  if(new Set(urls).size!==rows.length)throw new Error(`NTU: ${rows.length-new Set(urls).size} duplicate official URLs in denominator.`)
  const records:UndergraduateProgramIdentity[]=rows.map((row,index)=>{
    const programUrl=urls[index]
    return {id:`program-${schoolId}-${catalogSlug(row.title)}-${String(index+1).padStart(3,'0')}`,schoolId,officialName:row.title.trim(),degreeType:/scholars programme|programme \(/i.test(row.title)?'Undergraduate programme':'Undergraduate degree programme',subjectAreas:[...new Set([...catalogSubjectAreas(`${row.title} ${row.tag||''}`),...(row.tag||'').split('|').map(value=>value.trim().toLowerCase()).filter(Boolean)])],programUrl,sourceUrl:`${endpoint}?page=${Math.floor(index/10)+1}`,sourceName:'NTU Singapore official Undergraduate Programmes API',checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.995,note:`Exact current undergraduate-programme identity from the complete official 219-item finder denominator.${row.description?` Official finder summary: ${row.description.trim()}`:''} Two pairs of current rows share titles but have distinct official programme pages and are therefore retained as separately published identities rather than silently deleted. Fees and application fields require separate official evidence.`,canonicalProgramKey:programUrl,catalogAcademicYear:'Current live undergraduate finder checked 2026-07-31',catalogSourceUrl:catalogUrl,campus:'NTU Singapore / as stated on exact programme page',teachingLanguage:['English'],attendanceMode:'unknown',deliveryMode:'unknown',currentStatus:'current'}
  })
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['ntu.edu.sg'],catalogAcademicYear:'Current live undergraduate finder checked 2026-07-31',platform:'Official Sitefinity undergraduate-programmes API',sourceUrls:[catalogUrl,...Array.from({length:first.totalPages},(_,index)=>`${endpoint}?page=${index+1}`)],checkedAt,discoveredCount:rows.length,records,exclusions:[],unresolved:[],methodology:'Called the public JSON endpoint configured by NTU’s official Undergraduate Programmes finder, asserted its totalItems=219 and totalPages=22 denominator on every page, retrieved all 22 pages concurrently, and retained every row because the endpoint is already scoped by NTU to Undergraduate Programmes. Exact same-domain programme URLs are unique across all 219 rows. No graduate, short-course or generic site-search results are mixed into this endpoint.',note:'219 official Undergraduate Programmes rows = 219 verified exact programme identities + 0 exclusions + 0 unresolved.'}
  await writeCatalogAudit(resolve(root,'docs/ntu-singapore-undergraduate-catalog-audit.json'),result)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write('NTU Singapore: 219 = 219 verified + 0 excluded + 0 unresolved.\n')
}
await main()
