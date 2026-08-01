import { copyFile, mkdir, readFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { canonicalCatalogUrl, catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, type CatalogExclusion, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

const schoolId='catalog-australia-18'
const schoolName='Western Sydney University'
const catalogUrl='https://www.westernsydney.edu.au/digital.undergraduate.sitemap.xml'
const evidencePath=resolve(process.cwd(),'docs/catalog-evidence/western-sydney/official-digital-undergraduate-sitemap.rendered.txt')
const fallbackEvidencePath='/tmp/wsu-undergrad-sitemap.txt'
const expectedSitemapUrls=1401
const expectedProgramUrls=139
const expectedBachelors=137
const loadEvidence=async()=>{try{return await readFile(evidencePath,'utf8')}catch{await mkdir(dirname(evidencePath),{recursive:true});await copyFile(fallbackEvidencePath,evidencePath);return readFile(evidencePath,'utf8')}}
const titleFromUrl=(url:string)=>decodeURIComponent(url.split('/').at(-1)||url).split('-').filter(Boolean).map(word=>/^(?:and|of|in|for|with|the|to)$/i.test(word)?word.toLowerCase():/^(ai)$/i.test(word)?word.toUpperCase():word.charAt(0).toUpperCase()+word.slice(1)).join(' ')
const main=async()=>{
  const evidence=await loadEvidence()
  if(!/URL Source: http:\/\/www\.westernsydney\.edu\.au\/digital\.undergraduate\.sitemap\.xml/i.test(evidence)||!/Title: Sitemap/i.test(evidence))throw new Error(`${schoolName}: evidence is not the official undergraduate sitemap declared by the publisher's sitemap index.`)
  const all=[...evidence.matchAll(/\[(https:\/\/www\.westernsydney\.edu\.au\/[^\]]+)\]\(https:\/\/www\.westernsydney\.edu\.au\/[^)]+\)/gi)].map(match=>canonicalCatalogUrl(match[1]))
  const unique=[...new Set(all)]
  if(unique.length!==expectedSitemapUrls)throw new Error(`${schoolName}: expected ${expectedSitemapUrls} unique official undergraduate-site sitemap URLs, received ${unique.length}.`)
  const programs=unique.filter(url=>/\/future\/study\/courses\/undergraduate\/[^/]+$/i.test(url)).sort()
  if(programs.length!==expectedProgramUrls)throw new Error(`${schoolName}: expected ${expectedProgramUrls} exact undergraduate programme URLs, received ${programs.length}.`)
  const checkedAt=currentHongKongDate()
  const records:UndergraduateProgramIdentity[]=[]
  const exclusions:CatalogExclusion[]=[]
  for(const [index,url] of programs.entries()){
    const officialName=titleFromUrl(url)
    if(!/^Bachelor\b/i.test(officialName)){exclusions.push({officialName,url,reason:/^Associate Degree/i.test(officialName)?'Official undergraduate programme identity is an Associate Degree, not a Bachelor award':'Official undergraduate programme identity is a Doctor of Medicine, not a Bachelor award'});continue}
    records.push({id:`program-western-sydney-${String(index+1).padStart(3,'0')}-${catalogSlug(officialName)}`,schoolId,officialName,degreeType:/\bBachelor\b.*\bBachelor\b/i.test(officialName)?'Combined bachelor degree':/Honours/i.test(officialName)?'Bachelor honours degree':'Bachelor degree',subjectAreas:catalogSubjectAreas(officialName),programUrl:url,sourceUrl:catalogUrl,sourceName:'Western Sydney University official dedicated undergraduate sitemap',checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.99,note:'Exact Bachelor identity retained from the publisher\'s dedicated digital.undergraduate sitemap and stable /future/study/courses/undergraduate/{programme} namespace. The whole sitemap was reconciled before isolating the exact programme namespace. Fees and applicant-specific requirements remain separate field-level evidence.',canonicalProgramKey:url,catalogAcademicYear:`Live dedicated undergraduate sitemap checked ${checkedAt}`,catalogSourceUrl:catalogUrl,campus:'Confirm on exact course page',teachingLanguage:['English'],attendanceMode:'unknown',deliveryMode:'unknown',currentStatus:'current'})
  }
  if(records.length!==expectedBachelors||records.length+exclusions.length!==expectedProgramUrls)throw new Error(`${schoolName}: reconciliation invariant failed.`)
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['westernsydney.edu.au'],catalogAcademicYear:`Live dedicated undergraduate sitemap checked ${checkedAt}`,platform:'Western Sydney dedicated digital undergraduate sitemap structural programme collection',sourceUrls:['https://www.westernsydney.edu.au/sitemap-index.xml',catalogUrl],checkedAt,discoveredCount:expectedProgramUrls,records,exclusions,unresolved:[],methodology:`Captured all ${expectedSitemapUrls} URLs in the official digital.undergraduate sitemap declared by Western Sydney's sitemap index, isolated every exact identity in the publisher's stable /future/study/courses/undergraduate/{programme} namespace, retained all titles beginning Bachelor, and explicitly excluded the Associate Degree and Doctor of Medicine identities.`,note:`${expectedProgramUrls} complete official undergraduate programme identities = ${records.length} verified Bachelor identities + ${exclusions.length} explicit non-Bachelor exclusions + 0 unresolved. The remaining ${expectedSitemapUrls-expectedProgramUrls} dedicated-sitemap URLs are undergraduate-site content, study-area, support, news and navigation pages outside the exact programme namespace.`}
  await writeCatalogAudit(resolve(process.cwd(),'docs/western-sydney-undergraduate-catalog-audit.json'),result)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: ${expectedProgramUrls} = ${records.length} verified + ${exclusions.length} excluded + 0 unresolved (${expectedSitemapUrls} dedicated-site URLs reconciled).\n`)
}
await main()
