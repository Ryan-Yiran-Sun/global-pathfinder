import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { allSchools } from '../../src/data/schools'
import { catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, readOfficialJsonPostOrEvidence, readOfficialOrEvidence, type CatalogExclusion, type CatalogReconciliation, type CatalogUnresolved, writeCatalogAudit } from '../lib/catalog-reconciliation'
import { classifyCoursedogProgram, coursedogProgramName, coursedogSearchUrl, parseCoursedogBootstrap, type CoursedogProgramRow } from '../lib/coursedog-catalog-reconciliation'

type Configuration={schoolId:string;schoolName:string;catalogDisplayName?:string;catalogUrl:string;expectedDomains:string[];evidenceDirectory:string;auditPath:string;campus:string}
const configurations={
  berkeley:{schoolId:'catalog-united-states-7',schoolName:'University of California Berkeley',catalogDisplayName:'UC Berkeley',catalogUrl:'https://undergraduate.catalog.berkeley.edu/programs',expectedDomains:['undergraduate.catalog.berkeley.edu'],evidenceDirectory:'docs/catalog-evidence/uc-berkeley',auditPath:'docs/uc-berkeley-undergraduate-catalog-audit.json',campus:'Berkeley, California'},
  stevens:{schoolId:'catalog-united-states-40',schoolName:'Stevens Institute of Technology',catalogUrl:'https://stevens.catalog.prod.coursedog.com/programs',expectedDomains:['stevens.catalog.prod.coursedog.com'],evidenceDirectory:'docs/catalog-evidence/stevens',auditPath:'docs/stevens-undergraduate-catalog-audit.json',campus:'Hoboken, New Jersey'},
  utah:{schoolId:'catalog-united-states-47',schoolName:'University of Utah',catalogUrl:'https://catalog.utah.edu/programs?type=Major&page=1&pq=',expectedDomains:['catalog.utah.edu'],evidenceDirectory:'docs/catalog-evidence/utah',auditPath:'docs/utah-undergraduate-catalog-audit.json',campus:'Salt Lake City, Utah'},
} satisfies Record<string,Configuration>

const key=process.argv.find(argument=>argument.startsWith('--institution='))?.slice('--institution='.length) as keyof typeof configurations|undefined
if(!key||!configurations[key])throw new Error(`Usage: tsx scripts/adapters/coursedog-undergraduate-catalog.ts --institution=${Object.keys(configurations).join('|')} [--refresh] [--audit-only]`)
const configuration:Configuration=configurations[key]
const checkedAt=currentHongKongDate()

type SearchResponse={listLength:number;data:CoursedogProgramRow[];limit:number;skip:number}

const main=async()=>{
  const refresh=process.argv.includes('--refresh')
  const evidenceRoot=resolve(process.cwd(),configuration.evidenceDirectory)
  const html=await readOfficialOrEvidence(configuration.catalogUrl,resolve(evidenceRoot,'programs-index.html'),refresh,{minLength:300_000,timeoutMs:90_000})
  const bootstrap=parseCoursedogBootstrap(html)
  if(bootstrap.schoolDisplayName!==(configuration.catalogDisplayName||configuration.schoolName))throw new Error(`${key}: Coursedog bootstrap identifies ${bootstrap.schoolDisplayName}, expected ${configuration.catalogDisplayName||configuration.schoolName}.`)
  const pageSize=500
  const readPage=async(skip:number,page:number)=>{
    const searchUrl=coursedogSearchUrl(bootstrap,pageSize,skip)
    const evidencePath=resolve(evidenceRoot,page===1?'programs-search.json':`programs-search-page-${page}.json`)
    const searchText=await readOfficialJsonPostOrEvidence(searchUrl,evidencePath,bootstrap.programsFilters,refresh,{headers:{'X-Requested-With':'catalog','Origin':new URL(configuration.catalogUrl).origin,'Referer':configuration.catalogUrl},minLength:500,timeoutMs:90_000})
    const search=JSON.parse(searchText) as SearchResponse
    if(!Array.isArray(search.data)||!Number.isInteger(search.listLength)||search.skip!==skip||search.data.length>pageSize)throw new Error(`${key}: invalid official Coursedog page ${page} response.`)
    return search
  }
  const first=await readPage(0,1), pageCount=Math.ceil(first.listLength/pageSize)
  const remaining=await Promise.all(Array.from({length:Math.max(0,pageCount-1)},(_,index)=>readPage((index+1)*pageSize,index+2)))
  const searches=[first,...remaining]
  if(searches.some(search=>search.listLength!==first.listLength))throw new Error(`${key}: official Coursedog denominator changed during paginated read.`)
  const allRows=searches.flatMap(search=>search.data)
  if(allRows.length!==first.listLength)throw new Error(`${key}: paginated official Coursedog search returned ${allRows.length} rows but declared ${first.listLength}.`)
  const rows=[...new Map(allRows.map(row=>[row.programGroupId,row])).values()]
  if(rows.length!==first.listLength)throw new Error(`${key}: ${first.listLength} official rows reduced to ${rows.length} unique programGroupId values.`)
  const school=allSchools.find(record=>record.id===configuration.schoolId)
  if(!school||school.name!==configuration.schoolName)throw new Error(`${key}: application school identity mismatch.`)
  const records:UndergraduateProgramIdentity[]=[]
  const exclusions:CatalogExclusion[]=[]
  const unresolved:CatalogUnresolved[]=[]
  for(const [index,row] of rows.entries()){
    const officialName=coursedogProgramName(row)||`Coursedog row ${index+1}`
    const programUrl=new URL(`/programs/${encodeURIComponent(row.programGroupId)}`,configuration.catalogUrl).toString()
    const classification=classifyCoursedogProgram(row)
    if(classification.kind==='exclude'){exclusions.push({officialName,url:programUrl,reason:classification.reason});continue}
    if(classification.kind==='unresolved'){unresolved.push({officialName,url:programUrl,reason:classification.reason});continue}
    records.push({id:`program-${configuration.schoolId}-${catalogSlug(classification.officialName)}-${String(index+1).padStart(3,'0')}`,schoolId:configuration.schoolId,officialName:classification.officialName,degreeType:classification.degreeType,subjectAreas:catalogSubjectAreas(`${classification.officialName} ${row.code||''}`),programUrl,sourceUrl:configuration.catalogUrl,sourceName:`${configuration.schoolName} official current Coursedog Programs directory`,checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.99,note:'Exact current bachelor identity retained from the official Coursedog search result after applying the institution catalog page own filter and effective-date boundary. Fees and application requirements remain separate field-level evidence work.',canonicalProgramKey:programUrl,catalogAcademicYear:bootstrap.catalogDisplayName,catalogSourceUrl:configuration.catalogUrl,campus:configuration.campus,teachingLanguage:['English'],attendanceMode:'unknown',deliveryMode:'on-campus',currentStatus:'current'})
  }
  const result:CatalogReconciliation={schoolId:configuration.schoolId,schoolName:configuration.schoolName,catalogUrl:configuration.catalogUrl,expectedDomains:configuration.expectedDomains,catalogAcademicYear:bootstrap.catalogDisplayName,platform:'Coursedog current Programs directory using official catalog filter and public read-only search API',sourceUrls:[configuration.catalogUrl,...records.map(record=>record.programUrl),...exclusions.map(item=>item.url),...unresolved.map(item=>item.url)],checkedAt,discoveredCount:rows.length,records,exclusions,unresolved,methodology:'Parsed the official Coursedog catalog bootstrap to obtain the active catalog ID, effective-date range and institution-maintained program filter, then queried the same public read-only search endpoint used by the visible Programs page with a 50,000-row limit. Every unique programGroupId in the filtered current result is accounted for. Only rows with an explicit bachelor title or bachelor degree designation are retained; non-bachelor rows are explicitly excluded, and ambiguous undergraduate rows remain unresolved rather than guessed.',note:`${rows.length} official current filtered program rows = ${records.length} verified bachelor identities + ${exclusions.length} explicit exclusions + ${unresolved.length} unresolved.`}
  await writeCatalogAudit(resolve(process.cwd(),configuration.auditPath),result)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${configuration.schoolName}: ${rows.length} = ${records.length} verified + ${exclusions.length} excluded + ${unresolved.length} unresolved.\n`)
}

await main()
