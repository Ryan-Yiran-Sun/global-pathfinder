import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

const schoolId='sheffield',schoolName='University of Sheffield'
const catalogUrl='https://sheffield.ac.uk/undergraduate/courses/2027'
const checkedAt=currentHongKongDate()
const clean=(value:string)=>value.replace(/&amp;/g,'&').replace(/&#39;/g,"'").replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim()

const main=async()=>{
  const response=await fetch(catalogUrl,{headers:{accept:'text/html','user-agent':'GlobalPathFinderDataAudit/1.0'},signal:AbortSignal.timeout(60_000)})
  if(!response.ok)throw new Error(`${schoolName}: official directory returned ${response.status}.`)
  const html=await response.text()
  const rows=[...html.matchAll(/<div class="courselisting"><span><span class="listcourse"><a href="([^"]+)"[^>]*>([\s\S]*?)<\/a><\/span><\/span><span class="listaward">([\s\S]*?)<\/span><\/div>/g)].map(match=>({
    url:new URL(match[1],'https://sheffield.ac.uk').toString(),name:clean(match[2]),award:clean(match[3]),
  }))
  const unique=[...new Map(rows.map(row=>[row.url,row])).values()]
  if(unique.length!==140)throw new Error(`${schoolName}: expected 140 official 2027 course rows, found ${unique.length}.`)
  const graduate=unique.filter(row=>/Graduate Entry/i.test(row.name))
  if(graduate.length!==1)throw new Error(`${schoolName}: graduate-entry exclusion invariant changed (${graduate.length}).`)
  const accepted=unique.filter(row=>!graduate.includes(row))
  const records:UndergraduateProgramIdentity[]=accepted.map((row,index)=>({
    id:`program-sheffield-${catalogSlug(`${row.name}-${row.award}`)}-${String(index+1).padStart(3,'0')}`,schoolId,officialName:`${row.name} ${row.award}`,degreeType:row.award,subjectAreas:catalogSubjectAreas(`${row.name} ${row.award}`),programUrl:row.url,sourceUrl:catalogUrl,sourceName:'University of Sheffield official 2027 undergraduate course list',checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.999,note:'Exact course and award retained from every row in the official 2027 undergraduate course list.',canonicalProgramKey:row.url,catalogAcademicYear:'2027 entry',catalogSourceUrl:catalogUrl,campus:'Sheffield',teachingLanguage:['English'],attendanceMode:'full-time',deliveryMode:'on-campus',currentStatus:'current',
  }))
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['sheffield.ac.uk'],catalogAcademicYear:'2027 entry',platform:'Sheffield server-rendered complete undergraduate course list',sourceUrls:[catalogUrl,...unique.map(row=>row.url)],checkedAt,discoveredCount:unique.length,records,exclusions:graduate.map(row=>({officialName:`${row.name} ${row.award}`,url:row.url,reason:'Official row is explicitly Graduate Entry Medicine and is outside school-leaver undergraduate-entry scope.'})),unresolved:[],methodology:'Parsed every course row rendered on the university official 2027 undergraduate course list, retained each distinct course-award URL and explicitly excluded the sole graduate-entry route.',note:'140 official 2027 rows = 139 verified undergraduate-entry identities + 1 explicit graduate-entry exclusion + 0 unresolved.'}
  await writeCatalogAudit(resolve(process.cwd(),'docs/sheffield-undergraduate-catalog-audit.json'),result)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: 140 = 139 verified + 1 excluded + 0 unresolved.\n`)
}
await main()
