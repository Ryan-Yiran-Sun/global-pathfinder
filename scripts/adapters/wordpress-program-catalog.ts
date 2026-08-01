import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { allSchools } from '../../src/data/schools'
import { canonicalCatalogUrl, catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, readOfficialOrEvidence, type CatalogExclusion, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'
import { assertCompleteWordPressEnvelope, assertCompleteWordPressEnvelopes, decodeWordPressTitle, wordPressTotal, wordPressTotalPages, type WordPressEnvelope, type WordPressProgramRow, type WordPressTaxonomyEnvelope } from '../lib/wordpress-program-catalog'

type Classification={kind:'bachelor';degreeType:string}|{kind:'exclude';reason:string}
type Configuration={
  schoolId:string
  schoolName:string
  catalogUrl:string
  expectedDomains:string[]
  evidencePath:string
  auditPath:string
  catalogAcademicYear:string
  campus:string
  taxonomyUrl?:string
  taxonomyEvidencePath?:string
  exactEvidence?:Array<{url:string;evidencePath:string;includes:RegExp[]}>
  classify:(row:WordPressProgramRow,title:string,degreeNames:Map<number,string>)=>Classification
}
const carletonDegreeType=(name:string)=>({
  'Architectural Studies':'Bachelor of Architectural Studies','Arts':'Bachelor of Arts','Commerce (Business)':'Bachelor of Commerce','Communication and Media Studies':'Bachelor of Communication and Media Studies','Computer Science':'Bachelor of Computer Science','Data Science':'Bachelor of Data Science','Economics':'Bachelor of Economics','Engineering':'Bachelor of Engineering','Global and International Studies':'Bachelor of Global and International Studies','Health Sciences':'Bachelor of Health Sciences','Humanities':'Bachelor of Humanities','Industrial Design':'Bachelor of Industrial Design','Information Technology':'Bachelor of Information Technology','International Business':'Bachelor of International Business','Journalism':'Bachelor of Journalism','Journalism and Humanities':'Bachelor of Journalism and Humanities','Mathematics':'Bachelor of Mathematics','Media Production and Design':'Bachelor of Media Production and Design','Music':'Bachelor of Music','Public Affairs and Policy Management':'Bachelor of Public Affairs and Policy Management','Science':'Bachelor of Science','Social Work':'Bachelor of Social Work',
}[name]||(/^Bachelor\b/.test(name)?name:`Bachelor of ${name}`))
const configurations:Record<string,Configuration>={
  lasalle:{schoolId:'catalog-singapore-3',schoolName:'LASALLE College of the Arts',catalogUrl:'https://www.lasalle.edu.sg/wp-json/wp/v2/programmes?per_page=100&_fields=id,link,slug,title,type&_envelope=1',expectedDomains:['lasalle.edu.sg'],evidencePath:'docs/catalog-evidence/lasalle/programmes-envelope.json',auditPath:'docs/lasalle-undergraduate-catalog-audit.json',catalogAcademicYear:'Current official programme directory checked 2026-07-30',campus:'Singapore',classify:(row,title)=>row.link.includes('/ba-hons/')&&/^BA\s*\(Hons\)/i.test(title)?{kind:'bachelor',degreeType:'Bachelor of Arts (Honours)'}:row.link.includes('/diploma/')?{kind:'exclude',reason:'Diploma programme; not a bachelor degree identity.'}:{kind:'exclude',reason:'Postgraduate programme; not a bachelor degree identity.'}},
  mines:{schoolId:'catalog-united-states-41',schoolName:'Colorado School of Mines',catalogUrl:'https://www.mines.edu/academics/wp-json/wp/v2/program?per_page=100&_fields=id,link,slug,title,type&_envelope=1',expectedDomains:['mines.edu'],evidencePath:'docs/catalog-evidence/colorado-mines/programs-envelope.json',auditPath:'docs/colorado-mines-undergraduate-catalog-audit.json',catalogAcademicYear:'Current official Academics program directory checked 2026-07-30',campus:'Golden, Colorado',exactEvidence:[{url:'https://www.mines.edu/academics/program/quantum-systems-engineering/',evidencePath:'docs/catalog-evidence/colorado-mines/quantum-systems-engineering.html',includes:[/Bachelor(?:&#8217;|&rsquo;|'|’)s Degree in Quantum Systems Engineering/i,/Bachelor of Science in Quantum Systems Engineering/i]}],classify:(row,title)=>/\bMinor\b/i.test(title)||/\/minor-/i.test(row.link)?{kind:'exclude',reason:'Undergraduate minor; not a standalone bachelor application identity.'}:title==='Quantum Systems Engineering'?{kind:'bachelor',degreeType:'Bachelor of Science in Quantum Systems Engineering'}:/\bMajor$/i.test(title)?{kind:'bachelor',degreeType:'Bachelor degree'}:{kind:'exclude',reason:'Official Academics program row is not presented as a major or bachelor degree.'}},
  carleton:{schoolId:'catalog-canada-12',schoolName:'Carleton University',catalogUrl:'https://admissions.carleton.ca/wp-json/wp/v2/adm-programs?per_page=100&_fields=id,link,slug,title,type,degrees,majors,faculty,class_list&_envelope=1',expectedDomains:['carleton.ca'],evidencePath:'docs/catalog-evidence/carleton/programs-envelope.json',auditPath:'docs/carleton-undergraduate-catalog-audit.json',catalogAcademicYear:'Current official undergraduate admissions program directory checked 2026-07-30',campus:'Ottawa, Ontario',taxonomyUrl:'https://admissions.carleton.ca/wp-json/wp/v2/degrees?per_page=100&_fields=id,name,slug,count&_envelope=1',taxonomyEvidencePath:'docs/catalog-evidence/carleton/degrees-envelope.json',classify:(row,title,degreeNames)=>{
    if(/^Gateway\b/i.test(title))return {kind:'exclude',reason:'Exploratory first-year gateway; students transition into a degree program rather than earning a Gateway bachelor credential.'}
    if(/^Undeclared$/i.test(title))return {kind:'exclude',reason:'Undeclared entry route; not a named bachelor program identity.'}
    const degreeName=(row.degrees||[]).map(id=>degreeNames.get(id)).find(Boolean)
    if(!degreeName)return {kind:'exclude',reason:'Official admissions record has no published undergraduate degree taxonomy assignment.'}
    return {kind:'bachelor',degreeType:carletonDegreeType(degreeName)}
  }},
}

const key=process.argv.find(argument=>argument.startsWith('--institution='))?.slice('--institution='.length)
if(!key||!configurations[key])throw new Error(`Usage: tsx scripts/adapters/wordpress-program-catalog.ts --institution=${Object.keys(configurations).join('|')} [--refresh] [--audit-only]`)
const configuration=configurations[key]
const checkedAt=currentHongKongDate()

const pageUrl=(value:string,page:number)=>{const url=new URL(value);url.searchParams.set('page',String(page));return url.toString()}
const pageEvidencePath=(value:string,page:number)=>page===1?value:value.replace(/(\.[^.]+)$/u,`-page-${page}$1`)

const readCompleteCollection=async(url:string,evidencePath:string,refresh:boolean)=>{
  const firstText=await readOfficialOrEvidence(pageUrl(url,1),resolve(process.cwd(),evidencePath),refresh,{accept:'application/json',minLength:1_000,timeoutMs:90_000})
  const first=JSON.parse(firstText) as WordPressEnvelope
  const pages=wordPressTotalPages(first)
  if(pages===1){assertCompleteWordPressEnvelope(first);return {rows:first.body,envelopes:[first]}}
  const remaining=await Promise.all(Array.from({length:pages-1},async(_,index)=>{
    const page=index+2
    const text=await readOfficialOrEvidence(pageUrl(url,page),resolve(process.cwd(),pageEvidencePath(evidencePath,page)),refresh,{accept:'application/json',minLength:100,timeoutMs:90_000})
    return JSON.parse(text) as WordPressEnvelope
  }))
  const envelopes=[first,...remaining]
  return {rows:assertCompleteWordPressEnvelopes(envelopes),envelopes}
}

const main=async()=>{
  const refresh=process.argv.includes('--refresh')
  const {rows,envelopes}=await readCompleteCollection(configuration.catalogUrl,configuration.evidencePath,refresh)
  const degreeNames=new Map<number,string>()
  if(configuration.taxonomyUrl&&configuration.taxonomyEvidencePath){
    const taxonomyText=await readOfficialOrEvidence(configuration.taxonomyUrl,resolve(process.cwd(),configuration.taxonomyEvidencePath),refresh,{accept:'application/json',minLength:500,timeoutMs:90_000})
    const taxonomy=JSON.parse(taxonomyText) as WordPressTaxonomyEnvelope
    assertCompleteWordPressEnvelope(taxonomy as unknown as WordPressEnvelope)
    taxonomy.body.forEach(row=>degreeNames.set(row.id,decodeWordPressTitle(row.name)))
  }
  for(const evidence of configuration.exactEvidence||[]){
    const html=await readOfficialOrEvidence(evidence.url,resolve(process.cwd(),evidence.evidencePath),refresh,{minLength:10_000,timeoutMs:90_000})
    for(const pattern of evidence.includes)if(!pattern.test(html))throw new Error(`${key}: exact official evidence ${evidence.url} is missing required credential text ${pattern}.`)
  }
  const school=allSchools.find(record=>record.id===configuration.schoolId)
  if(!school||school.name!==configuration.schoolName)throw new Error(`${key}: application school identity mismatch.`)
  const records:UndergraduateProgramIdentity[]=[]
  const exclusions:CatalogExclusion[]=[]
  for(const [index,row] of rows.entries()){
    const officialName=decodeWordPressTitle(row.title.rendered)
    const programUrl=canonicalCatalogUrl(row.link)
    const classification=configuration.classify(row,officialName,degreeNames)
    if(classification.kind==='exclude'){exclusions.push({officialName,url:programUrl,reason:classification.reason});continue}
    records.push({id:`program-${configuration.schoolId}-${catalogSlug(officialName)}-${String(index+1).padStart(3,'0')}`,schoolId:configuration.schoolId,officialName,degreeType:classification.degreeType,subjectAreas:catalogSubjectAreas(officialName),programUrl,sourceUrl:configuration.catalogUrl,sourceName:`${configuration.schoolName} official WordPress REST complete program collection`,checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.99,note:'Exact current bachelor identity retained from the official program collection. The REST envelope records the institution-published total and page count; every post in that denominator is retained or explicitly excluded. Fees and application fields remain separate evidence work.',canonicalProgramKey:programUrl,catalogAcademicYear:configuration.catalogAcademicYear,catalogSourceUrl:configuration.catalogUrl,campus:configuration.campus,teachingLanguage:['English'],attendanceMode:'unknown',deliveryMode:'on-campus',currentStatus:'current'})
  }
  const total=wordPressTotal(envelopes[0])
  const sourceUrls=[configuration.catalogUrl,...(configuration.taxonomyUrl?[configuration.taxonomyUrl]:[]),...(configuration.exactEvidence||[]).map(item=>item.url),...rows.map(row=>canonicalCatalogUrl(row.link))]
  const result:CatalogReconciliation={schoolId:configuration.schoolId,schoolName:configuration.schoolName,catalogUrl:configuration.catalogUrl,expectedDomains:configuration.expectedDomains,catalogAcademicYear:configuration.catalogAcademicYear,platform:'Official WordPress REST program collection with X-WP-Total denominator',sourceUrls,checkedAt,discoveredCount:total,records,exclusions,unresolved:[],methodology:`Used the official public WordPress REST collection with _envelope=1, fetched and merged all ${envelopes.length} declared page(s), asserted HTTP 200, stable X-WP-Total/X-WP-TotalPages, response length and unique post IDs, then accounted for every official program post. Institution-specific classification relies on official path/title labels and, where available, the official degree taxonomy or exact credential page evidence.`,note:`${total} official program posts = ${records.length} verified bachelor identities + ${exclusions.length} explicit exclusions + 0 unresolved.`}
  await writeCatalogAudit(resolve(process.cwd(),configuration.auditPath),result)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${configuration.schoolName}: ${total} = ${records.length} verified + ${exclusions.length} excluded + 0 unresolved.\n`)
}

await main()
