import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { canonicalCatalogUrl, catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, readOfficialOrEvidence, type CatalogExclusion, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

const schoolId='catalog-canada-17', schoolName='Wilfrid Laurier University', catalogUrl='https://www.wlu.ca/programs/index.html', expectedTotal=145
const clean=(value:string)=>value.replace(/&amp;/g,'&').replace(/&#0?39;/g,"'").replace(/&rsquo;/g,'’').replace(/\s+/g,' ').trim()
const main=async()=>{
  const html=await readOfficialOrEvidence(catalogUrl,resolve(process.cwd(),'docs/catalog-evidence/wilfrid-laurier/programs-index.html'),process.argv.includes('--refresh'),{minLength:2_000_000,timeoutMs:90_000})
  const matches=[...html.matchAll(/<a aria-label="View Full ([^"]+) Program Details" class="link" href="([^"]+)">/g)]
  const rows=[...new Map(matches.map(match=>[canonicalCatalogUrl(new URL(match[2],catalogUrl).toString()),{name:clean(match[1]),url:canonicalCatalogUrl(new URL(match[2],catalogUrl).toString()),path:match[2]}])).values()]
  if(matches.length!==expectedTotal||rows.length!==expectedTotal)throw new Error(`${schoolName}: ${matches.length} rows / ${rows.length} unique URLs; expected complete unpaginated ${expectedTotal}.`)
  if(/(?:rel="next"|aria-label="Next"|class="[^"]*pagination)/i.test(html))throw new Error(`${schoolName}: pagination appeared; adapter must be revised before claiming completeness.`)
  const checkedAt=currentHongKongDate(), records:UndergraduateProgramIdentity[]=[], exclusions:CatalogExclusion[]=[]
  rows.forEach((row,index)=>{
    if(!/\/undergraduate\//.test(row.path)){exclusions.push({officialName:row.name,url:row.url,reason:'Official all-program index row is not in an undergraduate programme path.'});return}
    const credential=row.path.match(/-((?:ba|bba|bsc|basc|bmus|bdes|bkin|bsw|bba-bsc|ba-bba|bba-ba|llb)[a-z-]*)\/index\.html/i)?.[1]?.toUpperCase().replaceAll('-', ' / ')||'Bachelor degree'
    records.push({id:`program-${schoolId}-${catalogSlug(row.name)}-${String(index+1).padStart(3,'0')}`,schoolId,officialName:row.name,degreeType:credential,subjectAreas:catalogSubjectAreas(`${row.name} ${credential}`),programUrl:row.url,sourceUrl:catalogUrl,sourceName:'Wilfrid Laurier University official complete programs index',checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.99,note:'Exact undergraduate program identity retained from the official unpaginated all-program index. Graduate, diploma and other non-undergraduate paths are explicitly excluded. Credential slug is retained as displayed routing metadata; exact admissions fields require the project page.',canonicalProgramKey:row.url,catalogAcademicYear:`Live official index checked ${checkedAt}`,catalogSourceUrl:catalogUrl,campus:'Confirm on exact program page',teachingLanguage:['English'],attendanceMode:'unknown',deliveryMode:'unknown',currentStatus:'current'})
  })
  if(records.length!==75||exclusions.length!==70)throw new Error(`${schoolName}: expected 75 undergraduate + 70 explicit exclusions; got ${records.length} + ${exclusions.length}.`)
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['wlu.ca'],catalogAcademicYear:`Live official index checked ${checkedAt}`,platform:'WLU unpaginated official all-program index',sourceUrls:[catalogUrl,...rows.map(row=>row.url)],checkedAt,discoveredCount:expectedTotal,records,exclusions,unresolved:[],methodology:'Parsed every unique View Full Program Details entry from the official unpaginated all-program index, asserted absence of pagination, retained every /undergraduate/ path and explicitly excluded every remaining graduate/diploma/other path.',note:'145 official program entries = 75 verified undergraduate identities + 70 explicit exclusions + 0 unresolved.'}
  await writeCatalogAudit(resolve(process.cwd(),'docs/wilfrid-laurier-undergraduate-catalog-audit.json'),result); if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: 145 = 75 verified + 70 excluded + 0 unresolved.\n`)
}
await main()
