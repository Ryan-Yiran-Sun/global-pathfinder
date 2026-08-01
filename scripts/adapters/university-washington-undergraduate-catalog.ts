import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import {
  canonicalCatalogUrl,
  catalogSlug,
  catalogSubjectAreas,
  currentHongKongDate,
  importCatalogReconciliation,
  readOfficialOrEvidence,
  type CatalogReconciliation,
  writeCatalogAudit,
} from '../lib/catalog-reconciliation'

const schoolId='catalog-united-states-13'
const schoolName='University of Washington'
const catalogUrl='https://admit.washington.edu/academics/majors/'
const evidencePath=resolve(process.cwd(),'docs/catalog-evidence/university-washington/current-majors.html')
const auditPath=resolve(process.cwd(),'docs/university-washington-undergraduate-catalog-audit.json')
const expectedCount=118
const recognizedTypes=new Set(['Open','Minimum requirements','Capacity-constrained'])

const decode=(value:string)=>value
  .replace(/&nbsp;|&#160;/gi,' ').replace(/&amp;|&#038;/gi,'&').replace(/&quot;/gi,'"')
  .replace(/&#39;|&apos;/gi,"'").replace(/&#(\d+);/g,(_match,code:string)=>String.fromCodePoint(Number(code)))
  .replace(/&#x([0-9a-f]+);/gi,(_match,code:string)=>String.fromCodePoint(Number.parseInt(code,16)))
const text=(value:string)=>decode(value.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim())
const explicitDegree=(name:string)=>{
  const suffix=name.match(/,\s*(B\.[A-Z][A-Za-z.]*)$/)?.[1]
  return suffix||'Undergraduate Major'
}

const main=async()=>{
  const checkedAt=currentHongKongDate()
  const html=await readOfficialOrEvidence(catalogUrl,evidencePath,process.argv.includes('--refresh'),{minLength:200_000,timeoutMs:90_000})
  if(!/<h1[^>]*>\s*Choosing a major\s*<\/h1>/i.test(html))throw new Error(`${schoolName}: official Choosing a major heading not found.`)
  if(!/There are three types of majors at the UW/i.test(html))throw new Error(`${schoolName}: official three-major-type denominator statement not found.`)

  const blocks=[...html.matchAll(/<div class=["']major["']([^>]*)>([\s\S]*?)(?=<div class=["']major["']|<\/main>|<footer)/gi)]
  if(blocks.length!==expectedCount)throw new Error(`${schoolName}: expected ${expectedCount} official major rows, found ${blocks.length}; catalog may have changed and requires reconciliation.`)

  const records:UndergraduateProgramIdentity[]=[]
  const urls=new Set<string>()
  for(const [index,block] of blocks.entries()){
    const heading=block[2].match(/<h2[^>]*>\s*<a[^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>\s*<\/h2>/i)
    if(!heading)throw new Error(`${schoolName}: major row ${index+1} has no exact official name and link.`)
    const officialName=text(heading[2])
    const programUrl=canonicalCatalogUrl(new URL(decode(heading[1]),catalogUrl).toString())
    if(!/^https:\/\/admit\.washington\.edu\/majors\//i.test(programUrl))throw new Error(`${schoolName}: row ${index+1} points outside the official major directory: ${programUrl}`)
    const type=text(block[2].match(/Major type:\s*([^<]+)/i)?.[1]||'')
    if(!recognizedTypes.has(type))throw new Error(`${schoolName}: unrecognized major type "${type}" for ${officialName}.`)
    const key=programUrl.toLowerCase()
    if(urls.has(key))throw new Error(`${schoolName}: duplicate official major URL ${programUrl}.`)
    urls.add(key)
    const school=text(block[1].match(/data-school=["']([^"']+)["']/i)?.[1]||'').replace(/-/g,' ')
    const category=text(block[1].match(/data-category=["']([^"']+)["']/i)?.[1]||'').replace(/-/g,' ')
    records.push({
      id:`program-${schoolId}-${catalogSlug(officialName)}-${String(index+1).padStart(3,'0')}`,
      schoolId,
      officialName,
      degreeType:explicitDegree(officialName),
      subjectAreas:catalogSubjectAreas(`${officialName} ${category}`),
      programUrl,
      sourceUrl:catalogUrl,
      sourceName:'University of Washington official admissions Majors directory',
      checkedAt,
      status:'verified-identity',
      discoveryMethod:'official-course-catalog',
      confidence:.999,
      note:`Exact current undergraduate major identity retained from the complete official admissions directory. Official major access type: ${type}.${school?` Academic unit classification: ${school}.`:''}`,
      canonicalProgramKey:programUrl,
      catalogAcademicYear:`Live official admissions major directory checked ${checkedAt}`,
      catalogSourceUrl:catalogUrl,
      campus:'Seattle',
      teachingLanguage:['English'],
      attendanceMode:'full-time',
      deliveryMode:'on-campus',
      currentStatus:'current',
    })
  }

  const result:CatalogReconciliation={
    schoolId,
    schoolName,
    catalogUrl,
    expectedDomains:['admit.washington.edu'],
    catalogAcademicYear:`Live official admissions major directory checked ${checkedAt}`,
    platform:'University of Washington server-rendered complete admissions Majors directory',
    sourceUrls:[catalogUrl,...records.map(record=>record.programUrl)],
    checkedAt,
    discoveredCount:expectedCount,
    records,
    exclusions:[],
    unresolved:[],
    methodology:'Enumerated every server-rendered major card in the official UW admissions Majors directory, asserted the official three-type taxonomy, exact expected row count, unique official major URLs, and a recognized type for every row. The directory is undergraduate admissions-facing, so all published major identities are retained; credentials are not inferred where the directory does not state one in the official title.',
    note:`${expectedCount} official undergraduate major rows = ${records.length} verified identities + 0 exclusions + 0 unresolved.`,
  }
  await writeCatalogAudit(auditPath,result)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: ${expectedCount} = ${records.length} verified + 0 excluded + 0 unresolved.\n`)
}

await main()
