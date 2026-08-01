import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, readOfficialOrEvidence, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'
import { parseUnbcProgramDirectory, reconcileUnbcDirectoryViews } from '../lib/unbc-catalog-reconciliation'

const schoolId='catalog-canada-22'
const schoolName='University of Northern British Columbia'
const catalogUrl='https://www.unbc.ca/programs-and-admissions/undergraduate/programs'
const programListUrl=`${catalogUrl}/list`
const root=process.cwd()
const refresh=process.argv.includes('--refresh')

const main=async()=>{
  const [degreeHtml,programHtml]=await Promise.all([
    readOfficialOrEvidence(catalogUrl,resolve(root,'docs/catalog-evidence/unbc/undergraduate-by-degree.html'),refresh),
    readOfficialOrEvidence(programListUrl,resolve(root,'docs/catalog-evidence/unbc/undergraduate-by-program.html'),refresh),
  ])
  if(!/view-program-landing-pages/i.test(degreeHtml)||!/view-program-landing-pages/i.test(programHtml))throw new Error('UNBC: official Drupal undergraduate program view marker was not found.')
  const degreeRows=parseUnbcProgramDirectory(degreeHtml,catalogUrl)
  const programRows=parseUnbcProgramDirectory(programHtml,programListUrl)
  const rows=reconcileUnbcDirectoryViews(degreeRows,programRows)
  const checkedAt=currentHongKongDate()
  const records:UndergraduateProgramIdentity[]=rows.map((row,index)=>({
    id:`program-${schoolId}-${catalogSlug(row.officialName)}-${String(index+1).padStart(3,'0')}`,
    schoolId,officialName:row.officialName,degreeType:row.degreeType,subjectAreas:catalogSubjectAreas(row.officialName),programUrl:row.programUrl,
    sourceUrl:catalogUrl,sourceName:'UNBC official undergraduate Programs directory (cross-checked by Degree and Program views)',checkedAt,
    status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.99,
    note:'Exact current undergraduate program identity retained after the official degree-grouped and alphabetical views produced the same complete row set. Fees and application fields remain separate exact-program evidence work.',
    canonicalProgramKey:`${row.programUrl}#degree-${catalogSlug(row.degreeType)}-${catalogSlug(row.officialName)}`,
    catalogAcademicYear:'2026 live undergraduate directory',catalogSourceUrl:catalogUrl,campus:row.campus,teachingLanguage:['English'],attendanceMode:'unknown',deliveryMode:'unknown',currentStatus:'current',
  }))
  const result:CatalogReconciliation={
    schoolId,schoolName,catalogUrl,expectedDomains:['unbc.ca'],catalogAcademicYear:'2026 live undergraduate directory',platform:'UNBC Drupal official undergraduate program directory',
    sourceUrls:[catalogUrl,programListUrl],checkedAt,discoveredCount:records.length,records,exclusions:[],unresolved:[],
    methodology:'Parsed every official program row from both the Degree-grouped and alphabetical Program views, required both independently rendered views to contain at least 40 rows and to agree exactly on program name, awarded degree, campus and canonical program URL, then retained every reconciled row as a distinct undergraduate identity.',
    note:`Both official views independently reconcile to the same ${records.length} exact undergraduate program identities, with 0 exclusions and 0 unresolved.`,
  }
  await writeCatalogAudit(resolve(root,'docs/unbc-undergraduate-catalog-audit.json'),result)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: ${records.length} = ${records.length} verified + 0 excluded + 0 unresolved (two official views cross-checked).\n`)
}

await main()
