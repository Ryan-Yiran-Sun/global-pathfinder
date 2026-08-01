import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { canonicalCatalogUrl, catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

type HkmuRow={programName:string;programNameChi:string;year1EntryCode:string;seniorEntryCode:string;jupasCode:string;sch:string;isOverseas:string;isNCEE:string;isJUPAS:string;isNonJUPAS:string;isYear1Entry:string;isSeniorYearEntry:string;admInterview:string;admInterviewOVER:string;ProgURL:string;seniorProgURL:string;ProgFullName:string;duration:string;remarks:string}
const schoolId='catalog-hong-kong-4', schoolName='Hong Kong Metropolitan University', catalogUrl='https://admissions.hkmu.edu.hk/ug/programmes/'
const main=async()=>{
  const evidencePath=resolve(process.cwd(),'docs/catalog-evidence/hong-kong/hkmu/programmes.official.html')
  const html=await readFile(evidencePath,'utf8'), match=html.match(/var UGProgramList = (\[[\s\S]*?\]);\s*(?:var|function|jQuery|\$|<\/script>)/)
  if(!match)throw new Error(`${schoolName}: embedded official UGProgramList missing.`)
  const rows=JSON.parse(match[1]) as HkmuRow[]
  if(rows.length!==52)throw new Error(`${schoolName}: embedded official list has ${rows.length} rows; expected 52.`)
  const checkedAt=currentHongKongDate(), seen=new Set<string>()
  const records:UndergraduateProgramIdentity[]=rows.map((row,index)=>{
    if(!/^Bachelor\b/i.test(row.ProgFullName)||!row.ProgURL)throw new Error(`${schoolName}: row ${index+1} lacks exact Bachelor name or URL.`)
    const programUrl=canonicalCatalogUrl(row.ProgURL), key=`${programUrl}::${row.ProgFullName}`
    if(seen.has(key))throw new Error(`${schoolName}: duplicate ${key}.`);seen.add(key)
    const degreeType=row.ProgFullName.match(/^Bachelor(?: of| in)?[^,(]*/i)?.[0]?.trim()||'Bachelor degree'
    const routes=[row.isJUPAS==='Y'?'JUPAS':null,row.isNonJUPAS==='Y'?'non-JUPAS':null,row.isOverseas==='Y'?'overseas applicants':null,row.isNCEE==='Y'?'Mainland NCEE route':null,row.isYear1Entry==='Y'?'Year 1 entry':null,row.isSeniorYearEntry==='Y'?'senior-year entry':null].filter(Boolean).join(', ')
    return {id:`program-${schoolId}-${catalogSlug(row.ProgFullName)}-${String(index+1).padStart(2,'0')}`,schoolId,officialName:row.ProgFullName,localizedNames:{'zh-Hant':row.programNameChi},degreeType,subjectAreas:catalogSubjectAreas(row.ProgFullName),programUrl,sourceUrl:catalogUrl,sourceName:'HKMU official 2026 Undergraduate Programme Search embedded dataset',checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.99,note:`Exact official Bachelor identity. Published routes: ${routes||'route flags not displayed'}. School code: ${row.sch}. JUPAS code: ${row.jupasCode||'not applicable'}. Interview text and applicant-route flags remain available in the source dataset for field-level import.`,canonicalProgramKey:`${programUrl}::${row.year1EntryCode||row.seniorEntryCode||index}`,catalogAcademicYear:'2026 undergraduate admissions',catalogSourceUrl:catalogUrl,campus:'Hong Kong',teachingLanguage:[],attendanceMode:'full-time',deliveryMode:'on-campus',currentStatus:'current'}
  })
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['hkmu.edu.hk'],catalogAcademicYear:'2026 undergraduate admissions',platform:'HKMU official embedded undergraduate programme dataset',sourceUrls:[catalogUrl,...records.map(row=>row.programUrl)],checkedAt,discoveredCount:rows.length,records,exclusions:[],unresolved:[],methodology:'Parsed the complete UGProgramList embedded by the official HKMU Undergraduate Programme Search page, asserted every row has an exact Bachelor award title and official project URL, retained applicant-route identifiers without merging Year 1 and senior-entry identities, and reconciled all 52 unique records.',note:'52 official undergraduate programme rows = 52 verified exact Bachelor identities + 0 exclusions + 0 unresolved.'}
  await writeCatalogAudit(resolve(process.cwd(),'docs/hkmu-undergraduate-catalog-audit.json'),result); if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: 52 = 52 verified + 0 excluded + 0 unresolved.\n`)
}
await main()
