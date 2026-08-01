import { copyFile, mkdir, readFile, readdir } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { canonicalCatalogUrl, catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, type CatalogExclusion, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

type SitemapRow={url:string;code:string;version:string;year:number}
const schoolId='catalog-australia-19'
const schoolName='University of Canberra'
const catalogUrl='https://www.canberra.edu.au/services/wcm/site-map/course.xml'
const evidencePath=resolve(process.cwd(),'docs/catalog-evidence/canberra/official-course-sitemap.rendered.txt')
const fallbackEvidencePath='/tmp/canberra-course-sitemap.txt'
const pagesDirectory=resolve(process.cwd(),'docs/catalog-evidence/canberra/pages')
const expectedPublishedRows=367
const expectedCurrentIdentities=185
const expectedBachelors=82
const loadEvidence=async()=>{try{return await readFile(evidencePath,'utf8')}catch{await mkdir(dirname(evidencePath),{recursive:true});await copyFile(fallbackEvidencePath,evidencePath);return readFile(evidencePath,'utf8')}}
const exclusionReason=(title:string)=>{
  if(/^Undergraduate Certificate/i.test(title))return 'Current official course is an Undergraduate Certificate, not a Bachelor award'
  if(/^Diploma/i.test(title))return 'Current official course is a Diploma, not a Bachelor award'
  if(/^Associate Degree/i.test(title))return 'Current official course is an Associate Degree, not a Bachelor award'
  if(/^(?:Graduate|Master|Doctor|Professional Doctorate)/i.test(title))return 'Current official course is a postgraduate award, not an undergraduate Bachelor award'
  return 'Current official course is a foundation, preparation, enabling, non-award, or other non-Bachelor programme'
}

const main=async()=>{
  const evidence=await loadEvidence()
  if(!/URL Source: http:\/\/www\.canberra\.edu\.au\/services\/wcm\/site-map\/course\.xml/i.test(evidence)||!/<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">/i.test(evidence))throw new Error(`${schoolName}: evidence is not the robots-declared official course sitemap.`)
  const published:SitemapRow[]=[...evidence.matchAll(/<loc>(https:\/\/www\.canberra\.edu\.au\/course\/([^/]+)\/([^/]+)\/(\d{4}))<\/loc>/gi)].map(match=>({url:canonicalCatalogUrl(match[1]),code:match[2],version:match[3],year:Number(match[4])}))
  if(published.length!==expectedPublishedRows||new Set(published.map(row=>row.url)).size!==expectedPublishedRows)throw new Error(`${schoolName}: expected ${expectedPublishedRows} unique official course sitemap rows.`)
  const currentByIdentity=new Map<string,SitemapRow>()
  for(const row of published){const key=`${row.code}/${row.version}`;const prior=currentByIdentity.get(key);if(!prior||row.year>prior.year)currentByIdentity.set(key,row)}
  const current=[...currentByIdentity.values()].sort((a,b)=>a.code.localeCompare(b.code)||a.version.localeCompare(b.version))
  if(current.length!==expectedCurrentIdentities)throw new Error(`${schoolName}: expected ${expectedCurrentIdentities} current code/version identities after year reconciliation, received ${current.length}.`)
  const pageFiles=new Set(await readdir(pagesDirectory))
  const checkedAt=currentHongKongDate()
  const records:UndergraduateProgramIdentity[]=[]
  const exclusions:CatalogExclusion[]=[]
  for(const [index,row] of current.entries()){
    const filename=`${row.code}-${row.version}-${row.year}.html`
    if(!pageFiles.has(filename))throw new Error(`${schoolName}: missing exact official page evidence ${filename}`)
    const html=await readFile(resolve(pagesDirectory,filename),'utf8')
    const titleMatch=html.match(/<title>(.*?)\s*\([A-Z0-9]+\)\s*- University of Canberra<\/title>/is)
    const officialName=titleMatch?.[1]?.replace(/&amp;/g,'&').replace(/&#39;/g,"'").replace(/\s+/g,' ').trim()
    if(!officialName)throw new Error(`${schoolName}: exact page lacks a parseable official course title: ${row.url}`)
    if(!/^Bachelor\b/i.test(officialName)){exclusions.push({officialName,url:row.url,reason:exclusionReason(officialName)});continue}
    records.push({id:`program-canberra-${String(index+1).padStart(3,'0')}-${catalogSlug(officialName)}`,schoolId,officialName,degreeType:/\bBachelor\b.*\bBachelor\b/i.test(officialName)?'Combined bachelor degree':/Honours/i.test(officialName)?'Bachelor honours degree':'Bachelor degree',subjectAreas:catalogSubjectAreas(officialName),programUrl:row.url,sourceUrl:catalogUrl,sourceName:'University of Canberra robots-declared official course sitemap and exact course pages',checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.99,note:`Exact title verified from the official ${row.year} course page. Official course code/version: ${row.code}/${row.version}. The latest published year for each stable code/version identity is retained once from the complete course sitemap. Fees and applicant-specific requirements remain separate field-level evidence.`,canonicalProgramKey:`canberra:${row.code}/${row.version}`,catalogAcademicYear:`Latest published course year through ${row.year}; sitemap checked ${checkedAt}`,catalogSourceUrl:catalogUrl,campus:'Confirm on exact course page',teachingLanguage:['English'],attendanceMode:'unknown',deliveryMode:'unknown',currentStatus:'current'})
  }
  if(records.length!==expectedBachelors||records.length+exclusions.length!==expectedCurrentIdentities)throw new Error(`${schoolName}: expected ${expectedBachelors} Bachelor identities and a complete reconciliation.`)
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['canberra.edu.au'],catalogAcademicYear:`Official course sitemap editions 2026–2028 checked ${checkedAt}`,platform:'Canberra robots-declared complete course sitemap plus exact-page classification',sourceUrls:['https://www.canberra.edu.au/robots.txt',catalogUrl],checkedAt,discoveredCount:expectedCurrentIdentities,records,exclusions,unresolved:[],methodology:`Captured every ${expectedPublishedRows} URL in the robots-declared official course sitemap, grouped rows by stable official course code/version, retained the latest published year once for each of ${expectedCurrentIdentities} identities, fetched every exact current course page, retained only exact official titles beginning Bachelor, and assigned every other qualification or non-award identity an explicit exclusion.`,note:`${expectedCurrentIdentities} current official code/version course identities = ${records.length} verified Bachelor identities + ${exclusions.length} explicit non-Bachelor exclusions + 0 unresolved. ${expectedPublishedRows-expectedCurrentIdentities} earlier year URLs were reconciled as edition duplicates rather than counted as separate current programmes.`}
  await writeCatalogAudit(resolve(process.cwd(),'docs/canberra-undergraduate-catalog-audit.json'),result)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: ${expectedCurrentIdentities} = ${records.length} verified + ${exclusions.length} excluded + 0 unresolved (${expectedPublishedRows} edition URLs reconciled).\n`)
}
await main()
