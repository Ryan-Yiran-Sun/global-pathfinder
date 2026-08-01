import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { canonicalCatalogUrl, catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, type CatalogExclusion, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

type FinderRow={index:number;name:string;degrees:string;url:string;classes:string;hidden:boolean}
type FinderSnapshot={sourceUrl:string;records:FinderRow[]}
const schoolId='catalog-united-states-52';const schoolName='Binghamton University';const catalogUrl='https://www.binghamton.edu/academics/programs/?level=ug';const checkedAt=currentHongKongDate()
const bachelorAwards=new Set(['BA','BS','BFA','BSW','MusB'])
const parsedAwards=(value:string)=>value.split(',').map(item=>item.trim()).filter(item=>bachelorAwards.has(item))

const main=async()=>{
  const snapshot=JSON.parse(await readFile(resolve(process.cwd(),'docs/catalog-evidence/binghamton/undergraduate-program-finder.official.json'),'utf8')) as FinderSnapshot
  if(canonicalCatalogUrl(snapshot.sourceUrl)!==canonicalCatalogUrl(catalogUrl))throw new Error('Binghamton: official program finder source URL changed.')
  if(snapshot.records.length!==73)throw new Error(`Binghamton: official undergraduate-link denominator changed (${snapshot.records.length}; expected 73).`)
  if(new Set(snapshot.records.map(row=>canonicalCatalogUrl(row.url).toLowerCase())).size!==73)throw new Error('Binghamton: official undergraduate-link rows contain duplicate exact URLs.')
  const records:UndergraduateProgramIdentity[]=[];const exclusions:CatalogExclusion[]=[]
  for(const row of snapshot.records){
    const url=canonicalCatalogUrl(row.url);const awards=parsedAwards(row.degrees)
    if(!awards.length){exclusions.push({officialName:row.name,url,reason:`Official card exposes an Undergraduate detail link but publishes no bachelor award; listed credentials: ${row.degrees}.`});continue}
    records.push({id:`program-${schoolId}-${catalogSlug(row.name)}-${String(row.index+1).padStart(3,'0')}`,schoolId,officialName:row.name,degreeType:awards.join(', '),subjectAreas:catalogSubjectAreas(row.name),programUrl:url,sourceUrl:catalogUrl,sourceName:'Binghamton University official Academic Program Finder',checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.99,note:`Exact current undergraduate identity retained from every official program-finder card carrying an Undergraduate detail link and at least one printed bachelor award. Accepted bachelor award(s): ${awards.join(', ')}. Other credentials printed on the same card (${row.degrees}) are context only and are not expanded into undergraduate identities. Fees and application fields remain separate exact-page evidence work.`,canonicalProgramKey:url,catalogAcademicYear:'2026 live Academic Program Finder',catalogSourceUrl:catalogUrl,campus:'Binghamton, New York',teachingLanguage:['English'],attendanceMode:'unknown',deliveryMode:/\bonline\b/i.test(row.classes)?'hybrid':'on-campus',currentStatus:'current'})
  }
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['binghamton.edu'],catalogAcademicYear:'2026 live Academic Program Finder',platform:'Binghamton official server-rendered Academic Program Finder',sourceUrls:[catalogUrl],checkedAt,discoveredCount:snapshot.records.length,records,exclusions,unresolved:[],methodology:'Used every card with an exact Undergraduate detail link in the complete official Academic Program Finder as the denominator. Accepted rows must also print BA, BS, BFA, BSW or MusB in the structured degree list. Cards whose undergraduate page is only a minor, advanced certificate, graduate or other non-bachelor offering remain explicit exclusions. Mixed bachelor/graduate/minor cards create one exact undergraduate program identity; non-bachelor credentials on the same card are not expanded.',note:`${snapshot.records.length} official Undergraduate-linked rows = ${records.length} verified bachelor identities + ${exclusions.length} explicit non-bachelor exclusions + 0 unresolved.`}
  await writeCatalogAudit(resolve(process.cwd(),'docs/binghamton-undergraduate-catalog-audit.json'),result);if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result);process.stdout.write(`${schoolName}: ${snapshot.records.length} = ${records.length} verified + ${exclusions.length} excluded + 0 unresolved.\n`)
}
await main()
