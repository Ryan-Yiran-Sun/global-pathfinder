import { copyFile, mkdir, readFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { canonicalCatalogUrl, catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, type CatalogExclusion, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

type DegreeRow={title:string;url:string;summary:string}
const schoolId='catalog-australia-14'
const schoolName='University of Newcastle Australia'
const catalogUrl='https://www.newcastle.edu.au/degrees'
const sitemapUrl='https://www.newcastle.edu.au/designs/uon-2016/sitemaps/degrees-sitemap'
const evidencePath=resolve(process.cwd(),'docs/catalog-evidence/newcastle/official-degrees-a-z.rendered.txt')
const sitemapEvidencePath=resolve(process.cwd(),'docs/catalog-evidence/newcastle/official-degrees-sitemap.rendered.txt')
const fallbackEvidencePath='/tmp/newcastle-degrees.txt'
const fallbackSitemapPath='/tmp/newcastle-degree-sitemap.txt'
const expectedTotal=284
const expectedBachelorTotal=151

const loadEvidence=async(path:string,fallback:string)=>{try{return await readFile(path,'utf8')}catch{await mkdir(dirname(path),{recursive:true});await copyFile(fallback,path);return readFile(path,'utf8')}}
const exclusionReason=(title:string)=>{
  if(/^Undergraduate Certificate/i.test(title))return 'Official A–Z identity is an Undergraduate Certificate, not a Bachelor award'
  if(/^Diploma/i.test(title))return 'Official A–Z identity is a Diploma, not a Bachelor award'
  if(/^Associate Degree/i.test(title))return 'Official A–Z identity is an Associate Degree, not a Bachelor award'
  if(/^(?:Graduate|Master|Juris Doctor|Doctor|Executive|MBA)/i.test(title))return 'Official A–Z identity is a postgraduate award, not an undergraduate Bachelor award'
  return 'Official A–Z identity does not identify a Bachelor award'
}

export const parseNewcastleCatalogEvidence=(evidence:string,sitemapEvidence:string,date=currentHongKongDate()):CatalogReconciliation=>{
  if(!/# Our degrees/i.test(evidence)||!/## Browse our degrees/i.test(evidence))throw new Error(`${schoolName}: evidence is not the official complete Our degrees A–Z page.`)
  if(!/Title: Sitemap/i.test(sitemapEvidence)||!/degrees-sitemap/i.test(sitemapEvidence))throw new Error(`${schoolName}: supporting evidence is not the official robots-declared degrees sitemap.`)
  const rows:DegreeRow[]=[]
  for(const line of evidence.split('\n')){
    const match=line.match(/^\[([^\]]+)\]\((https?:\/\/(?:www\.newcastle\.edu\.au\/degrees\/[^)]+|handbook\.newcastle\.edu\.au\/program\/[^)]+))\)(.*)\[Save\]/)
    if(match)rows.push({title:match[1].trim(),url:canonicalCatalogUrl(match[2]).replace(/^http:\/\//i,'https://'),summary:match[3].trim()})
  }
  if(rows.length!==expectedTotal||new Set(rows.map(row=>row.url)).size!==expectedTotal||new Set(rows.map(row=>row.title)).size!==expectedTotal)throw new Error(`${schoolName}: expected ${expectedTotal} unique official A–Z degree identities, received ${rows.length} rows, ${new Set(rows.map(row=>row.url)).size} URLs and ${new Set(rows.map(row=>row.title)).size} titles.`)
  if(rows.filter(row=>/^Bachelor\b/i.test(row.title)).length!==expectedBachelorTotal)throw new Error(`${schoolName}: expected ${expectedBachelorTotal} Bachelor identities.`)
  const sitemapUrls=[...sitemapEvidence.matchAll(/\[(https:\/\/www\.newcastle\.edu\.au\/degrees(?:\/[^\]]*)?)\]\(https:\/\/www\.newcastle\.edu\.au\/degrees[^)]*\)/gi)].map(match=>canonicalCatalogUrl(match[1]))
  if(new Set(sitemapUrls).size!==266)throw new Error(`${schoolName}: expected 266 unique official degrees sitemap URLs including the directory root.`)
  const checkedAt=date
  const records:UndergraduateProgramIdentity[]=[]
  const exclusions:CatalogExclusion[]=[]
  for(const [index,row] of rows.entries()){
    if(!/^Bachelor\b/i.test(row.title)){exclusions.push({officialName:row.title,url:row.url,reason:exclusionReason(row.title)});continue}
    records.push({id:`program-newcastle-${String(index+1).padStart(3,'0')}-${catalogSlug(row.title)}`,schoolId,officialName:row.title,degreeType:/\bBachelor\b.*\bBachelor\b/i.test(row.title)?'Combined bachelor degree':/Honours/i.test(row.title)?'Bachelor honours degree':'Bachelor degree',subjectAreas:catalogSubjectAreas(row.title),programUrl:row.url,sourceUrl:catalogUrl,sourceName:'University of Newcastle official complete Our degrees A–Z',checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.99,note:`Exact current Bachelor identity retained from the complete official A–Z degree directory. Published directory summary: ${row.summary||'No duration or selection-rank summary published in the row'}. Newcastle links some honours identities directly to its official 2026 Handbook; those remain exact identities in the same complete A–Z denominator. Fees and applicant-specific requirements remain separate field-level evidence.`,canonicalProgramKey:row.url,catalogAcademicYear:`Live official degree A–Z and 2026 Handbook links checked ${checkedAt}`,catalogSourceUrl:catalogUrl,campus:'Confirm on exact degree page',teachingLanguage:['English'],attendanceMode:'unknown',deliveryMode:'unknown',currentStatus:'current'})
  }
  if(records.length+exclusions.length!==expectedTotal)throw new Error(`${schoolName}: reconciliation invariant failed.`)
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['newcastle.edu.au','handbook.newcastle.edu.au'],catalogAcademicYear:`Live official degree A–Z and 2026 Handbook links checked ${checkedAt}`,platform:'Newcastle complete official Our degrees A–Z plus robots-declared degrees sitemap',sourceUrls:[catalogUrl,sitemapUrl,'https://www.newcastle.edu.au/robots.txt'],checkedAt,discoveredCount:expectedTotal,records,exclusions,unresolved:[],methodology:`Parsed every programme row in the official complete Our degrees A–Z page, asserted ${expectedTotal} unique titles and URLs, cross-checked the publisher's separate robots-declared degrees sitemap, retained every exact title beginning Bachelor (including official 2026 Handbook-linked honours identities), and explicitly excluded each diploma, undergraduate certificate, associate degree and postgraduate identity.`,note:`${expectedTotal} complete official A–Z degree identities = ${records.length} verified Bachelor identities + ${exclusions.length} explicit non-Bachelor exclusions + 0 unresolved. The A–Z is the denominator because it also publishes current Handbook-only honours identities not represented as marketing-page URLs in the separate sitemap.`}
  return result
}

export const removeMistakenNewcastleFromNottingham=<T extends {records:Array<{schoolId:string;id:string}>;catalogs:Array<{schoolId:string}>;unresolved:unknown[]}>(snapshot:T):T=>{
  const records=snapshot.records.filter(record=>!(record.schoolId==='catalog-united-kingdom-8'&&record.id.startsWith('program-newcastle-')))
  return {...snapshot,records} as T
}

const main=async()=>{
  const [evidence,sitemapEvidence]=await Promise.all([loadEvidence(evidencePath,fallbackEvidencePath),loadEvidence(sitemapEvidencePath,fallbackSitemapPath)])
  const result=parseNewcastleCatalogEvidence(evidence,sitemapEvidence)
  await writeCatalogAudit(resolve(process.cwd(),'docs/newcastle-undergraduate-catalog-audit.json'),result)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: ${expectedTotal} = ${result.records.length} verified + ${result.exclusions.length} excluded + 0 unresolved.\n`)
}
await main()
