import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

export type UzhRow={officialName:string;programUrl:string;types:string[];languages:string[];meta:string}
const schoolId='catalog-switzerland-1',schoolName='University of Zurich',catalogUrl='https://www.uzh.ch/en/studies/programs/bachelor.html'
const decode=(value:string)=>value.replace(/&amp;/g,'&').replace(/&#0?39;|&apos;/g,"'").replace(/&nbsp;/g,' ').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim()
export const parseUzhBachelorDirectory=(html:string)=>{
  const start=html.indexOf('<div class="SubpageList')
  if(start<0)throw new Error('UZH: official programme list missing.')
  const rows:UzhRow[]=[],pattern=/<a class="Link" href="([^"]+)">([\s\S]*?)<\/a>[\s\S]*?<div class="SubpageList--entry--text">([\s\S]*?)<\/div>/gi
  for(const match of html.slice(start).matchAll(pattern)){const meta=decode(match[3]),types=(meta.match(/Typ:\s*([^/]+)/i)?.[1]||'').split(',').map(value=>value.trim()).filter(Boolean),languages=(meta.match(/Sprache:\s*([^/]+)/i)?.[1]||'').split(',').map(value=>value.trim()).filter(Boolean);rows.push({officialName:decode(match[2]),programUrl:new URL(match[1],'https://www.uzh.ch').toString(),types,languages,meta})}
  return [...new Map(rows.map(row=>[row.programUrl,row])).values()]
}
const main=async()=>{
  const html=await readFile(resolve(process.cwd(),'docs/catalog-evidence/next-batch/uzh-bachelor.html'),'utf8'),rows=parseUzhBachelorDirectory(html)
  const verified=rows.filter(row=>row.types.includes('Mono')||row.types.includes('Major')),excluded=rows.filter(row=>!row.types.includes('Mono')&&!row.types.includes('Major'))
  if(rows.length!==92||verified.length!==62||excluded.length!==30||new Set(rows.map(row=>row.programUrl)).size!==92)throw new Error(`${schoolName}: expected 92 unique rows = 62 degree-forming + 30 minor-only; found ${rows.length}/${verified.length}/${excluded.length}.`)
  const checkedAt=currentHongKongDate(),language=(value:string)=>value==='deutsch'?'German':value==='englisch'?'English':value==='französisch'?'French':value
  const records:UndergraduateProgramIdentity[]=verified.map((row,index)=>({id:`program-${schoolId}-${catalogSlug(row.officialName)}-${String(index+1).padStart(3,'0')}`,schoolId,officialName:row.officialName,degreeType:`Bachelor ${row.types.filter(type=>type==='Mono'||type==='Major').join(' / ')}`,subjectAreas:catalogSubjectAreas(`${row.officialName} ${row.meta}`),programUrl:row.programUrl,sourceUrl:catalogUrl,sourceName:'University of Zurich official complete Bachelor’s Study Programs directory',checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.99,note:`Exact degree-forming route retained because the official structured type includes ${row.types.filter(type=>type==='Mono'||type==='Major').join(' and ')}. Minor availability on the same page is retained in the audit but does not create a duplicate bachelor identity.`,canonicalProgramKey:row.programUrl,catalogAcademicYear:`Live official directory checked ${checkedAt}`,catalogSourceUrl:catalogUrl,campus:'Zurich',teachingLanguage:row.languages.map(language),attendanceMode:'full-time',deliveryMode:'on-campus',currentStatus:'current'}))
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['uzh.ch'],catalogAcademicYear:`Live official directory checked ${checkedAt}`,platform:'UZH server-rendered structured Bachelor programme directory',sourceUrls:[catalogUrl,...records.map(record=>record.programUrl)],checkedAt,discoveredCount:92,records,exclusions:excluded.map(row=>({officialName:row.officialName,url:row.programUrl,reason:'Official structured type is Minor only; it cannot serve as the student’s degree-forming Bachelor programme.'})),unresolved:[],methodology:'Parsed all official programme cards and their structured Typ metadata. Retained every Mono or Major route as a degree-forming Bachelor identity, explicitly excluded all Minor-only routes, and did not duplicate a page that offers both Major and Minor study modes.',note:'92 official Bachelor-directory cards = 62 exact degree-forming programmes + 30 minor-only exclusions + 0 unresolved.'}
  await writeCatalogAudit(resolve(process.cwd(),'docs/uzh-undergraduate-catalog-audit.json'),result);if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result);process.stdout.write(`${schoolName}: 92 = 62 verified + 30 excluded + 0 unresolved.\n`)
}
if(process.argv[1]?.endsWith('uzh-undergraduate-catalog.ts'))await main()
