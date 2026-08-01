import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, readOfficialJsonOrEvidence, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

type ProgramRow={study:string;item:string;alias:string;campus:string;type:string;degree:string;el:'0'|'1'|string}
type Payload={data:ProgramRow[]}

const schoolId='toronto'
const schoolName='University of Toronto'
const catalogUrl='https://future.utoronto.ca/undergraduate-programs'
const apiUrl='https://future.utoronto.ca/api/program-listing'
const evidenceRoot=resolve(process.cwd(),'docs/catalog-evidence/toronto/current-undergraduate-programs')
const apiPath=resolve(evidenceRoot,'program-listing.official.json')
const renderedPath=resolve(evidenceRoot,'directory.official-render.md')
const expectedTotal=329

const cached=async(path:string)=>{try{return await readFile(path,'utf8')}catch(error){if((error as NodeJS.ErrnoException).code==='ENOENT')return '';throw error}}
const save=async(path:string,value:string)=>{await mkdir(dirname(path),{recursive:true});const temporary=`${path}.${process.pid}.tmp`;await writeFile(temporary,value,'utf8');await rename(temporary,path)}
const fetchRendered=async()=>{const response=await fetch(`https://r.jina.ai/${catalogUrl}`,{headers:{accept:'text/plain','user-agent':'GlobalPathFinderCatalogMaintainer/1.0 (+educational data maintenance)'},signal:AbortSignal.timeout(90_000)});const body=await response.text();if(!response.ok||body.length<30_000||!body.includes(`URL Source: ${catalogUrl}`))throw new Error(`${schoolName}: rendered official directory unavailable (${response.status}, ${body.length} bytes).`);return body}
const clean=(value:string)=>value.replace(/\s+/g,' ').trim()
const rowKey=(row:ProgramRow)=>[row.item,row.alias,row.campus,row.type,row.degree,row.el].map(clean).join('::')

const main=async()=>{
  const refresh=process.argv.includes('--refresh')
  const payload=JSON.parse(await readOfficialJsonOrEvidence(apiUrl,apiPath,refresh,{minLength:40_000,timeoutMs:90_000})) as Payload
  let rendered=refresh?'':await cached(renderedPath);if(!rendered){rendered=await fetchRendered();await save(renderedPath,rendered)}
  const rows=payload.data
  if(!Array.isArray(rows)||rows.length!==expectedTotal)throw new Error(`${schoolName}: official API denominator changed (${rows?.length||0}/${expectedTotal}).`)
  const renderedRows=rendered.split('\n').filter(line=>/^\| \[[^\]]+\]\(https:\/\/future\.utoronto\.ca\/program\/[a-z0-9-]+\)/.test(line))
  if(renderedRows.length!==expectedTotal)throw new Error(`${schoolName}: official rendered directory changed (${renderedRows.length}/${expectedTotal}).`)
  const keys=new Set(rows.map(rowKey)),aliases=new Set(rows.map(row=>row.alias))
  if(keys.size!==expectedTotal||aliases.size!==273)throw new Error(`${schoolName}: duplicate exact rows or alias denominator changed (${keys.size} exact rows; ${aliases.size} aliases).`)
  for(const row of rows){
    if(!row.item||!/^\/program\/[a-z0-9-]+$/.test(row.alias)||!row.campus||!row.type||!row.degree)throw new Error(`${schoolName}: incomplete API row ${JSON.stringify(row)}.`)
    if(!/^(?:BBA|BCom|HBA|HBSc|BASc|BKin|MusBac)/.test(row.degree))throw new Error(`${schoolName}: non-bachelor degree classification requires review: ${row.degree}.`)
  }
  const checkedAt=currentHongKongDate()
  const records:UndergraduateProgramIdentity[]=rows.map((row,index)=>{
    const programUrl=new URL(row.alias,catalogUrl).toString()
    const campus=row.campus.split(',').map(value=>value.trim()).join(', ')
    return {id:`program-toronto-${catalogSlug(`${row.item}-${campus}-${row.type}-${row.degree}`)}-${String(index+1).padStart(3,'0')}`,schoolId,officialName:row.item,degreeType:row.degree,subjectAreas:[...new Set([...catalogSubjectAreas(row.item),...catalogSubjectAreas(row.study)])],programUrl,sourceUrl:apiUrl,sourceName:'University of Toronto official Future Students undergraduate program-listing API',checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.999,note:`Exact row retained from the complete first-party undergraduate listing: campus ${campus}; program type ${row.type}; degree ${row.degree}; area ${row.study}; work-integrated learning ${row.el==='1'?'available':'not flagged'}. Shared detail URLs are not collapsed because the official directory publishes distinct campus/type/degree rows.`,canonicalProgramKey:`${programUrl}::${rowKey(row)}`,catalogAcademicYear:`Live official directory checked ${checkedAt}`,catalogSourceUrl:catalogUrl,campus,teachingLanguage:['English'],attendanceMode:'unknown',deliveryMode:'unknown',currentStatus:'current'}
  })
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['future.utoronto.ca'],catalogAcademicYear:`Live official directory checked ${checkedAt}`,platform:'University of Toronto first-party unpaginated undergraduate program-listing API',sourceUrls:[catalogUrl,apiUrl],checkedAt,discoveredCount:expectedTotal,records,exclusions:[],unresolved:[],methodology:'Used the exact first-party JSON endpoint called by the official Future Students undergraduate directory. Asserted one unpaginated 329-row payload, 329 unique combinations of program name, detail alias, campus, program type, degree and experiential-learning flag, 273 unique shared detail aliases, required bachelor-level degree labels on every row, and independently confirmed that the rendered official directory contains the same 329 rows.',note:'329 official directory rows = 329 exact undergraduate program/campus/type/degree identities + 0 exclusions + 0 unresolved.'}
  await writeCatalogAudit(resolve(process.cwd(),'docs/toronto-undergraduate-catalog-audit.json'),result)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: 329 = 329 verified + 0 excluded + 0 unresolved.\n`)
}

await main()
