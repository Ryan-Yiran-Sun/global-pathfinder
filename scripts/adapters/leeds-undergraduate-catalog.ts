import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { canonicalCatalogUrl, catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, readOfficialOrEvidence, type CatalogExclusion, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

const schoolId='leeds', schoolName='University of Leeds', expectedTotal=309, pageCount=21
const catalogUrl='https://courses.leeds.ac.uk/course-search?type=UG&term=202728'
const clean=(value:string)=>value.replace(/<[^>]+>/g,' ').replace(/&amp;/g,'&').replace(/&#0?39;/g,"'").replace(/\s+/g,' ').trim()
const pageUrl=(page:number)=>`https://courses.leeds.ac.uk/course-search?page=${page}&start_rank=${(page-1)*15+1}&type=UG&term=202728`
const credential=(name:string)=>name.match(/\b((?:M[A-Za-z]+\s*,\s*)?(?:BA|BSc|BEng|BMus|LLB|MBChB|BChD|FD))\s*$/i)?.[1]||'Undergraduate degree'

const main=async()=>{
  const refresh=process.argv.includes('--refresh')
  const pages=await Promise.all(Array.from({length:pageCount},(_,index)=>{const page=index+1;return readOfficialOrEvidence(pageUrl(page),resolve(process.cwd(),`docs/catalog-evidence/leeds/pages/page-${page}.official.html`),refresh,{minLength:50_000,timeoutMs:90_000})}))
  const rows=pages.flatMap((html,pageIndex)=>{
    const matches=[...html.matchAll(/<h2 class="uol-results-items__item__title">\s*<a href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)]
    const expectedOnPage=pageIndex===pageCount-1?9:15
    if(matches.length!==expectedOnPage)throw new Error(`${schoolName}: page ${pageIndex+1} exposed ${matches.length} rows; expected ${expectedOnPage}.`)
    return matches.map(match=>{const redirect=new URL(match[1]);const exactUrl=redirect.searchParams.get('url');if(!exactUrl)throw new Error(`${schoolName}: result redirect lacks an exact official course URL.`);return {name:clean(match[2]),url:canonicalCatalogUrl(exactUrl)}})
  })
  const unique=[...new Map(rows.map(row=>[row.url,row])).values()]
  if(rows.length!==expectedTotal||unique.length!==expectedTotal)throw new Error(`${schoolName}: ${rows.length} rows / ${unique.length} unique exact URLs; expected ${expectedTotal}.`)
  if(!pages[0].includes('Show 309 search results')||!pages[0].includes('Academic year 2027'))throw new Error(`${schoolName}: official denominator or 2027 entry-year scope disappeared.`)
  const checkedAt=currentHongKongDate(), records:UndergraduateProgramIdentity[]=[], exclusions:CatalogExclusion[]=[]
  unique.forEach((row,index)=>{
    if(/\bFD$/i.test(row.name)){exclusions.push({officialName:row.name,url:row.url,reason:'Official undergraduate search result is a Foundation Degree apprenticeship, not a bachelor or integrated undergraduate degree.'});return}
    const degreeType=credential(row.name)
    records.push({id:`program-${schoolId}-${catalogSlug(row.name)}-${String(index+1).padStart(3,'0')}`,schoolId,officialName:row.name,degreeType,subjectAreas:catalogSubjectAreas(`${row.name} ${degreeType}`),programUrl:row.url,sourceUrl:catalogUrl,sourceName:'University of Leeds official undergraduate course search (2027 entry)',checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.99,note:'Exact identity retained from the complete 2027-entry undergraduate search. Integrated undergraduate master and professional first-degree routes remain included; the Foundation Degree apprenticeship is explicitly excluded.',canonicalProgramKey:row.url,catalogAcademicYear:'2027 entry',catalogSourceUrl:catalogUrl,campus:'Leeds',teachingLanguage:['English'],attendanceMode:'unknown',deliveryMode:'unknown',currentStatus:'current'})
  })
  if(records.length!==308||exclusions.length!==1)throw new Error(`${schoolName}: expected 308 verified + 1 exclusion; got ${records.length} + ${exclusions.length}.`)
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['courses.leeds.ac.uk'],catalogAcademicYear:'2027 entry',platform:'Leeds Funnelback paginated official undergraduate search',sourceUrls:[catalogUrl,...Array.from({length:pageCount},(_,index)=>pageUrl(index+1)),...unique.map(row=>row.url)],checkedAt,discoveredCount:expectedTotal,records,exclusions,unresolved:[],methodology:'Read all 21 pages of the official 2027-entry undergraduate course search in parallel; asserted 15 rows on pages 1–20, 9 rows on page 21, the published 309-result denominator, and 309 unique exact official course URLs. Retained bachelor, integrated-master and undergraduate professional first-degree identities; explicitly excluded the sole Foundation Degree apprenticeship.',note:'309 official results = 308 verified undergraduate degree identities + 1 explicit Foundation Degree exclusion + 0 unresolved.'}
  await writeCatalogAudit(resolve(process.cwd(),'docs/leeds-undergraduate-catalog-audit.json'),result)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: 309 = 308 verified + 1 excluded + 0 unresolved.\n`)
}

await main()
