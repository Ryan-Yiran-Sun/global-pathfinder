import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { canonicalCatalogUrl, catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, readOfficialOrEvidence, type CatalogExclusion, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'
import { parseDcuUndergraduateRows } from '../lib/dcu-catalog-reconciliation'

const schoolId='catalog-ireland-0'
const schoolName='Dublin City University'
const catalogUrl='https://www.dcu.ie/courses#tab-99371-1'
const fetchUrl='https://www.dcu.ie/courses'
const root=process.cwd()
const nonBachelorReason=(name:string)=>/^Foundation Programme/i.test(name)?'Foundation pathway, not a bachelor degree identity':/^Higher Diploma/i.test(name)?'Higher Diploma, not a bachelor degree identity':/^Certificate/i.test(name)?'Certificate, not a bachelor degree identity':/Single Module/i.test(name)?'Single-module study route, not a bachelor degree identity':/\(Single Module\)/i.test(name)?'Single-module study route, not a bachelor degree identity':/No entry route in 2026/i.test(name)?'Official directory states that this restricted bachelor pathway has no 2026 entry route':null
const degreeType=(name:string)=>/Integrated MSc/i.test(name)?'Integrated bachelor and master undergraduate-entry programme':/^Common Entry/i.test(name)?'Undergraduate common-entry bachelor pathway':name.match(/\b(Bachelor of [^(/-]+|BA\b|BSc\b|BCL\b)/i)?.[0].trim()||'Undergraduate bachelor degree'

const main=async()=>{
  const html=await readOfficialOrEvidence(fetchUrl,resolve(root,'docs/catalog-evidence/dcu/undergraduate-course-listings.html'),process.argv.includes('--refresh'))
  const rows=parseDcuUndergraduateRows(html,fetchUrl)
  const checkedAt=currentHongKongDate()
  const records:UndergraduateProgramIdentity[]=[]
  const exclusions:CatalogExclusion[]=[]
  const seen=new Set<string>()
  for(const [index,row] of rows.entries()){
    const canonical=canonicalCatalogUrl(row.programUrl)
    const duplicateKey=`${row.officialName.toLowerCase()}::${canonical.toLowerCase()}`
    if(seen.has(duplicateKey)){exclusions.push({officialName:row.officialName,url:canonical,reason:'Exact duplicate card repeated across official faculty groups'});continue}
    seen.add(duplicateKey)
    const reason=nonBachelorReason(row.officialName)
    if(reason){exclusions.push({officialName:row.officialName,url:canonical,reason});continue}
    records.push({id:`program-${schoolId}-${catalogSlug(row.officialName)}-${String(index+1).padStart(3,'0')}`,schoolId,officialName:row.officialName,degreeType:degreeType(row.officialName),subjectAreas:[...new Set([...catalogSubjectAreas(row.officialName),...catalogSubjectAreas(row.school)])],programUrl:canonical,sourceUrl:catalogUrl,sourceName:'Dublin City University official Undergraduate Course Listing by Faculty',checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.99,note:`Exact current undergraduate degree or formal bachelor-entry pathway retained from the official faculty-grouped directory. School: ${row.school}. Certificate, foundation, higher-diploma, single-module, unavailable-intake and duplicate cards remain explicit exclusions.`,canonicalProgramKey:canonical,catalogAcademicYear:'2026 live undergraduate directory',catalogSourceUrl:catalogUrl,campus:'DCU campus depends on the exact course page',teachingLanguage:['English'],attendanceMode:'unknown',deliveryMode:/online/i.test(row.officialName)?'online':'unknown',currentStatus:'current'})
  }
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['dcu.ie'],catalogAcademicYear:'2026 live undergraduate directory',platform:'DCU Drupal server-rendered faculty course views',sourceUrls:[catalogUrl],checkedAt,discoveredCount:rows.length,records,exclusions,unresolved:[],methodology:'Parsed every views-row inside the official Undergraduate Course Listings tab across all five faculty groups. Deduplicated only an exact repeated name/URL card. Retained bachelor awards, integrated undergraduate-entry awards and formal common-entry routes; explicitly excluded foundation, certificate, higher-diploma, single-module and no-current-entry rows.',note:`All ${rows.length} official undergraduate cards are reconciled as ${records.length} exact degree/entry identities plus ${exclusions.length} explicit exclusions, with 0 unresolved.`}
  await writeCatalogAudit(resolve(root,'docs/dcu-undergraduate-catalog-audit.json'),result)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: ${rows.length} = ${records.length} verified + ${exclusions.length} excluded + 0 unresolved.\n`)
}

await main()
