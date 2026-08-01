import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { catalogSlug, catalogSubjectAreas, importCatalogReconciliation, type CatalogExclusion, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

type Evidence={checkedAt:string;sourceUrl:string;publishedUndergraduateResults:number;uniqueOfficialUrls:number;duplicatePresentations:Array<[string,string[]]>;records:Array<{name:string;url:string}>}
const schoolId='catalog-australia-22',schoolName='Murdoch University'
const catalogUrl='https://search.murdoch.edu.au/?collection=mu-course-search&tab=courses'
const evidencePath=resolve(process.cwd(),'docs/catalog-evidence/murdoch/undergraduate-filter.browser.official.json')

const main=async()=>{
 const evidence=JSON.parse(await readFile(evidencePath,'utf8')) as Evidence
 if(evidence.publishedUndergraduateResults!==149||evidence.uniqueOfficialUrls!==147||evidence.records.length!==147||evidence.duplicatePresentations.reduce((sum,row)=>sum+row[1].length-1,0)!==2)throw new Error(`${schoolName}: official Undergraduate finder denominator changed.`)
 const excludedRows=evidence.records.filter(row=>/^Diploma\b|Graduate Entry/i.test(row.name))
 const verifiedRows=evidence.records.filter(row=>!excludedRows.includes(row))
 const records:UndergraduateProgramIdentity[]=verifiedRows.map((row,index)=>({id:`program-murdoch-${catalogSlug(row.url.split('/').at(-1)||row.name)}-${String(index+1).padStart(3,'0')}`,schoolId,officialName:row.name,degreeType:/^Bachelor/i.test(row.name)?'Bachelor-bearing course':'Undergraduate major',subjectAreas:catalogSubjectAreas(row.name),programUrl:row.url,sourceUrl:catalogUrl,sourceName:'Murdoch University official Course Search Undergraduate filter',checkedAt:evidence.checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.999,note:'Exact official result retained from all eight pages of the Undergraduate filter. Course and major identities remain distinct because Murdoch publishes both as selectable undergraduate routes.',canonicalProgramKey:row.url,catalogAcademicYear:`Live official Course Search checked ${evidence.checkedAt}`,catalogSourceUrl:catalogUrl,campus:'Murdoch University; see exact course page',teachingLanguage:['English'],attendanceMode:'unknown',deliveryMode:'unknown',currentStatus:'current'}))
 const exclusions:CatalogExclusion[]=[...excludedRows.map(row=>({officialName:row.name,url:row.url,reason:/Diploma/i.test(row.name)?'Official Undergraduate filter identity is a Diploma, not a bachelor-bearing degree or major.':'Official Undergraduate filter explicitly labels this as Graduate Entry, outside school-leaver undergraduate-entry scope.'})),...evidence.duplicatePresentations.map(([url,names],index)=>({officialName:`Duplicate finder presentation ${index+1}: ${names[0]}`,url,reason:'The official finder repeats this exact title and URL on two result positions; retained once and this second presentation is explicitly excluded from the identity set.'}))]
 const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['search.murdoch.edu.au','murdoch.edu.au'],catalogAcademicYear:`Live official Course Search checked ${evidence.checkedAt}`,platform:'Murdoch official interactive Course Search Undergraduate filter',sourceUrls:[catalogUrl,...evidence.records.map(row=>row.url)],checkedAt:evidence.checkedAt,discoveredCount:evidence.publishedUndergraduateResults,records,exclusions,unresolved:[],methodology:'Selected Courses then the official Undergraduate study-level filter in the normal browser interface, traversed all eight result pages, retained every exact visible title and official URL, and reconciled the published 149-result denominator. Two exact duplicate presentations were retained once and explicitly excluded; Diploma and Graduate Entry rows are explicit scope exclusions.',note:`149 published Undergraduate results = ${records.length} verified school-leaver bachelor/major identities + ${exclusions.length} explicit exclusions (including 2 duplicate presentations) + 0 unresolved.`}
 await writeCatalogAudit(resolve(process.cwd(),'docs/murdoch-undergraduate-catalog-audit.json'),result)
 if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
 process.stdout.write(`${schoolName}: 149 = ${records.length} verified + ${exclusions.length} excluded + 0 unresolved.\n`)
}
await main()
