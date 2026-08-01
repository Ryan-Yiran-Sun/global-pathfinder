import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { canonicalCatalogUrl, catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, type CatalogExclusion, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

type FinderRow={index:number;name:string;url:string;degreeType:string}
type FinderSnapshot={sourceUrl:string;filters:{itemsPerPage:string;undergraduateTag:string};records:FinderRow[]}
const schoolId='catalog-canada-3';const schoolName='University of Calgary';const catalogUrl='https://www.ucalgary.ca/future-students/undergraduate/programs';const checkedAt=currentHongKongDate()
const cleanDegree=(value:string)=>value.replace(/`/g,'').replace(/\s+/g,' ').trim()
const bachelorAward=(row:FinderRow)=>/\bBachelor\b/i.test(cleanDegree(row.degreeType))
const undeclaredArts=(row:FinderRow)=>row.name==='Undeclared (Arts)'&&cleanDegree(row.degreeType)==='(Arts)'

const main=async()=>{
  const snapshot=JSON.parse(await readFile(resolve(process.cwd(),'docs/catalog-evidence/ucalgary/undergraduate-program-finder.official.json'),'utf8')) as FinderSnapshot
  if(canonicalCatalogUrl(snapshot.sourceUrl)!==canonicalCatalogUrl(catalogUrl))throw new Error('UCalgary: official program finder source URL changed.')
  if(snapshot.filters.itemsPerPage!=='All'||snapshot.filters.undergraduateTag!=='1258')throw new Error('UCalgary: snapshot is not the complete official Undergraduate / All-results view.')
  if(snapshot.records.length!==100)throw new Error(`UCalgary: official Undergraduate finder changed (${snapshot.records.length}; expected 100).`)
  if(new Set(snapshot.records.map(row=>canonicalCatalogUrl(row.url).toLowerCase())).size!==100)throw new Error('UCalgary: complete official view contains duplicate exact URLs.')
  const records:UndergraduateProgramIdentity[]=[];const exclusions:CatalogExclusion[]=[]
  for(const row of snapshot.records){
    const url=canonicalCatalogUrl(row.url);const printedDegree=cleanDegree(row.degreeType)
    if(!bachelorAward(row)&&!undeclaredArts(row)){exclusions.push({officialName:row.name,url,reason:`Official Undergraduate finder row publishes a non-bachelor professional/graduate award: ${printedDegree}.`});continue}
    const degreeType=undeclaredArts(row)?'Bachelor of Arts undeclared entry route':printedDegree
    records.push({id:`program-${schoolId}-${catalogSlug(row.name)}-${String(row.index+1).padStart(3,'0')}`,schoolId,officialName:row.name,degreeType,subjectAreas:catalogSubjectAreas(row.name),programUrl:url,sourceUrl:catalogUrl,sourceName:'University of Calgary official complete Undergraduate Programs finder',checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.99,note:undeclaredArts(row)?'Formal Undeclared (Arts) undergraduate admission route retained as a distinct Bachelor of Arts entry identity because it is published in the complete official Undergraduate Programs finder. It is not presented as a subject major. Fees and application fields remain separate exact-page evidence work.':`Exact current undergraduate identity retained from the complete official Undergraduate Programs finder. Printed award: ${printedDegree}. Multiple awards printed on one exact page remain attached to that named route rather than being invented as separate programs. Fees and application fields remain separate exact-page evidence work.`,canonicalProgramKey:url,catalogAcademicYear:'2026 live Undergraduate Programs finder',catalogSourceUrl:catalogUrl,campus:'Calgary, Alberta',teachingLanguage:['English'],attendanceMode:'unknown',deliveryMode:'on-campus',currentStatus:'current'})
  }
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['ucalgary.ca'],catalogAcademicYear:'2026 live Undergraduate Programs finder',platform:'University of Calgary Drupal complete program finder',sourceUrls:[catalogUrl],checkedAt,discoveredCount:snapshot.records.length,records,exclusions,unresolved:[],methodology:'Captured the complete official Undergraduate Programs finder with the Undergraduate taxonomy fixed and Items per page set to All. Every one of the 100 exact result URLs enters the denominator. Rows printing a bachelor award are retained; Undeclared (Arts) is retained only as a formal BA entry route; MArch, MEDes, MLA, MPlan, JD, MD and DVM rows are explicit non-bachelor exclusions.',note:`100 complete official finder rows = ${records.length} verified bachelor/program-entry identities + ${exclusions.length} explicit non-bachelor exclusions + 0 unresolved.`}
  await writeCatalogAudit(resolve(process.cwd(),'docs/ucalgary-undergraduate-catalog-audit.json'),result);if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result);process.stdout.write(`${schoolName}: 100 = ${records.length} verified + ${exclusions.length} excluded + 0 unresolved.\n`)
}
await main()
