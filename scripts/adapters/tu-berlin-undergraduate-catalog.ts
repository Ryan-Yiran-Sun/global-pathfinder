import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { canonicalCatalogUrl, catalogSlug, catalogSubjectAreas, currentHongKongDate, readOfficialOrEvidence, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'
import { writeJsonAtomic } from '../lib/atomic-json'

const schoolId='catalog-germany-13';const schoolName='TU Berlin';const root=process.cwd();const refresh=process.argv.includes('--refresh')
const catalogUrl='https://www.tu.berlin/studieren/studienangebot/gesamtes-studienangebot?tx_tubstudypaths_studypathlist%5Bfilter%5D%5B0%5D=degreeType%3ABachelor&cHash=d1fd74cc9a679394506db74984b29065'
const text=(value:string)=>value.replace(/&amp;/gi,'&').replace(/&ouml;/gi,'ö').replace(/&auml;/gi,'ä').replace(/&uuml;/gi,'ü').replace(/&szlig;/gi,'ß').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim()
export const parseTuBerlinRows=(html:string,pageUrl:string)=>{
  const rows=[] as Array<{officialName:string;programUrl:string;degreeType:string;teachingLanguage:string}>
  for(const match of html.matchAll(/<a\b[^>]*href=["']([^"']*\/studiengang\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)){
    const content=text(match[2]);const degreeType=content.match(/Abschluss\s+(Bachelor of (?:Science|Arts|Engineering))/i)?.[1]||''
    if(!degreeType)continue
    const officialName=content.split(/\s+Abschluss\s+/i)[0].trim();const teachingLanguage=content.match(/Lehrsprache\s+(.+)$/i)?.[1]?.trim()||''
    rows.push({officialName,programUrl:canonicalCatalogUrl(new URL(match[1].replaceAll('&amp;','&'),pageUrl).href),degreeType,teachingLanguage})
  }
  return rows
}
export const main=async()=>{
  const first=await readOfficialOrEvidence(catalogUrl,resolve(root,'docs/catalog-evidence/germany/tu-berlin/page-01.html'),refresh,{minLength:80_000})
  const pagination=[...first.matchAll(/href=["']([^"']*tx_tubstudypaths_studypathlist[^"']*page[^"']*)/gi)].map(match=>canonicalCatalogUrl(new URL(match[1].replaceAll('&amp;','&'),catalogUrl).href))
  const pageUrls=[catalogUrl,...new Set(pagination)].filter(url=>!url.includes('%5Bpage%5D=1')).sort()
  const pages=await Promise.all(pageUrls.map((url,index)=>readOfficialOrEvidence(url,resolve(root,'docs/catalog-evidence/germany/tu-berlin',`page-${String(index+1).padStart(2,'0')}.html`),refresh,{minLength:70_000})))
  const rows=[...new Map(pages.flatMap((html,index)=>parseTuBerlinRows(html,pageUrls[index])).map(row=>[row.programUrl,row])).values()]
  if(rows.length!==50)throw new Error(`TU Berlin official Bachelor filter expected 50 unique rows, found ${rows.length}.`)
  const checkedAt=currentHongKongDate();const records:UndergraduateProgramIdentity[]=rows.map((row,index)=>({id:`program-${schoolId}-${catalogSlug(row.officialName)}-${String(index+1).padStart(3,'0')}`,schoolId,officialName:row.officialName,degreeType:row.degreeType,subjectAreas:catalogSubjectAreas(row.officialName),programUrl:row.programUrl,sourceUrl:catalogUrl,sourceName:'TU Berlin official complete Bachelor-filtered study-program directory',checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.99,note:'Exact current bachelor identity from the official degree-type-filtered directory. Directory teaching language is context only, not an applicant language threshold. Fees and application fields remain separate evidence.',canonicalProgramKey:row.programUrl,catalogAcademicYear:'Live official catalogue checked 2026-07-30',catalogSourceUrl:catalogUrl,campus:'Berlin',teachingLanguage:row.teachingLanguage?[row.teachingLanguage]:[],attendanceMode:'full-time',deliveryMode:'on-campus',currentStatus:'current'}))
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['tu.berlin'],catalogAcademicYear:'Live official catalogue checked 2026-07-30',platform:'TYPO3 tub_studypaths degree-filtered paginated directory',sourceUrls:pageUrls,checkedAt,discoveredCount:records.length,records,exclusions:[],unresolved:[],methodology:'Applied the official Bachelor degree filter, traversed every published pagination URL, deduplicated by exact official programme URL and required every retained card to publish a Bachelor credential.',note:'50 official Bachelor-filtered rows = 50 verified exact identities + 0 excluded + 0 unresolved.'}
  await writeCatalogAudit(resolve(root,'docs/import-staging/germany/catalogs',`${schoolId}-audit.json`),result);await writeJsonAtomic(resolve(root,'docs/import-staging/germany/catalogs',`${schoolId}.json`),result)
  process.stdout.write('TU Berlin: 50 verified, 0 excluded, 0 unresolved.\n')
}
if(process.argv[1]?.endsWith('tu-berlin-undergraduate-catalog.ts'))await main()
