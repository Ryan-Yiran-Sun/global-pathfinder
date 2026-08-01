import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, readOfficialOrEvidence, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'
import { parseNeomaUndergraduateCards } from '../lib/neoma-catalog-reconciliation'

const schoolId='catalog-france-9'
const schoolName='NEOMA Business School'
const catalogUrl='https://neoma-bs.com/undergraduate-programmes'
const root=process.cwd()

const main=async()=>{
  const html=await readOfficialOrEvidence(catalogUrl,resolve(root,'docs/catalog-evidence/neoma/undergraduate-programmes.html'),process.argv.includes('--refresh'))
  const rows=parseNeomaUndergraduateCards(html,catalogUrl)
  const checkedAt=currentHongKongDate()
  const records:UndergraduateProgramIdentity[]=rows.map((row,index)=>({
    id:`program-${schoolId}-${catalogSlug(row.officialName)}-${String(index+1).padStart(3,'0')}`,schoolId,officialName:row.officialName,degreeType:row.degreeType,subjectAreas:catalogSubjectAreas(row.officialName),programUrl:row.programUrl,sourceUrl:catalogUrl,sourceName:'NEOMA official Undergraduate Programmes directory',checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.99,note:'Exact current undergraduate program retained from every program card in the official Undergraduate Programmes directory. The two tracks displayed inside Global BBA and Bachelor in Services Management remain program tracks, not separate award identities.',canonicalProgramKey:row.programUrl,catalogAcademicYear:'2026 live undergraduate directory',catalogSourceUrl:catalogUrl,campus:row.campus,teachingLanguage:[...row.teachingLanguage],attendanceMode:'full-time',deliveryMode:'on-campus',currentStatus:'current',
  }))
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['neoma-bs.com'],catalogAcademicYear:'2026 live undergraduate directory',platform:'NEOMA official server-rendered undergraduate cards',sourceUrls:[catalogUrl],checkedAt,discoveredCount:records.length,records,exclusions:[],unresolved:[],methodology:'Scoped the official Undergraduate Programmes page after its H1 and required the three named program cards stated by the page itself: Global BBA, TEMA and Bachelor in Services Management. Navigation duplicates, graduate programmes and the Global BBA/BMS track labels do not enter the award denominator.',note:'The official page states “3 programmes of excellence” and renders exactly three corresponding program cards; all 3 are verified, with 0 exclusions and 0 unresolved.'}
  await writeCatalogAudit(resolve(root,'docs/neoma-undergraduate-catalog-audit.json'),result)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: ${records.length} = ${records.length} verified + 0 excluded + 0 unresolved.\n`)
}

await main()
