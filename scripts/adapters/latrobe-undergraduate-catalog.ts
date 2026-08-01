import { copyFile, mkdir, readFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { canonicalCatalogUrl, catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, type CatalogExclusion, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

const schoolId='catalog-australia-12'
const schoolName='La Trobe University'
const catalogUrl='https://www.latrobe.edu.au/sitemap.xml'
const evidencePath=resolve(process.cwd(),'docs/catalog-evidence/latrobe/official-sitemap-render.txt')
const fallbackEvidencePath='/tmp/latrobe-jina.txt'
const expectedCourseUrls=395
const expectedBachelorUrls=84

const titleFromUrl=(url:string)=>decodeURIComponent(url.split('/').filter(Boolean).at(-1)||url).split('-').filter(Boolean).map(word=>/^(?:and|of|in|for|with|the)$/i.test(word)?word.toLowerCase():word.charAt(0).toUpperCase()+word.slice(1)).join(' ')
const exclusionReason=(url:string)=>{
  const slug=url.split('/').filter(Boolean).at(-1)||''
  if(/^associate-degree/i.test(slug))return 'Official course sitemap identity is an Associate Degree, not a Bachelor award'
  if(/^diploma-/i.test(slug))return 'Official course sitemap identity is a Diploma, not a Bachelor award'
  if(/^undergraduate-certificate/i.test(slug))return 'Official course sitemap identity is an Undergraduate Certificate, not a Bachelor award'
  if(/^(?:graduate|postgraduate|professional)-certificate|^master-|^doctor-/i.test(slug))return 'Official course sitemap identity is a postgraduate or professional award, not an undergraduate Bachelor award'
  if(/^(?:a-z|study-|undergraduate-open-access)/i.test(slug))return 'Official course sitemap identity is a directory or study-area landing page, not an award'
  return 'Official course sitemap identity is a subject, major, specialisation, pathway, or information page rather than a standalone Bachelor award'
}

const loadEvidence=async()=>{
  try{return await readFile(evidencePath,'utf8')}catch{
    await mkdir(dirname(evidencePath),{recursive:true})
    await copyFile(fallbackEvidencePath,evidencePath)
    return readFile(evidencePath,'utf8')
  }
}

const main=async()=>{
  const evidence=await loadEvidence()
  if(!/URL Source: http:\/\/www\.latrobe\.edu\.au\/sitemap\.xml/i.test(evidence)||!/Title: Sitemap/i.test(evidence))throw new Error(`${schoolName}: evidence is not a rendered copy of the official sitemap.`)
  const urls=[...evidence.matchAll(/\[(https:\/\/www\.latrobe\.edu\.au\/courses\/[^\]]+)\]\(https:\/\/www\.latrobe\.edu\.au\/courses\/[^)]+\)/gi)].map(match=>canonicalCatalogUrl(match[1]))
  const unique=[...new Set(urls)].sort()
  if(unique.length!==expectedCourseUrls)throw new Error(`${schoolName}: expected ${expectedCourseUrls} unique /courses/ identities from the official sitemap, received ${unique.length}.`)
  const bachelorUrls=unique.filter(url=>/\/courses\/bachelor-of-/i.test(url))
  if(bachelorUrls.length!==expectedBachelorUrls)throw new Error(`${schoolName}: expected ${expectedBachelorUrls} Bachelor identities, received ${bachelorUrls.length}.`)
  const checkedAt=currentHongKongDate()
  const records:UndergraduateProgramIdentity[]=[]
  const exclusions:CatalogExclusion[]=[]
  for(const [index,url] of unique.entries()){
    const officialName=titleFromUrl(url)
    if(!/\/courses\/bachelor-of-/i.test(url)){
      exclusions.push({officialName,url,reason:exclusionReason(url)})
      continue
    }
    records.push({
      id:`program-latrobe-${String(index+1).padStart(3,'0')}-${catalogSlug(officialName)}`,
      schoolId,
      officialName,
      degreeType:/\bBachelor\b.*\bBachelor\b/i.test(officialName)?'Combined bachelor degree':/Honours/i.test(officialName)?'Bachelor honours degree':'Bachelor degree',
      subjectAreas:catalogSubjectAreas(officialName),
      programUrl:url,
      sourceUrl:catalogUrl,
      sourceName:'La Trobe University official sitemap',
      checkedAt,
      status:'verified-identity',
      discoveryMethod:'official-course-catalog',
      confidence:.98,
      note:'Exact Bachelor-awarding identity retained from La Trobe University\'s complete official sitemap /courses/ collection. The complete denominator also includes subject, major, specialisation, pathway, certificate, diploma, postgraduate, professional and directory pages, each explicitly excluded. Fees, availability and applicant-specific requirements remain separate field-level evidence.',
      canonicalProgramKey:url,
      catalogAcademicYear:`Live official sitemap checked ${checkedAt}`,
      catalogSourceUrl:catalogUrl,
      campus:'Confirm on exact course page',
      teachingLanguage:['English'],
      attendanceMode:'unknown',
      deliveryMode:'unknown',
      currentStatus:'current',
    })
  }
  if(records.length+exclusions.length!==expectedCourseUrls)throw new Error(`${schoolName}: reconciliation invariant failed.`)
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['latrobe.edu.au'],catalogAcademicYear:`Live official sitemap checked ${checkedAt}`,platform:'La Trobe complete official sitemap /courses/ reconciliation',sourceUrls:[catalogUrl,'https://www.latrobe.edu.au/courses/a-z'],checkedAt,discoveredCount:expectedCourseUrls,records,exclusions,unresolved:[],methodology:`Enumerated every unique /courses/ identity published in La Trobe University's official sitemap, asserted the complete ${expectedCourseUrls}-URL denominator, retained every exact URL whose publisher identity begins bachelor-of-, and assigned every other subject, component, pathway, certificate, diploma, postgraduate, professional, directory or study-area page an explicit exclusion.`,note:`${expectedCourseUrls} complete official sitemap /courses/ identities = ${records.length} verified Bachelor identities + ${exclusions.length} explicit non-Bachelor/information exclusions + 0 unresolved.`}
  await writeCatalogAudit(resolve(process.cwd(),'docs/latrobe-undergraduate-catalog-audit.json'),result)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: ${expectedCourseUrls} = ${records.length} verified + ${exclusions.length} excluded + 0 unresolved.\n`)
}

await main()
