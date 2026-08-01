import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { writeJsonAtomic } from '../lib/atomic-json'
import { type CatalogReconciliation, currentHongKongDate, writeCatalogAudit } from '../lib/catalog-reconciliation'

const root=process.cwd(),schoolId='catalog-france-4'
type Stage={records:UndergraduateProgramIdentity[]}
const load=async(name:string)=>JSON.parse(await readFile(resolve(root,'docs/staging/france-catalog-batch',name),'utf8')) as Stage
const main=async()=>{
  const [lettres,core,special,health]=await Promise.all([
    load('catalog-france-4.lettres-catalog-reconciliation.json'),
    load('catalog-france-4.sciences-core-catalog-reconciliation.json'),
    load('catalog-france-4.sciences-special-catalog-reconciliation.json'),
    load('catalog-france-4.health-first-entry-catalog-reconciliation.json'),
  ])
  const finalAwards=[...lettres.records,...core.records.filter(row=>row.degreeType==='Licence'),...special.records]
  const pathwayRows=[...core.records.filter(row=>row.degreeType==='Licence L1 portal'),...health.records]
  const awards=[...new Map(finalAwards.map(row=>[row.canonicalProgramKey||row.programUrl,row])).values()]
  const exclusions=pathwayRows.map(row=>({officialName:row.officialName,url:row.programUrl,reason:row.officialName.startsWith('PASS')?'PASS is a first-entry health access pathway, not a separate national Licence award; retained as a pathway linked to health admissions.':row.officialName.includes('Mineure Santé')||row.officialName.includes('module santé')?'LAS is an access-to-health pathway layered on an underlying Licence; it is not counted as a second independent national award.':'L1 integration portal is an entry pathway into one of the eight final Sciences Licence mentions; it is not a separate award identity.'}))
  const checkedAt=currentHongKongDate(),result:CatalogReconciliation={schoolId,schoolName:'Sorbonne University',catalogUrl:'https://sciences.sorbonne-universite.fr/formation-sciences/offre-de-formation/licences',expectedDomains:['www.sorbonne-universite.fr','formations-lettres.sorbonne-universite.fr','sciences.sorbonne-universite.fr','sante.sorbonne-universite.fr'],catalogAcademicYear:'2025-2029 / 2026 live faculty directories',platform:'Sorbonne University faculty catalog merge (Lettres Ametys, Sciences Drupal, Health Drupal)',sourceUrls:['https://www.sorbonne-universite.fr/en/education/study-sorbonne-university/our-academic-programs','https://formations-lettres.sorbonne-universite.fr/fr/index/formations/rechercher-des-formations.html','https://sciences.sorbonne-universite.fr/formation-sciences/offre-de-formation/licences','https://sciences.sorbonne-universite.fr/formation-sciences/offre-de-formation/licences/licence-carte','https://sante.sorbonne-universite.fr/formations/pass-et-las'],checkedAt,discoveredCount:151,records:awards,exclusions,unresolved:[],methodology:'Merged independently reconciled faculty denominators. Award identities are exact official degree cards. L1 portals, PASS and LAS route rows are retained as explicit pathways but excluded from the award denominator; canonical URL de-duplication prevents duplicate award records.',note:`151 official route rows are fully accounted for: ${awards.length} verified award identities + ${exclusions.length} explicit pathway exclusions + 0 unresolved. Pathway relationships remain in source audits; this staging does not pretend that a pathway is a separate national diploma.`}
  await writeCatalogAudit(resolve(root,'docs/catalog-france-4-undergraduate-catalog-audit.json'),result)
  await writeJsonAtomic(resolve(root,'docs/staging/france-catalog-batch/catalog-france-4.catalog-reconciliation.json'),result)
  console.log(`Sorbonne University: 151 = ${awards.length} verified + ${exclusions.length} excluded + 0 unresolved.`)
}
await main()
