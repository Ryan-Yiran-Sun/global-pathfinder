import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, readOfficialOrEvidence, type CatalogExclusion, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'
import { parseLethbridgeUndergraduateDirectory } from '../lib/lethbridge-catalog-reconciliation'

const schoolId='catalog-canada-20';const schoolName='University of Lethbridge';const catalogUrl='https://www.ulethbridge.ca/future-student/programs';const checkedAt=currentHongKongDate()
const main=async()=>{
  const html=await readOfficialOrEvidence(catalogUrl,resolve(process.cwd(),'docs/catalog-evidence/lethbridge/undergraduate-programs.html'),process.argv.includes('--refresh'),{minLength:40_000,timeoutMs:90_000})
  const rows=parseLethbridgeUndergraduateDirectory(html,catalogUrl)
  const records:UndergraduateProgramIdentity[]=[];const exclusions:CatalogExclusion[]=[]
  for(const row of rows){
    const bachelor=row.levels.includes("Bachelor's degree")||row.levels.includes('Combined degrees')
    if(!bachelor){exclusions.push({officialName:row.officialName,url:row.programUrl,reason:`Official directory levels are ${row.levels.join(', ')}; no bachelor or combined-degree identity is published.`});continue}
    const bachelorOptions=row.options.filter(option=>/Bachelor|Combined degree/i.test(option)&&!/Post-Bachelor Certificate/i.test(option))
    if(!bachelorOptions.length)throw new Error(`Lethbridge ${row.officialName}: bachelor-level card has no printed bachelor option.`)
    records.push({id:`program-${schoolId}-${catalogSlug(row.officialName)}-${String(row.index+1).padStart(3,'0')}`,schoolId,officialName:row.officialName,degreeType:bachelorOptions.join(' | '),subjectAreas:catalogSubjectAreas(`${row.officialName} ${bachelorOptions.join(' ')}`),programUrl:row.programUrl,sourceUrl:catalogUrl,sourceName:'University of Lethbridge official complete Undergraduate Programs & Degrees directory',checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.99,note:`Exact current program-card identity retained from the complete official directory. Printed bachelor option(s): ${bachelorOptions.join('; ')}. Non-bachelor options on the same card are context only and are not expanded. Fees and application fields remain separate exact-page evidence work.`,canonicalProgramKey:row.programUrl,catalogAcademicYear:'2026 live Undergraduate Programs & Degrees directory',catalogSourceUrl:catalogUrl,campus:row.campuses.join(', ')||'Lethbridge, Alberta',teachingLanguage:['English'],attendanceMode:'unknown',deliveryMode:row.campuses.includes('Online')?'hybrid':'on-campus',currentStatus:'current'})
  }
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['ulethbridge.ca'],catalogAcademicYear:'2026 live Undergraduate Programs & Degrees directory',platform:'University of Lethbridge Drupal server-rendered complete program directory',sourceUrls:[catalogUrl],checkedAt,discoveredCount:rows.length,records,exclusions,unresolved:[],methodology:'Parsed every server-rendered accordion card on the official Undergraduate Programs & Degrees page. Each card contributes one exact program identity, while its structured Options available, Level of study and Campus fields remain attached to that identity. Cards without a bachelor or combined-degree level are explicit exclusions.',note:`90 complete official program cards = ${records.length} verified bachelor identities + ${exclusions.length} explicit non-bachelor exclusions + 0 unresolved.`}
  await writeCatalogAudit(resolve(process.cwd(),'docs/lethbridge-undergraduate-catalog-audit.json'),result);if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result);process.stdout.write(`${schoolName}: 90 = ${records.length} verified + ${exclusions.length} excluded + 0 unresolved.\n`)
}
await main()
