import { copyFile, mkdir, readFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { canonicalCatalogUrl, catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, type CatalogExclusion, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

const schoolId='catalog-australia-15'
const schoolName='University of Tasmania'
const catalogUrl='https://www.utas.edu.au/courses/sitemap.xml'
const evidencePath=resolve(process.cwd(),'docs/catalog-evidence/tasmania/official-courses-sitemap.rendered.txt')
const fallbackEvidencePath='/tmp/utas-course-sitemap.txt'
const expectedAllCourseSiteUrls=3262
const expectedProgramUrls=353
const expectedBachelorUrls=95
const loadEvidence=async()=>{try{return await readFile(evidencePath,'utf8')}catch{await mkdir(dirname(evidencePath),{recursive:true});await copyFile(fallbackEvidencePath,evidencePath);return readFile(evidencePath,'utf8')}}
const parseIdentity=(url:string)=>{
  const slug=decodeURIComponent(url.split('/').at(-1)||url)
  const match=slug.match(/^([^-]+)-(.+)$/)
  if(!match)throw new Error(`${schoolName}: unparseable official programme URL ${url}`)
  const officialName=match[2].split('-').filter(Boolean).map(word=>/^(?:and|of|in|for|with|the)$/i.test(word)?word.toLowerCase():word.charAt(0).toUpperCase()+word.slice(1)).join(' ')
  return {code:match[1].toUpperCase(),officialName}
}
const exclusionReason=(name:string)=>{
  if(/^Undergraduate Certificate/i.test(name))return 'Official programme identity is an Undergraduate Certificate, not a Bachelor award'
  if(/^(?:Advanced )?Diploma/i.test(name))return 'Official programme identity is a Diploma, not a Bachelor award'
  if(/^Associate Degree/i.test(name))return 'Official programme identity is an Associate Degree, not a Bachelor award'
  if(/^(?:Graduate|Master|Masters|Doctor)/i.test(name))return 'Official programme identity is a postgraduate or research award, not an undergraduate Bachelor award'
  return 'Official programme identity is a pathway, enabling, cross-institutional, short, English-language, non-award, or other non-Bachelor programme'
}
const main=async()=>{
  const evidence=await loadEvidence()
  if(!/URL Source: http:\/\/www\.utas\.edu\.au\/courses\/sitemap\.xml/i.test(evidence)||!/Title: Sitemap/i.test(evidence))throw new Error(`${schoolName}: evidence is not the robots-declared official courses sitemap.`)
  const all=[...evidence.matchAll(/\[(https:\/\/www\.utas\.edu\.au\/courses\/[^\]]+)\]\(https:\/\/www\.utas\.edu\.au\/courses\/[^)]+\)/gi)].map(match=>canonicalCatalogUrl(match[1]))
  const unique=[...new Set(all)]
  if(unique.length!==expectedAllCourseSiteUrls)throw new Error(`${schoolName}: expected ${expectedAllCourseSiteUrls} unique course-site sitemap URLs, received ${unique.length}.`)
  const programs=unique.filter(url=>/\/courses\/[^/]+\/courses\/[^/]+$/i.test(url)).sort()
  if(programs.length!==expectedProgramUrls)throw new Error(`${schoolName}: expected ${expectedProgramUrls} exact programme URLs, received ${programs.length}.`)
  const checkedAt=currentHongKongDate()
  const records:UndergraduateProgramIdentity[]=[]
  const exclusions:CatalogExclusion[]=[]
  for(const [index,url] of programs.entries()){
    const {code,officialName}=parseIdentity(url)
    if(!/^Bachelor\b/i.test(officialName)&&!/^Double Degree\b/i.test(officialName)){exclusions.push({officialName,url,reason:exclusionReason(officialName)});continue}
    records.push({id:`program-tasmania-${String(index+1).padStart(3,'0')}-${catalogSlug(officialName)}`,schoolId,officialName,degreeType:/^Double Degree|\bBachelor\b.*\bBachelor\b/i.test(officialName)?'Combined bachelor degree':/Honours/i.test(officialName)?'Bachelor honours degree':'Bachelor degree',subjectAreas:catalogSubjectAreas(officialName),programUrl:url,sourceUrl:catalogUrl,sourceName:'University of Tasmania robots-declared official courses sitemap',checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.98,note:`Exact award identity and official course code ${code} retained from the complete dedicated course-site sitemap. Faculty /courses/ URLs are programme identities; all /units/ and course-site navigation pages remain outside the programme denominator, while every non-Bachelor programme URL is explicitly excluded. Fees and applicant-specific requirements remain separate field-level evidence.`,canonicalProgramKey:`utas:${code}`,catalogAcademicYear:`Live official courses sitemap checked ${checkedAt}`,catalogSourceUrl:catalogUrl,campus:'Confirm on exact course page',teachingLanguage:['English'],attendanceMode:'unknown',deliveryMode:'unknown',currentStatus:'current'})
  }
  if(records.length!==expectedBachelorUrls||records.length+exclusions.length!==expectedProgramUrls)throw new Error(`${schoolName}: expected ${expectedBachelorUrls} Bachelor identities and a complete reconciliation.`)
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['utas.edu.au'],catalogAcademicYear:`Live official courses sitemap checked ${checkedAt}`,platform:'Tasmania robots-declared complete courses sitemap structural reconciliation',sourceUrls:['https://www.utas.edu.au/robots.txt',catalogUrl],checkedAt,discoveredCount:expectedProgramUrls,records,exclusions,unresolved:[],methodology:`Captured all ${expectedAllCourseSiteUrls} URLs in the robots-declared official courses sitemap, used the publisher's stable /courses/{faculty}/courses/{code-title} structure to isolate every one of ${expectedProgramUrls} programme identities from ${expectedAllCourseSiteUrls-expectedProgramUrls} unit and navigation URLs, retained every exact Bachelor or explicitly named Double Degree award, and assigned every other programme identity an explicit exclusion.`,note:`${expectedProgramUrls} complete official programme identities = ${records.length} verified Bachelor/double-degree identities + ${exclusions.length} explicit non-Bachelor exclusions + 0 unresolved. The complete site sitemap also contains 2,895 unit pages and 14 course-site navigation pages, which are structurally outside the programme denominator.`}
  await writeCatalogAudit(resolve(process.cwd(),'docs/tasmania-undergraduate-catalog-audit.json'),result)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: ${expectedProgramUrls} = ${records.length} verified + ${exclusions.length} excluded + 0 unresolved (${expectedAllCourseSiteUrls} course-site URLs reconciled).\n`)
}
await main()
