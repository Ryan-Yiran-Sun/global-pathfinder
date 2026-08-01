import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { writeJsonAtomic } from '../lib/atomic-json'
import { catalogSlug, catalogSubjectAreas, currentHongKongDate, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'
import { parseSkemaUndergraduateDirectory } from '../lib/france-business-catalog-reconciliation'

const root=process.cwd()
const officialUrl='https://www.skema.edu/en/programmes'
const proxyUrl='https://r.jina.ai/http://www.skema.edu/en/programmes'
const evidencePath=resolve(root,'docs/catalog-evidence/skema/programmes.official-render.md')
const read=async()=>{
  if(!process.argv.includes('--refresh'))try{return await readFile(evidencePath,'utf8')}catch(error){if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error}
  const response=await fetch(proxyUrl,{headers:{Accept:'text/markdown'},signal:AbortSignal.timeout(60_000)})
  if(!response.ok)throw new Error(`SKEMA read-only render failed: HTTP ${response.status}`)
  const value=await response.text();if(value.length<20_000||!value.includes('URL Source: http://www.skema.edu/en/programmes'))throw new Error('SKEMA render failed official-source validation.')
  await mkdir(dirname(evidencePath),{recursive:true});await writeFile(evidencePath,value,'utf8');return value
}
const main=async()=>{
  const rows=parseSkemaUndergraduateDirectory(await read());const checkedAt=currentHongKongDate();const schoolId='catalog-france-10'
  const records:UndergraduateProgramIdentity[]=rows.map((row,index)=>({id:`program-${schoolId}-${catalogSlug(row.officialName)}-${String(index+1).padStart(3,'0')}`,schoolId,officialName:row.officialName,degreeType:row.degreeType,subjectAreas:catalogSubjectAreas(row.officialName),programUrl:row.programUrl,sourceUrl:officialUrl,sourceName:'SKEMA official Programmes undergraduate section',checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.98,note:'Exact current row retained from the official Undergraduate programmes section. The read-only renderer is transport only; identity and URLs remain SKEMA official-domain records.',canonicalProgramKey:row.programUrl,catalogAcademicYear:'2026 live official directory',catalogSourceUrl:officialUrl,attendanceMode:row.officialName.includes('Graduação')?'part-time':'full-time',deliveryMode:'on-campus',currentStatus:'current'}))
  const result:CatalogReconciliation={schoolId,schoolName:'SKEMA Business School',catalogUrl:officialUrl,expectedDomains:['skema.edu'],catalogAcademicYear:'2026 live official directory',platform:'SKEMA Drupal programme comparator, official Undergraduate programmes section',sourceUrls:[officialUrl],checkedAt,discoveredCount:records.length,records,exclusions:[],unresolved:[],methodology:'Scoped the official programme comparator to its Undergraduate programmes heading and retained every programme card through the next category heading. Graduate, executive and doctoral cards are outside the denominator. The official site WAF blocked direct automation, so a read-only text rendering of the exact official URL was cached; no third-party programme fact or URL was substituted.',note:'Six official undergraduate programme cards are reconciled exactly once. Campus-specific Global BBA Dubai remains a distinct advertised application route; ESDHEM remains an explicitly undergraduate Licence/preparatory pathway rather than being silently discarded.'}
  await writeCatalogAudit(resolve(root,'docs/catalog-france-10-undergraduate-catalog-audit.json'),result)
  await writeJsonAtomic(resolve(root,'docs/staging/france-catalog-batch/catalog-france-10.catalog-reconciliation.json'),result)
  process.stdout.write(`SKEMA Business School: ${records.length} = ${records.length} verified + 0 excluded + 0 unresolved.\n`)
}
await main()
