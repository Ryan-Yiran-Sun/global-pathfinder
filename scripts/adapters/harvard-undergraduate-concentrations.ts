import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, readOfficialOrEvidence, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'
import { parseHarvardConcentrations } from '../lib/harvard-concentration-reconciliation'

const schoolId='catalog-united-states-1'
const schoolName='Harvard University'
const catalogUrl='https://college.harvard.edu/academics/liberal-arts-sciences/concentrations'
const root=process.cwd()

const main=async()=>{
  const html=await readOfficialOrEvidence(catalogUrl,resolve(root,'docs/catalog-evidence/harvard/current-concentrations.html'),process.argv.includes('--refresh'))
  const rows=parseHarvardConcentrations(html,catalogUrl)
  const checkedAt=currentHongKongDate()
  const records:UndergraduateProgramIdentity[]=rows.map((row,index)=>({
    id:`program-${schoolId}-${catalogSlug(row.officialName)}-${String(index+1).padStart(3,'0')}`,
    schoolId,officialName:row.officialName,degreeType:`Undergraduate concentration (${row.degreeType})`,subjectAreas:catalogSubjectAreas(`${row.officialName} ${row.division}`),programUrl:row.programUrl,
    sourceUrl:catalogUrl,sourceName:'Harvard College official current Concentrations directory',checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.99,
    note:`Exact current Harvard College concentration retained from the official ${row.division} result row. The page's live result counter and 49 rendered accordions agree; an older meta description still says 50 fields and is treated as stale page metadata, not an inferred extra concentration.`,
    canonicalProgramKey:`${catalogUrl}#concentration-${catalogSlug(row.officialName)}`,catalogAcademicYear:'2026 live Harvard College concentration directory',catalogSourceUrl:catalogUrl,campus:'Cambridge',teachingLanguage:['English'],attendanceMode:'full-time',deliveryMode:'on-campus',currentStatus:'current',
  }))
  const result:CatalogReconciliation={
    schoolId,schoolName,catalogUrl,expectedDomains:['harvard.edu'],catalogAcademicYear:'2026 live Harvard College concentration directory',platform:'Harvard College Drupal current Concentrations directory',sourceUrls:[catalogUrl],checkedAt,
    discoveredCount:records.length,records,exclusions:[],unresolved:[],
    methodology:'Parsed all current accordion result rows from the official Harvard College Concentrations page; required the live result counter to equal the rendered row count, and required every row to expose a unique name, B.A./B.S. option, academic division and exact accordion target. The current 49-result denominator governs; stale metadata claiming 50 is documented but never used to invent a program.',
    note:'49 current official concentration rows = 49 verified exact identities + 0 exclusions + 0 unresolved. Harvard College admits students to the college rather than guaranteeing entry to a concentration; this catalog is an academic-path identity set, not a program-specific admission promise.',
  }
  await writeCatalogAudit(resolve(root,'docs/harvard-undergraduate-catalog-audit.json'),result)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: ${records.length} = ${records.length} verified + 0 excluded + 0 unresolved current concentrations.\n`)
}

await main()
