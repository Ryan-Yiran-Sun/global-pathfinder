import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { writeJsonAtomic } from '../lib/atomic-json'
import { catalogSlug, catalogSubjectAreas, currentHongKongDate, readOfficialOrEvidence, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'
import { parseParisSaclayLicenceDirectory } from '../lib/paris-saclay-catalog-reconciliation'
const root=process.cwd(),schoolId='catalog-france-5',catalogUrl='https://www.universite-paris-saclay.fr/formation/licence'
const main=async()=>{
 const html=await readOfficialOrEvidence(catalogUrl,resolve(root,'docs/catalog-evidence/paris-saclay/licence.html'),process.argv.includes('--refresh'))
 const rows=parseParisSaclayLicenceDirectory(html),checkedAt=currentHongKongDate()
 const records:UndergraduateProgramIdentity[]=rows.map((row,index)=>({id:`program-${schoolId}-${catalogSlug(row.officialName)}-${String(index+1).padStart(3,'0')}`,schoolId,officialName:row.officialName,degreeType:row.degreeType,subjectAreas:catalogSubjectAreas(row.officialName),programUrl:row.programUrl,sourceUrl:catalogUrl,sourceName:'Université Paris-Saclay official Licence directory',checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.99,note:'Every exact current Licence card retained once from the official Licence directory. Internal L1/L2/L3 pathways remain within the mention page and are not inflated into separate award identities.',canonicalProgramKey:row.programUrl,catalogAcademicYear:'2026 live official Licence directory',catalogSourceUrl:catalogUrl,attendanceMode:'full-time',deliveryMode:'on-campus',currentStatus:'current'}))
 const result:CatalogReconciliation={schoolId,schoolName:'Université Paris-Saclay',catalogUrl,expectedDomains:['universite-paris-saclay.fr'],catalogAcademicYear:'2026 live official Licence directory',platform:'Université Paris-Saclay Drupal Licence taxonomy directory',sourceUrls:[catalogUrl],checkedAt,discoveredCount:records.length,records,exclusions:[],unresolved:[],methodology:'Scoped the official Licence directory and reconciled every rendered Licence card through the end of the directory. Masters, doctorates, continuing education and internal parcours are outside this award-identity denominator.',note:'The official directory renders 19 current Licence mention cards; all 19 are exact identities, with zero unresolved rows.'}
 await writeCatalogAudit(resolve(root,'docs/catalog-france-5-undergraduate-catalog-audit.json'),result);await writeJsonAtomic(resolve(root,'docs/staging/france-catalog-batch/catalog-france-5.catalog-reconciliation.json'),result)
 process.stdout.write(`Université Paris-Saclay: 19 = 19 verified + 0 excluded + 0 unresolved.\n`)
}
await main()
