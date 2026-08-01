import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import {
  catalogSlug,
  catalogSubjectAreas,
  currentHongKongDate,
  importCatalogReconciliation,
  readOfficialOrEvidence,
  type CatalogReconciliation,
  writeCatalogAudit,
} from '../lib/catalog-reconciliation'

const schoolId='catalog-germany-4'
const schoolName='Free University of Berlin'
const catalogUrl='https://www.fu-berlin.de/en/studium/studienangebot/grundstaendige/index.html'
const root=process.cwd()

const decode=(value:string)=>value.replace(/&amp;/gi,'&').replace(/&nbsp;|&#160;/gi,' ').replace(/&ndash;|&#8211;/gi,'–').replace(/&mdash;|&#8212;/gi,'—').replace(/&rsquo;/gi,'’').replace(/&#0?39;|&apos;/gi,"'").replace(/&#(\d+);/g,(_match,code:string)=>String.fromCodePoint(Number(code)))
const visible=(value:string)=>decode(value.replace(/<[^>]+>/g,' ')).replace(/\s+/g,' ').trim()

export const parseFuBerlinUndergraduateDirectory=(html:string)=>{
  const candidates=[...html.matchAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)]
    .map(match=>({url:new URL(decode(match[1]),catalogUrl).toString(),officialName:visible(match[2])}))
    .filter(row=>row.officialName&&(
      /\/studium\/studienangebot\/grundstaendige\/[^/?#]+\/index\.html(?:[?#]|$)/i.test(new URL(row.url).pathname)
      || /(?:^|\.)charite\.de$/i.test(new URL(row.url).hostname)
    ))
  const unique=[...new Map(candidates.map(row=>[row.url,row])).values()]
  const exclusions=unique.filter(row=>/Study Programs in Cooperation|What are bachelor/i.test(row.officialName))
  const verified=unique.filter(row=>!exclusions.includes(row))
  return {discovered:unique,verified,exclusions}
}

const degreeTypeFor=(name:string,url:string)=>{
  if(/state examination|pharmacy|veterinary medicine|dentistry|medical curriculum/i.test(`${name} ${url}`))return 'State Examination'
  if(/midwifery|nursing/i.test(`${name} ${url}`))return 'Bachelor of Science'
  return 'Undergraduate bachelor route (award published on exact programme page)'
}

const main=async()=>{
  const html=await readOfficialOrEvidence(catalogUrl,resolve(root,'docs/catalog-evidence/fu-berlin/undergraduate-directory.html'),process.argv.includes('--refresh'),{minLength:60_000,timeoutMs:90_000})
  const {discovered,verified,exclusions}=parseFuBerlinUndergraduateDirectory(html)
  if(discovered.length!==129||verified.length!==127||exclusions.length!==2)throw new Error(`${schoolName}: expected 129 official directory identities = 127 programmes + 2 exclusions; found ${discovered.length}/${verified.length}/${exclusions.length}.`)
  const checkedAt=currentHongKongDate()
  const records:UndergraduateProgramIdentity[]=verified.map((row,index)=>({
    id:`program-${schoolId}-${catalogSlug(`${row.officialName}-${new URL(row.url).pathname}`)}-${String(index+1).padStart(3,'0')}`,
    schoolId,
    officialName:row.officialName,
    degreeType:degreeTypeFor(row.officialName,row.url),
    subjectAreas:catalogSubjectAreas(row.officialName),
    programUrl:row.url,
    sourceUrl:catalogUrl,
    sourceName:'Freie Universität Berlin official Bachelor’s Degree and State Exam directory',
    checkedAt,
    status:'verified-identity',
    discoveryMethod:'official-course-catalog',
    confidence:.99,
    note:'Exact current undergraduate route from the complete official Bachelor’s Degree and State Exam directory. Mono-bachelor, combined-bachelor component, teacher-training component and state-examination routes remain separate because the official catalogue publishes distinct canonical pages. Fees and admissions are separate evidence chains.',
    canonicalProgramKey:row.url,
    catalogAcademicYear:'2026-2027 live official directory',
    catalogSourceUrl:catalogUrl,
    campus:'Berlin',
    attendanceMode:'full-time',
    deliveryMode:'on-campus',
    currentStatus:'current',
  }))
  const result:CatalogReconciliation={
    schoolId,schoolName,catalogUrl,
    expectedDomains:['fu-berlin.de','charite.de'],
    catalogAcademicYear:'2026-2027 live official directory',
    platform:'Freie Universität Berlin official complete HTML degree directory',
    sourceUrls:[catalogUrl,...records.map(record=>record.programUrl)],
    checkedAt,
    discoveredCount:discovered.length,
    records,
    exclusions:exclusions.map(row=>({officialName:row.officialName,url:row.url,reason:'Navigation/explanatory page in the official directory, not an individual award-bearing programme.'})),
    unresolved:[],
    methodology:'Parsed every unique programme link published in the complete official Bachelor’s Degree and State Exam directory, including the five named Charité cooperative undergraduate routes. Deduplicated repeated teacher-training links by canonical URL and excluded only two explicitly identified navigation/explanatory pages.',
    note:'129 unique official directory identities = 127 exact undergraduate programme routes + 2 explicit non-programme exclusions + 0 unresolved.',
  }
  await writeCatalogAudit(resolve(root,'docs/catalog-evidence/fu-berlin/catalog-audit.json'),result)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: 129 = 127 verified + 2 excluded + 0 unresolved.\n`)
}

if(process.argv[1]?.endsWith('fu-berlin-undergraduate-catalog.ts'))await main()
