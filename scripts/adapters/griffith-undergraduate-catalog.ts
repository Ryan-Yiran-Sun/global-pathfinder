import { copyFile, mkdir, readFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { canonicalCatalogUrl, catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, type CatalogExclusion, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

const schoolId='catalog-australia-9'
const schoolName='Griffith University'
const catalogUrl='https://www.griffith.edu.au/sitemap/degrees.xml'
const evidencePath=resolve(process.cwd(),'docs/catalog-evidence/griffith/official-degrees-sitemap.rendered.txt')
const fallbackEvidencePath='/tmp/griffith-degree-sitemap.txt'
const expectedTotal=351
const expectedBachelors=167
const loadEvidence=async()=>{try{return await readFile(evidencePath,'utf8')}catch{await mkdir(dirname(evidencePath),{recursive:true});await copyFile(fallbackEvidencePath,evidencePath);return readFile(evidencePath,'utf8')}}
const identityFromUrl=(url:string)=>{
  const slug=decodeURIComponent(url.split('/').at(-1)||url).replace(/-\d+$/,'')
  return slug.split('-').filter(Boolean).map(word=>/^(?:and|of|in|for|with|the|to)$/i.test(word)?word.toLowerCase():/^(?:stem)$/i.test(word)?word.toUpperCase():word.charAt(0).toUpperCase()+word.slice(1)).join(' ')
}
const exclusionReason=(name:string)=>{
  if(/^Diploma/i.test(name))return 'Official degree sitemap identity is a Diploma, not a Bachelor award'
  if(/^Undergraduate Certificate/i.test(name))return 'Official degree sitemap identity is an Undergraduate Certificate, not a Bachelor award'
  if(/^(?:Graduate|Master|Masters|Executive Master|Doctor|Doctoral|Juris Doctor)/i.test(name))return 'Official degree sitemap identity is a postgraduate or research award, not an undergraduate Bachelor award'
  return 'Official degree sitemap identity is a preparation, qualifying, prescribing, study-abroad, non-award, or other non-Bachelor programme'
}
const main=async()=>{
  const evidence=await loadEvidence()
  if(!/URL Source: http:\/\/www\.griffith\.edu\.au\/sitemap\/degrees\.xml/i.test(evidence)||!/Title: Sitemap/i.test(evidence))throw new Error(`${schoolName}: evidence is not the robots-declared official degrees sitemap.`)
  const urls=[...evidence.matchAll(/\[(https:\/\/www\.griffith\.edu\.au\/study\/degrees\/[^\]]+)\]\(https:\/\/www\.griffith\.edu\.au\/study\/degrees\/[^)]+\)/gi)].map(match=>canonicalCatalogUrl(match[1]))
  const unique=[...new Set(urls)].sort()
  if(unique.length!==expectedTotal)throw new Error(`${schoolName}: expected ${expectedTotal} unique official degree URLs, received ${unique.length}.`)
  const checkedAt=currentHongKongDate()
  const records:UndergraduateProgramIdentity[]=[]
  const exclusions:CatalogExclusion[]=[]
  for(const [index,url] of unique.entries()){
    const officialName=identityFromUrl(url)
    if(!/^Bachelor\b/i.test(officialName)){exclusions.push({officialName,url,reason:exclusionReason(officialName)});continue}
    const code=url.match(/-(\d+)$/)?.[1]
    records.push({id:`program-griffith-${String(index+1).padStart(3,'0')}-${catalogSlug(officialName)}`,schoolId,officialName,degreeType:/\bBachelor\b.*\bBachelor\b/i.test(officialName)?'Combined bachelor degree':/Honours/i.test(officialName)?'Bachelor honours degree':'Bachelor degree',subjectAreas:catalogSubjectAreas(officialName),programUrl:url,sourceUrl:catalogUrl,sourceName:'Griffith University robots-declared official degrees sitemap',checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.99,note:`Exact Bachelor identity retained from Griffith's complete official degree sitemap. Official programme number: ${code||'encoded in exact URL'}. Fees, intakes, campus availability and applicant-specific requirements remain separate field-level evidence.`,canonicalProgramKey:url,catalogAcademicYear:`Live official degrees sitemap checked ${checkedAt}`,catalogSourceUrl:catalogUrl,campus:'Confirm on exact degree page',teachingLanguage:['English'],attendanceMode:'unknown',deliveryMode:'unknown',currentStatus:'current'})
  }
  if(records.length!==expectedBachelors||records.length+exclusions.length!==expectedTotal)throw new Error(`${schoolName}: expected ${expectedBachelors} Bachelor identities and a complete reconciliation.`)
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['griffith.edu.au'],catalogAcademicYear:`Live official degrees sitemap checked ${checkedAt}`,platform:'Griffith robots-declared complete official degrees sitemap',sourceUrls:['https://www.griffith.edu.au/robots.txt',catalogUrl],checkedAt,discoveredCount:expectedTotal,records,exclusions,unresolved:[],methodology:`Captured every exact degree URL in the dedicated official degrees sitemap declared in Griffith's robots.txt, asserted the complete ${expectedTotal}-identity denominator, retained every publisher identity beginning bachelor-, and assigned all diploma, undergraduate certificate, postgraduate, research, preparation, qualifying, prescribing, study-abroad and other non-Bachelor identities explicit exclusions.`,note:`${expectedTotal} complete official degree identities = ${records.length} verified Bachelor identities + ${exclusions.length} explicit non-Bachelor exclusions + 0 unresolved.`}
  await writeCatalogAudit(resolve(process.cwd(),'docs/griffith-undergraduate-catalog-audit.json'),result)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: ${expectedTotal} = ${records.length} verified + ${exclusions.length} excluded + 0 unresolved.\n`)
}
await main()
