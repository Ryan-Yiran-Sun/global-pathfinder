import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, readOfficialOrEvidence, type CatalogExclusion, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'
import { parseTrinityUndergraduateCatalog } from '../lib/trinity-catalog-reconciliation'

const schoolId='trinity'
const schoolName='Trinity College Dublin'
const catalogUrl='https://www.tcd.ie/courses/undergraduate/a-z-of-ug-courses/'
const evidencePath=resolve(process.cwd(),'docs/catalog-platform-evidence/pages/032f40869b8500f9ab0accca894067d32938c41e.html')

const main=async()=>{
  const html=await readOfficialOrEvidence(catalogUrl,evidencePath,process.argv.includes('--refresh'))
  const {publishedTotal,rows}=parseTrinityUndergraduateCatalog(html,catalogUrl)
  const checkedAt=currentHongKongDate()
  const exclusions:CatalogExclusion[]=rows.filter(row=>/^Diploma\b/i.test(row.officialName)).map(row=>({officialName:row.officialName,url:row.programUrl,reason:'The official undergraduate directory explicitly identifies this as a Diploma rather than a bachelor degree course'}))
  const excludedUrls=new Set(exclusions.map(item=>item.url))
  const records:UndergraduateProgramIdentity[]=rows.filter(row=>!excludedUrls.has(row.programUrl)).map((row,index)=>({
    id:`program-${schoolId}-${catalogSlug(row.officialName)}-${String(index+1).padStart(3,'0')}`,
    schoolId,
    officialName:row.officialName,
    degreeType:'Official undergraduate course; exact award title requires course-page evidence',
    subjectAreas:catalogSubjectAreas(row.officialName),
    programUrl:row.programUrl,
    sourceUrl:catalogUrl,
    sourceName:'Trinity College Dublin official A-Z of UG courses',
    checkedAt,
    status:'verified-identity',
    discoveryMethod:'official-course-catalog',
    confidence:.99,
    note:`Exact course identity from the complete official undergraduate A-Z directory. ${row.duration||'Duration is not printed in the directory row.'}${row.publishedPlaces===null?' The directory does not print a places figure for this row.':` The directory prints ${row.publishedPlaces} places; this is capacity context, not an admission probability.`} The exact award, fees and applicant-route requirements require their own official course-page evidence.`,
    canonicalProgramKey:row.programUrl,
    catalogAcademicYear:'Live official directory; no academic year printed on the A-Z page',
    catalogSourceUrl:catalogUrl,
    campus:'Trinity campus/location; confirm on exact course page',
    teachingLanguage:['English'],
    attendanceMode:/full-time/i.test(row.duration)?'full-time':'unknown',
    deliveryMode:'on-campus',
    currentStatus:'current',
  }))
  const result:CatalogReconciliation={
    schoolId,
    schoolName,
    catalogUrl,
    expectedDomains:['tcd.ie'],
    catalogAcademicYear:'Live official directory; no academic year printed on the A-Z page',
    platform:'Trinity College Dublin Terminalfour A-Z undergraduate course directory',
    sourceUrls:[catalogUrl],
    checkedAt,
    discoveredCount:publishedTotal,
    records,
    exclusions,
    unresolved:[],
    methodology:'Parsed only the official #search-results course cards, asserted the publisher result denominator and uniqueness of every exact course URL, retained duration and published places as non-probabilistic context, and explicitly excluded the sole row whose official title identifies a Diploma. No award, fee or admissions field was inferred from course names.',
    note:`${publishedTotal} official undergraduate-directory rows = ${records.length} verified exact course identities + ${exclusions.length} explicit non-bachelor exclusion + 0 unresolved.`,
  }
  await writeCatalogAudit(resolve(process.cwd(),'docs/trinity-undergraduate-catalog-audit.json'),result)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: ${publishedTotal} = ${records.length} verified + ${exclusions.length} excluded + 0 unresolved.\n`)
}

await main()
