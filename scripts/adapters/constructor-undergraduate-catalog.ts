import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import {
  canonicalCatalogUrl,
  catalogSlug,
  catalogSubjectAreas,
  currentHongKongDate,
  importCatalogReconciliation,
  readOfficialOrEvidence,
  type CatalogReconciliation,
  writeCatalogAudit,
} from '../lib/catalog-reconciliation'

type ProgramRow={name:string;url:string;degreeType:string;attendanceMode:'full-time';deliveryMode:'on-campus'|'online'}

const schoolId='constructor'
const schoolName='Constructor University'
const catalogUrl='https://constructor.university/programs/undergraduate-education'
const appliedComputerScienceUrl='https://constructor.university/programs/online-programs/applied-computer-science'
const root=process.cwd()
const refresh=process.argv.includes('--refresh')
const concurrency=Math.max(1,Math.min(6,Number(process.argv.find(argument=>argument.startsWith('--concurrency='))?.slice(14)||4)))

const decode=(value:string)=>value
  .replace(/&nbsp;|&#160;/gi,' ').replace(/&amp;/gi,'&').replace(/&quot;/gi,'"').replace(/&#39;|&apos;/gi,"'")
  .replace(/&lt;/gi,'<').replace(/&gt;/gi,'>').replace(/&#(\d+);/g,(_match,code:string)=>String.fromCodePoint(Number(code)))
const text=(value:string)=>decode(value.replace(/<script[\s\S]*?<\/script>/gi,' ').replace(/<style[\s\S]*?<\/style>/gi,' ').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim())
const normalizedName=(value:string)=>value.normalize('NFKC').toLowerCase().replace(/&/g,'and').replace(/[^a-z0-9]+/g,' ').trim()

const parseOnCampusPrograms=(html:string):ProgramRow[]=>{
  const officialCount=Number(text(html.match(/<div[^>]+class=["'][^"']*field--name-field-statistic-value[^"']*["'][^>]*>([\s\S]*?)<\/div>\s*<div[^>]+class=["'][^"']*field--name-field-statistic-label[^"']*["'][^>]*>\s*Undergraduate Programs/i)?.[1]||''))
  const programmeSection=html.match(/School of Business, Social &amp; Decision Sciences[\s\S]*?School of Science[\s\S]*?<\/ul>\s*<\/div>\s*<\/li>/i)?.[0]
  if(!programmeSection)throw new Error('Constructor: the three-school undergraduate navigation boundary was not found.')
  const candidates=[...programmeSection.matchAll(/<a[^>]+href=["']([^"']+)["'][^>]+class=["'][^"']*\blevel-4\b[^"']*["'][^>]*>([\s\S]*?)<\/a>/gi)].map(match=>({url:canonicalCatalogUrl(new URL(decode(match[1]),catalogUrl).toString()),name:text(match[2])}))
  const rows=candidates.filter(row=>new URL(row.url).pathname.split('/').filter(Boolean).length===3&&!/^(Applied Computer Science|Computer Science . Cybersecurity Specialization)$/i.test(row.name))
  if(officialCount!==16)throw new Error(`Constructor: official directory no longer reports 16 Undergraduate Programs (reported ${officialCount||'none'}).`)
  if(rows.length!==officialCount)throw new Error(`Constructor: directory reports ${officialCount} programs but ${rows.length} exact on-campus program links were parsed.`)
  if(new Set(rows.map(row=>row.url)).size!==rows.length)throw new Error('Constructor: duplicate exact on-campus program URLs were parsed.')
  return rows.map(row=>({...row,degreeType:'Undergraduate bachelor degree',attendanceMode:'full-time',deliveryMode:'on-campus'}))
}

const mapConcurrent=async<T,R>(items:T[],worker:(item:T)=>Promise<R>)=>{
  const results=new Array<R>(items.length);let cursor=0
  const run=async()=>{while(cursor<items.length){const index=cursor++;results[index]=await worker(items[index])}}
  await Promise.all(Array.from({length:Math.min(concurrency,items.length)},()=>run()))
  return results
}

const main=async()=>{
  const checkedAt=currentHongKongDate()
  const directoryHtml=await readOfficialOrEvidence(catalogUrl,resolve(root,'docs/catalog-evidence/constructor/undergraduate-directory.html'),refresh)
  const rows=[...parseOnCampusPrograms(directoryHtml),{name:'Applied Computer Science',url:appliedComputerScienceUrl,degreeType:'Bachelor of Science',attendanceMode:'full-time' as const,deliveryMode:'online' as const}]
  const verified=await mapConcurrent(rows,async row=>{
    const evidencePath=resolve(root,'docs/catalog-evidence/constructor/program-pages',`${catalogSlug(row.name)}.html`)
    const html=await readOfficialOrEvidence(row.url,evidencePath,refresh)
    const pageName=text(html.match(/<h1[^>]+class=["'][^"']*page-title[^"']*["'][^>]*>[\s\S]*?<span[^>]*>([\s\S]*?)<\/span>[\s\S]*?<\/h1>/i)?.[1]||html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1]||'')
    const subtitle=text(html.match(/<div[^>]+class=["'][^"']*sub-title[^"']*["'][^>]*>([\s\S]*?)<\/div>/i)?.[1]||'')
    if(normalizedName(pageName)!==normalizedName(row.name))throw new Error(`Constructor: expected exact program page ${row.name}, received ${pageName||'no H1'} at ${row.url}.`)
    if(!/^Bachelor of (?:Science|Arts)\b/i.test(subtitle))throw new Error(`Constructor: ${row.name} does not expose an undergraduate bachelor subtitle (${subtitle||'missing'}).`)
    const deliveryMode=/\bonline undergraduate program\b/i.test(subtitle)?'online':'on-campus'
    if(deliveryMode!==row.deliveryMode)throw new Error(`Constructor: ${row.name} delivery mode changed from expected ${row.deliveryMode} to ${deliveryMode}.`)
    return {...row,name:pageName,degreeType:subtitle.replace(/\s*[-–]\s*(?:Online )?Undergraduate [Pp]rogram\b/i,'').trim()||row.degreeType}
  })
  const records:UndergraduateProgramIdentity[]=verified.map((row,index)=>({
    id:`program-${schoolId}-${catalogSlug(row.name)}-${String(index+1).padStart(2,'0')}`,schoolId,officialName:row.name,degreeType:row.degreeType,
    subjectAreas:catalogSubjectAreas(row.name),programUrl:row.url,sourceUrl:catalogUrl,sourceName:'Constructor University official complete undergraduate directory and exact current program pages',checkedAt,
    status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.99,note:'Exact current bachelor identity verified against the official undergraduate directory and its exact program page. Applied Computer Science is a separately delivered online BSc and is retained in addition to the 16 on-campus programs. Fees and application fields remain separate field-level evidence work.',
    canonicalProgramKey:row.url,catalogAcademicYear:'Fall 2026 live undergraduate catalog',catalogSourceUrl:catalogUrl,campus:row.deliveryMode==='online'?'Online':'Bremen campus',teachingLanguage:['English'],attendanceMode:row.attendanceMode,deliveryMode:row.deliveryMode,currentStatus:'current',
  }))
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['constructor.university'],catalogAcademicYear:'Fall 2026 live undergraduate catalog',platform:'Drupal official undergraduate directory and exact program pages',sourceUrls:[catalogUrl,...records.map(record=>record.programUrl)],checkedAt,discoveredCount:records.length,records,exclusions:[],unresolved:[],methodology:'Used the official directory published count of 16 on-campus undergraduate programs as its enumeration denominator, extracted the exact links under the three named schools, and verified each exact page H1 and bachelor subtitle. The separately published and currently open Fall 2026 Applied Computer Science online BSc is added as a seventeenth exact identity. The nested Cybersecurity specialization is not counted as a separate bachelor award.',note:'17 current bachelor identities reconciled: 16 on-campus programs stated by the official directory plus one separately delivered online BSc; zero unresolved rows.'}
  await writeCatalogAudit(resolve(root,'docs/constructor-undergraduate-catalog-audit.json'),result)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: ${result.discoveredCount} = ${records.length} verified + 0 excluded + 0 unresolved\n`)
}

await main()
