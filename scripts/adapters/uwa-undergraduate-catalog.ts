import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { canonicalCatalogUrl, catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, type CatalogExclusion, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

const schoolId='catalog-australia-3'
const schoolName='University of Western Australia'
const catalogUrl='https://www.uwa.edu.au/courses/sitemap.xml'
const evidenceDirectory=resolve(process.cwd(),'docs/catalog-evidence/uwa')
const expectedTotal=259
const decode=(value:string)=>value.replace(/&amp;/g,'&').replace(/&#39;|&apos;/g,"'").replace(/&quot;/g,'"').replace(/\s+/g,' ').trim()
const labelFromSlug=(url:string)=>decodeURIComponent(url.split('/').filter(Boolean).at(-1)||url).replace(/-/g,' ').replace(/\b\w/g,value=>value.toUpperCase())
const bachelorCandidate=(url:string)=>/\/(?:bachelor|combined-bachelor|assured-pathway|diploma|undergraduate|honours)/i.test(url)

const main=async()=>{
  const xml=await readFile(resolve(evidenceDirectory,'courses-sitemap.xml'),'utf8')
  if(!/<urlset[^>]+sitemaps\.org\/schemas\/sitemap/i.test(xml))throw new Error(`${schoolName}: evidence is not the official course URL sitemap.`)
  const urls=[...xml.matchAll(/<loc>(https:\/\/www\.uwa\.edu\.au\/courses\/[^<]+)<\/loc>/gi)].map(match=>canonicalCatalogUrl(decode(match[1])))
  if(urls.length!==expectedTotal||new Set(urls).size!==expectedTotal)throw new Error(`${schoolName}: expected ${expectedTotal} unique official sitemap URLs, received ${urls.length} rows and ${new Set(urls).size} unique URLs.`)
  const checkedAt=currentHongKongDate()
  const records:UndergraduateProgramIdentity[]=[]
  const exclusions:CatalogExclusion[]=[]
  for(const [index,url] of urls.entries()){
    if(!bachelorCandidate(url)){
      exclusions.push({officialName:labelFromSlug(url),url,reason:'Official course sitemap identity does not identify a bachelor-awarding undergraduate course'})
      continue
    }
    const code=url.split('/courses/')[1]?.split('/')[0]||''
    const html=await readFile(resolve(evidenceDirectory,'pages',`${code}.html`),'utf8')
    const pageTitle=decode(html.match(/<title[^>]*>(.*?)<\/title>/is)?.[1]||'')
    if(!pageTitle||/Page not found/i.test(pageTitle)){
      exclusions.push({officialName:labelFromSlug(url),url,reason:'Stale official sitemap identity currently resolves to the publisher Page not found state'})
      continue
    }
    const officialName=pageTitle.replace(/\s*\([A-Z]{2}\d{3}\)\s*\|.*$/i,'').replace(/\s*\|\s*University of Western Australia.*$/i,'').trim()
    if(!/^Bachelor\b/i.test(officialName))throw new Error(`${schoolName}: unresolved candidate title ${officialName} at ${url}`)
    records.push({
      id:`program-uwa-${String(index+1).padStart(3,'0')}-${catalogSlug(officialName)}`,
      schoolId,
      officialName,
      degreeType:/\b(?:Master|Doctor)\b/i.test(officialName)?'Integrated bachelor and postgraduate pathway':/\bBachelor\b.*\bBachelor\b/i.test(officialName)?'Combined bachelor degree':/Honours/i.test(officialName)?'Bachelor honours degree':'Bachelor degree',
      subjectAreas:catalogSubjectAreas(officialName),
      programUrl:url,
      sourceUrl:catalogUrl,
      sourceName:'University of Western Australia official course sitemap and exact course page',
      checkedAt,
      status:'verified-identity',
      discoveryMethod:'official-course-catalog',
      confidence:.99,
      note:`Exact current title verified from the official course page and reconciled against every URL in UWA's dedicated course sitemap. Course code: ${code.toUpperCase()}. Integrated bachelor/master or bachelor/doctor pathways and combined bachelor awards remain distinct because UWA publishes each as an exact course identity. Fees and applicant-specific requirements remain separate field-level evidence.`,
      canonicalProgramKey:url,
      catalogAcademicYear:`Live official course sitemap checked ${checkedAt}`,
      catalogSourceUrl:catalogUrl,
      campus:'Confirm on exact course page',
      teachingLanguage:['English'],
      attendanceMode:'unknown',
      deliveryMode:'unknown',
      currentStatus:'current',
    })
  }
  if(records.length+exclusions.length!==expectedTotal)throw new Error(`${schoolName}: reconciliation invariant failed.`)
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['uwa.edu.au'],catalogAcademicYear:`Live official course sitemap checked ${checkedAt}`,platform:'UWA Next.js complete official course sitemap',sourceUrls:[catalogUrl],checkedAt,discoveredCount:expectedTotal,records,exclusions,unresolved:[],methodology:'Used UWA’s dedicated /courses/sitemap.xml as the authoritative finite denominator, asserted 259 unique exact course URLs, classified every sitemap row, fetched every bachelor-pattern candidate exact page, retained only pages whose current official title identifies a Bachelor award, explicitly excluded all non-bachelor award URLs, and separately excluded stale sitemap entries whose official exact page currently returns UWA’s Page not found state.',note:`${expectedTotal} complete official course sitemap identities = ${records.length} verified current bachelor or integrated bachelor identities + ${exclusions.length} explicit non-bachelor or stale-page exclusions + 0 unresolved.`}
  await writeCatalogAudit(resolve(process.cwd(),'docs/uwa-undergraduate-catalog-audit.json'),result)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: ${expectedTotal} = ${records.length} verified + ${exclusions.length} excluded + 0 unresolved.\n`)
}

await main()
