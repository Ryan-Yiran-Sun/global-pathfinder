import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import {
  catalogSlug,
  catalogSubjectAreas,
  currentHongKongDate,
  importCatalogReconciliation,
  readOfficialOrEvidence,
  type CatalogExclusion,
  type CatalogReconciliation,
  writeCatalogAudit,
} from '../lib/catalog-reconciliation'

const schoolId='catalog-united-states-9'
const schoolName='University of California San Diego'
const catalogUrl='https://catalog.ucsd.edu/undergraduate/degrees-offered/index.html'
const evidencePath=resolve(process.cwd(),'docs/catalog-evidence/uc-san-diego/undergraduate-degrees-offered-2026-27.html')
const auditPath=resolve(process.cwd(),'docs/uc-san-diego-undergraduate-catalog-audit.json')
const expectedRows=167

const decode=(value:string)=>value
  .replace(/&nbsp;|&#160;/gi,' ').replace(/&amp;|&#038;/gi,'&').replace(/&quot;/gi,'"')
  .replace(/&#8211;|&#8212;/gi,'—').replace(/&#286;/gi,'Ğ')
  .replace(/&#39;|&apos;/gi,"'").replace(/&#(\d+);/g,(_match,code:string)=>String.fromCodePoint(Number(code)))
  .replace(/&#x([0-9a-f]+);/gi,(_match,code:string)=>String.fromCodePoint(Number.parseInt(code,16)))
const text=(value:string)=>decode(value.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim())
const degree=(name:string)=>{
  if(/\bBA\/MIA\b/i.test(name))return 'BA/MIA'
  if(/\bBA\/MPP\b/i.test(name))return 'BA/MPP'
  if(/\bBA\/BS\b/i.test(name))return 'BA/BS'
  if(/\bBS\b/i.test(name))return 'BS'
  if(/\bBA\b/i.test(name))return 'BA'
  throw new Error(`${schoolName}: no official undergraduate credential in row "${name}".`)
}

const main=async()=>{
  const checkedAt=currentHongKongDate()
  const html=await readOfficialOrEvidence(catalogUrl,evidencePath,process.argv.includes('--refresh'),{minLength:40_000,timeoutMs:90_000})
  if(!/<h1>Undergraduate Degrees Offered,\s*2026&#8211;27<\/h1>/i.test(html))throw new Error(`${schoolName}: official 2026-27 undergraduate denominator heading not found.`)
  const start=html.indexOf('<h1>Undergraduate Degrees Offered')
  const end=html.indexOf('<div class="clear footnotes">',start)
  if(start<0||end<0)throw new Error(`${schoolName}: undergraduate degree list boundaries not found.`)
  const body=html.slice(start,end)
  const sections=[...body.matchAll(/<h4([^>]*)>([\s\S]*?)<\/h4>([\s\S]*?)(?=<h4|<\/div>)/gi)]
  const rows=sections.flatMap(section=>{
    const department=text(section[2])
    return [...section[3].matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi)].map(item=>({department,officialName:text(item[1])}))
  })
  if(rows.length!==expectedRows)throw new Error(`${schoolName}: expected ${expectedRows} official degree rows, found ${rows.length}; catalog may have changed.`)

  const records:UndergraduateProgramIdentity[]=[]
  const exclusions:CatalogExclusion[]=[]
  const accepted=new Map<string,{department:string;officialName:string}>()
  for(const [index,row] of rows.entries()){
    degree(row.officialName)
    const key=row.officialName.toLocaleLowerCase('en-US')
    const first=accepted.get(key)
    if(first){
      exclusions.push({officialName:`${row.officialName} — ${row.department}`,url:catalogUrl,reason:`Duplicate cross-department listing of the same official degree already retained under ${first.department}.`})
      continue
    }
    accepted.set(key,row)
    const officialName=row.officialName.replace(/\s+\(effective fall 2022\)$/i,'')
    records.push({
      id:`program-${schoolId}-${catalogSlug(officialName)}-${String(index+1).padStart(3,'0')}`,
      schoolId,
      officialName,
      degreeType:degree(officialName),
      subjectAreas:catalogSubjectAreas(`${officialName} ${row.department}`),
      programUrl:catalogUrl,
      sourceUrl:catalogUrl,
      sourceName:'UC San Diego official 2026–27 Undergraduate Degrees Offered directory',
      checkedAt,
      status:'verified-identity',
      discoveryMethod:'official-course-catalog',
      confidence:.999,
      note:`Exact degree identity retained from the complete 2026–27 undergraduate directory under ${row.department}. The directory is the official identity source; program-specific fees and requirements remain separate evidence fields and are not inferred here.`,
      canonicalProgramKey:`${catalogUrl}::${catalogSlug(officialName)}`,
      catalogAcademicYear:'2026–27',
      catalogSourceUrl:catalogUrl,
      campus:'UC San Diego',
      teachingLanguage:['English'],
      attendanceMode:'full-time',
      deliveryMode:'on-campus',
      currentStatus:'current',
    })
  }
  const result:CatalogReconciliation={
    schoolId,schoolName,catalogUrl,expectedDomains:['catalog.ucsd.edu'],catalogAcademicYear:'2026–27',
    platform:'UC San Diego static complete Undergraduate Degrees Offered directory',sourceUrls:[catalogUrl],checkedAt,
    discoveredCount:expectedRows,records,exclusions,unresolved:[],
    methodology:'Parsed every list item between the official 2026–27 Undergraduate Degrees Offered heading and its footnotes. Every retained row carries an explicit BA, BS or bachelor-entry combined credential. Cross-department duplicate listings are counted in the official denominator and explicitly excluded rather than silently deduplicated.',
    note:`${expectedRows} official degree rows = ${records.length} unique verified undergraduate identities + ${exclusions.length} explicit cross-department duplicate exclusions + 0 unresolved.`,
  }
  await writeCatalogAudit(auditPath,result)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: ${expectedRows} = ${records.length} verified + ${exclusions.length} excluded + 0 unresolved.\n`)
}

await main()
