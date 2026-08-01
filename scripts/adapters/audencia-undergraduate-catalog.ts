import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, readOfficialOrEvidence, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'
import { parseAudenciaUndergraduateCards } from '../lib/audencia-catalog-reconciliation'

const schoolId='catalog-france-13'
const schoolName='Audencia Business School'
const catalogUrl='https://www.audencia.com/en/our-programs/undergraduate'
const root=process.cwd()

const main=async()=>{
  const html=await readOfficialOrEvidence(catalogUrl,resolve(root,'docs/catalog-evidence/audencia/undergraduate-programs.html'),process.argv.includes('--refresh'))
  const rows=parseAudenciaUndergraduateCards(html,catalogUrl)
  const checkedAt=currentHongKongDate()
  const records:UndergraduateProgramIdentity[]=rows.map((row,index)=>({
    id:`program-${schoolId}-${catalogSlug(row.officialName)}-${String(index+1).padStart(3,'0')}`,schoolId,officialName:row.officialName,
    degreeType:row.officialName==='Global BBA'?'Four-year undergraduate BBA':'Three-year undergraduate bachelor',subjectAreas:catalogSubjectAreas(row.officialName),programUrl:row.programUrl,
    sourceUrl:catalogUrl,sourceName:'Audencia official Undergraduate / Our Bachelor Programs directory',checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.99,
    note:'Exact current undergraduate program retained from every card in the official Our Bachelor Programs section. Program specialisations, fees and application fields remain separate exact-page evidence work.',
    canonicalProgramKey:row.programUrl,catalogAcademicYear:'2026 live undergraduate directory',catalogSourceUrl:catalogUrl,
    campus:row.officialName==='Global BBA'?'Paris Campus - Paris':'Vendée Campus - La Roche-sur-Yon; City Campus - Nantes; Paris Campus - Paris',
    teachingLanguage:row.officialName==='Global BBA'?['English']:['English','French'],attendanceMode:'full-time',deliveryMode:'on-campus',currentStatus:'current',
  }))
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['audencia.com'],catalogAcademicYear:'2026 live undergraduate directory',platform:'Audencia Drupal official Undergraduate program cards',sourceUrls:[catalogUrl],checkedAt,discoveredCount:records.length,records,exclusions:[],unresolved:[],methodology:'Scoped parsing to the official Undergraduate page and its named Our Bachelor Programs section, required every displayed program card to expose a unique official name and destination URL, and retained every card. Graduate, executive and short-course menus outside this section are not part of the undergraduate denominator.',note:`The official page currently exposes exactly ${records.length} Bachelor Programs cards; both are verified, with 0 exclusions and 0 unresolved.`}
  await writeCatalogAudit(resolve(root,'docs/audencia-undergraduate-catalog-audit.json'),result)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: ${records.length} = ${records.length} verified + 0 excluded + 0 unresolved.\n`)
}

await main()
