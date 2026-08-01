import { copyFile, mkdir, readFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { canonicalCatalogUrl, catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, type CatalogExclusion, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

const schoolId='catalog-australia-24'
const schoolName='Charles Darwin University'
const catalogUrl='https://www.cdu.edu.au/sitemap.xml'
const evidencePath=resolve(process.cwd(),'docs/catalog-evidence/charles-darwin/official-sitemap.rendered.txt')
const fallback='/tmp/cdu-sitemap.txt'
const expectedAll=5789
const expectedCourses=349
const expectedBachelor=57
const load=async()=>{try{return await readFile(evidencePath,'utf8')}catch{await mkdir(dirname(evidencePath),{recursive:true});await copyFile(fallback,evidencePath);return readFile(evidencePath,'utf8')}}
const title=(url:string)=>decodeURIComponent(url.split('/').pop()||url).replace(/-[a-z0-9]+$/i,'').split('-').filter(Boolean).map(w=>/^(and|of|in|for|with|the|to)$/i.test(w)?w.toLowerCase():w.charAt(0).toUpperCase()+w.slice(1)).join(' ')
const reason=(name:string)=>/^Associate Degree/i.test(name)?'Official course is an Associate Degree, not a Bachelor award':/^(?:Certificate|Advanced Diploma|Diploma)/i.test(name)?'Official course is a certificate or diploma award, not a Bachelor award':/^(?:Master|Doctor|Graduate)/i.test(name)?'Official course is a postgraduate or research award, not an undergraduate Bachelor award':'Official course is a non-award, pathway, exchange, short-course or other non-Bachelor identity'

const main=async()=>{
  const evidence=await load()
  if(!/URL Source: http:\/\/www\.cdu\.edu\.au\/sitemap\.xml/i.test(evidence))throw new Error('Invalid CDU sitemap evidence')
  const all=[...evidence.matchAll(/\[(https:\/\/www\.cdu\.edu\.au\/[^\]]+)\]\(https:\/\/www\.cdu\.edu\.au\/[^)]+\)/gi)].map(match=>canonicalCatalogUrl(match[1]))
  if(new Set(all).size!==expectedAll)throw new Error(`Expected ${expectedAll} sitemap URLs`)
  const urls=[...new Set(all.filter(url=>/^https:\/\/www\.cdu\.edu\.au\/study\/course\/[^/?]+(?:\?year=\d{4})?$/i.test(url)).map(url=>canonicalCatalogUrl(url.replace(/\?year=\d{4}$/,''))))].sort()
  if(urls.length!==expectedCourses)throw new Error(`Expected ${expectedCourses} exact course URLs, received ${urls.length}`)
  const checkedAt=currentHongKongDate()
  const records:UndergraduateProgramIdentity[]=[]
  const exclusions:CatalogExclusion[]=[]
  for(const [index,url] of urls.entries()){
    const officialName=title(url)
    if(!/^Bachelor\b/i.test(officialName)){exclusions.push({officialName,url,reason:reason(officialName)});continue}
    records.push({id:`program-cdu-${String(index+1).padStart(3,'0')}-${catalogSlug(officialName)}`,schoolId,officialName,degreeType:/Bachelor.*Bachelor/i.test(officialName)?'Combined bachelor degree':/Honours/i.test(officialName)?'Bachelor honours degree':'Bachelor degree',subjectAreas:catalogSubjectAreas(officialName),programUrl:url,sourceUrl:catalogUrl,sourceName:'Charles Darwin University official sitemap',checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.98,note:'Exact Bachelor identity retained from CDU complete official sitemap course namespace. Fees and applicant requirements remain field-level evidence.',canonicalProgramKey:url,catalogAcademicYear:`Live sitemap checked ${checkedAt}`,catalogSourceUrl:catalogUrl,campus:'Confirm on exact course page',teachingLanguage:['English'],attendanceMode:'unknown',deliveryMode:'unknown',currentStatus:'current'})
  }
  if(records.length!==expectedBachelor||records.length+exclusions.length!==expectedCourses)throw new Error('Reconciliation invariant failed')
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['cdu.edu.au'],catalogAcademicYear:`Live official sitemap checked ${checkedAt}`,platform:'CDU complete sitemap exact course namespace',sourceUrls:['https://www.cdu.edu.au/robots.txt',catalogUrl],checkedAt,discoveredCount:expectedCourses,records,exclusions,unresolved:[],methodology:`Reconciled all ${expectedAll} official sitemap URLs, canonicalised year-filter duplicates, isolated ${expectedCourses} exact /study/course/ identities, retained Bachelor awards and explicitly excluded every other course type.`,note:`${expectedCourses} exact course identities = ${records.length} Bachelor + ${exclusions.length} excluded + 0 unresolved.`}
  await writeCatalogAudit(resolve(process.cwd(),'docs/charles-darwin-undergraduate-catalog-audit.json'),result)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: ${expectedCourses} = ${records.length} verified + ${exclusions.length} excluded + 0 unresolved.\n`)
}
await main()
