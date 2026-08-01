import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { canonicalCatalogUrl, catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, type CatalogExclusion, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

type Taxonomy={term_id:number;name:string;count:number}
type Program={id:number;post_title:string;link:string;is_new:boolean;summary:string;topics:number[];degrees:number[];campuses:number[];interests:number[];duration?:{amount:string;unit:string};search:string}

const schoolId='ubc',schoolName='University of British Columbia'
const catalogUrl='https://you.ubc.ca/programs/'
const sitemapUrl='https://you.ubc.ca/ubc_programs-sitemap.xml'
const evidenceRoot=resolve(process.cwd(),'docs/catalog-evidence/ubc/current-undergraduate-programs')
const directoryPath=resolve(evidenceRoot,'directory.official.html'),sitemapPath=resolve(evidenceRoot,'program-sitemap.official.xml')
const expectedTotal=196
const cached=async(path:string)=>{try{return await readFile(path,'utf8')}catch(error){if((error as NodeJS.ErrnoException).code==='ENOENT')return '';throw error}}
const save=async(path:string,value:string)=>{await mkdir(dirname(path),{recursive:true});const temp=`${path}.${process.pid}.tmp`;await writeFile(temp,value,'utf8');await rename(temp,path)}
const fetchOfficial=async(url:string,minLength:number)=>{const response=await fetch(url,{headers:{accept:'text/html,application/xml','user-agent':'Mozilla/5.0 GlobalPathFinderCatalogMaintainer/1.0'},signal:AbortSignal.timeout(90_000)});const body=await response.text();if(!response.ok||body.length<minLength)throw new Error(`${url}: HTTP ${response.status}, ${body.length} bytes.`);return body}
const embedded=(html:string,variable:string)=>{const match=html.match(new RegExp(`^var ${variable} = (.+);$`,'m'));if(!match)throw new Error(`${schoolName}: missing or unterminated ${variable} payload.`);return JSON.parse(match[1])}

const main=async()=>{
  const refresh=process.argv.includes('--refresh')
  let html=refresh?'':await cached(directoryPath),sitemap=refresh?'':await cached(sitemapPath)
  if(!html){html=await fetchOfficial(catalogUrl,500_000);await save(directoryPath,html)}
  if(!sitemap){sitemap=await fetchOfficial(sitemapUrl,20_000);await save(sitemapPath,sitemap)}
  const programs=embedded(html,'programs') as Program[]
  const degreesObject=embedded(html,'degrees') as Record<string,Taxonomy>
  const campuses=embedded(html,'campuses') as Taxonomy[]
  const sitemapUrls=[...new Set([...sitemap.matchAll(/<loc>(https:\/\/you\.ubc\.ca\/ubc_programs\/[^<]+)<\/loc>/g)].map(match=>canonicalCatalogUrl(match[1])))]
  if(programs.length!==expectedTotal||new Set(programs.map(item=>item.id)).size!==expectedTotal||new Set(programs.map(item=>canonicalCatalogUrl(item.link))).size!==expectedTotal)throw new Error(`${schoolName}: embedded program denominator changed.`)
  if(sitemapUrls.length!==expectedTotal)throw new Error(`${schoolName}: official sitemap denominator changed (${sitemapUrls.length}/${expectedTotal}).`)
  const embeddedUrls=new Set(programs.map(item=>canonicalCatalogUrl(item.link)))
  if(sitemapUrls.some(url=>!embeddedUrls.has(url)))throw new Error(`${schoolName}: sitemap and embedded directory URL sets differ.`)
  if(campuses.length!==2||!campuses.some(item=>item.name==='Vancouver')||!campuses.some(item=>item.name==='Okanagan'))throw new Error(`${schoolName}: campus taxonomy reconciliation changed.`)
  const degreeMap=new Map(Object.values(degreesObject).map(item=>[item.term_id,item.name])),campusMap=new Map(campuses.map(item=>[item.term_id,item.name]))
  if(programs.some(program=>program.campuses.some(id=>!campusMap.has(id)))||programs.some(program=>program.degrees.some(id=>!degreeMap.has(id))))throw new Error(`${schoolName}: one or more official taxonomy IDs is unresolved.`)
  const checkedAt=currentHongKongDate(),records:UndergraduateProgramIdentity[]=[],exclusions:CatalogExclusion[]=[]
  for(const [index,program] of programs.entries()){
    const programUrl=canonicalCatalogUrl(program.link),degrees=program.degrees.map(id=>degreeMap.get(id)).filter((name):name is string=>Boolean(name)),bachelors=degrees.filter(name=>name.startsWith('Bachelor'))
    if(!bachelors.length){exclusions.push({officialName:program.post_title,url:programUrl,reason:degrees.length?`Non-bachelor award: ${degrees.join(', ')}`:'Undergraduate pathway without its own bachelor award'});continue}
    const campus=program.campuses.map(id=>campusMap.get(id)).filter(Boolean).join(', ')
    if(!campus)throw new Error(`${schoolName}: missing campus taxonomy for ${program.post_title}.`)
    records.push({id:`program-ubc-${catalogSlug(`${program.post_title}-${campus}-${bachelors.join('-')}`)}-${String(index+1).padStart(3,'0')}`,schoolId,officialName:program.post_title,degreeType:bachelors.join(' / '),subjectAreas:[...new Set([...catalogSubjectAreas(program.post_title),...catalogSubjectAreas(program.search)])],programUrl,sourceUrl:catalogUrl,sourceName:'UBC official Undergraduate Programs embedded structured directory and program sitemap',checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.999,note:`Exact official program card. Campus: ${campus}; award: ${bachelors.join(' / ')}; duration: ${program.duration?`${program.duration.amount} ${program.duration.unit}`:'not published in card'}; new-program flag: ${program.is_new?'yes':'no'}.`,canonicalProgramKey:programUrl,catalogAcademicYear:`Live official directory checked ${checkedAt}`,catalogSourceUrl:catalogUrl,campus,teachingLanguage:['English'],attendanceMode:'full-time',deliveryMode:'on-campus',currentStatus:'current'})
  }
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['you.ubc.ca'],catalogAcademicYear:`Live official directory checked ${checkedAt}`,platform:'UBC WordPress complete embedded structured program directory + official CPT sitemap',sourceUrls:[catalogUrl,sitemapUrl],checkedAt,discoveredCount:expectedTotal,records,exclusions,unresolved:[],methodology:'Parsed the complete structured programs array embedded by UBC Undergraduate Programs and Admissions, asserted 196 unique IDs and URLs, then required exact URL-set equality with all 196 entries in the official ubc_programs custom-post-type sitemap. Official degree and campus taxonomies classify every record; Bachelor-awarding cards are retained and professional/master/pathway-only cards are explicit exclusions.',note:`196 official program cards = ${records.length} bachelor identities + ${exclusions.length} non-bachelor/pathway exclusions + 0 unresolved.`}
  await writeCatalogAudit(resolve(process.cwd(),'docs/ubc-undergraduate-catalog-audit.json'),result)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: 196 = ${records.length} verified + ${exclusions.length} excluded + 0 unresolved.\n`)
}
await main()
