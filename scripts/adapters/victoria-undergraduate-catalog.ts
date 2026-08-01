import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { canonicalCatalogUrl, catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, type CatalogExclusion, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

type Row={officialName:string;programUrl:string;tags:string[]}
const schoolId='catalog-canada-7',schoolName='University of Victoria'
const catalogUrl='https://www.uvic.ca/undergraduate/programs/undergraduate-programs/programs.php'
const evidencePath=resolve(process.cwd(),'docs/catalog-evidence/victoria/current-undergraduate-programs/programs-a-z.official-render.md')
const expectedTotal=134
const cached=async()=>{try{return await readFile(evidencePath,'utf8')}catch(error){if((error as NodeJS.ErrnoException).code==='ENOENT')return '';throw error}}
const save=async(value:string)=>{await mkdir(dirname(evidencePath),{recursive:true});const temp=`${evidencePath}.${process.pid}.tmp`;await writeFile(temp,value,'utf8');await rename(temp,evidencePath)}
const fetchRendered=async()=>{const response=await fetch(`https://r.jina.ai/${catalogUrl}`,{headers:{accept:'text/plain','user-agent':'GlobalPathFinderCatalogMaintainer/1.0 (+educational data maintenance)'},signal:AbortSignal.timeout(90_000)});const body=await response.text();if(!response.ok||body.length<18_000||!body.includes(`URL Source: ${catalogUrl}`))throw new Error(`${schoolName}: official rendered directory unavailable.`);return body}
const parse=(markdown:string)=>{
  const merged=new Map<string,Row>()
  for(const match of markdown.matchAll(/^\* {3}\[([^\]]+)\]\((https?:\/\/[^)]+)\)([^\n]*)$/gm)){
    const programUrl=canonicalCatalogUrl(match[2]),tags=match[3].match(/DG|MI|DP|CT|ID|DS/g)||[],prior=merged.get(programUrl)
    merged.set(programUrl,{officialName:match[1],programUrl,tags:[...new Set([...(prior?.tags||[]),...tags])]})
  }
  return [...merged.values()]
}
const reason=(row:Row)=>{
  if(row.officialName==='Law')return 'Professional Juris Doctor degree rather than a bachelor degree'
  if(/post.?degree professional program/i.test(row.officialName))return 'Post-degree professional route requiring a prior degree'
  if(/\(Undecided\)/i.test(row.officialName))return 'Undeclared entry route rather than a named bachelor program'
  if(!row.tags.includes('DG'))return row.tags.length?`Non-degree credential/option only: ${row.tags.join(', ')}`:'External professional program without a UVic bachelor award'
  return ''
}
const main=async()=>{
  const refresh=process.argv.includes('--refresh');let markdown=refresh?'':await cached();if(!markdown){markdown=await fetchRendered();await save(markdown)}
  const rows=parse(markdown);if(rows.length!==expectedTotal)throw new Error(`${schoolName}: official A-Z denominator changed (${rows.length}/${expectedTotal}).`)
  if(rows.some(row=>!row.officialName||!row.programUrl))throw new Error(`${schoolName}: incomplete official directory row.`)
  const checkedAt=currentHongKongDate(),records:UndergraduateProgramIdentity[]=[],exclusions:CatalogExclusion[]=[]
  for(const [index,row] of rows.entries()){
    const exclusion=reason(row);if(exclusion){exclusions.push({officialName:row.officialName,url:row.programUrl,reason:exclusion});continue}
    records.push({id:`program-victoria-${catalogSlug(row.officialName)}-${String(index+1).padStart(3,'0')}`,schoolId,officialName:row.officialName,degreeType:'Bachelor degree',subjectAreas:catalogSubjectAreas(row.officialName),programUrl:row.programUrl,sourceUrl:catalogUrl,sourceName:'University of Victoria official undergraduate programs A-Z directory',checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.98,note:`Official A-Z entry explicitly carries the DG (Degree) classification. Additional official classifications: ${row.tags.join(', ')||'none'}. JD, post-degree teacher education, undecided entry routes, minors, diplomas and certificates are separately excluded. Exact bachelor award title remains a field-level detail on the linked official page.`,canonicalProgramKey:row.programUrl,catalogAcademicYear:`Live official directory checked ${checkedAt}`,catalogSourceUrl:catalogUrl,campus:'Victoria, British Columbia',teachingLanguage:['English'],attendanceMode:'unknown',deliveryMode:row.tags.includes('DS')?'hybrid':'unknown',currentStatus:'current'})
  }
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['uvic.ca','continuingstudies.uvic.ca','imp.med.ubc.ca'],catalogAcademicYear:`Live official directory checked ${checkedAt}`,platform:'University of Victoria official complete Programs A-Z directory',sourceUrls:[catalogUrl],checkedAt,discoveredCount:expectedTotal,records,exclusions,unresolved:[],methodology:'Parsed every unique link in the official Programs A-Z directory and reconciled its publisher-defined DG Degree, MI Minor, DP Diploma, CT Certificate, ID Interdisciplinary and DS Distance labels. Duplicate Undecided links are canonicalized. DG entries are retained except the explicitly named JD, three post-degree professional teacher-education routes and three Undecided entry routes; every other non-DG entry is an explicit exclusion.',note:`134 official A-Z entries = ${records.length} bachelor-degree program identities + ${exclusions.length} explicit non-bachelor/route exclusions + 0 unresolved.`}
  await writeCatalogAudit(resolve(process.cwd(),'docs/victoria-undergraduate-catalog-audit.json'),result)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: 134 = ${records.length} verified + ${exclusions.length} excluded + 0 unresolved.\n`)
}
await main()
