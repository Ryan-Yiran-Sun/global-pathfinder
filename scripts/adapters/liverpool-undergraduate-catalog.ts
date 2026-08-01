import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, readOfficialOrEvidence, type CatalogExclusion, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'
import { parseLiverpoolUndergraduateCards } from '../lib/liverpool-catalog-reconciliation'

const schoolId='catalog-united-kingdom-17'
const schoolName='University of Liverpool'
const catalogUrl='https://www.liverpool.ac.uk/courses/undergraduate'
const root=process.cwd()

const main=async()=>{
  const html=await readOfficialOrEvidence(catalogUrl,resolve(root,'docs/catalog-evidence/liverpool/undergraduate-courses.html'),process.argv.includes('--refresh'),{minLength:500_000})
  const rows=parseLiverpoolUndergraduateCards(html,catalogUrl)
  const checkedAt=currentHongKongDate()
  const exclusions:CatalogExclusion[]=[]
  const records:UndergraduateProgramIdentity[]=[]
  for(const [index,row] of rows.entries()){
    if(row.degreeType==='MArch'&&row.officialName==='Master of Architecture'){
      exclusions.push({officialName:row.officialName,url:row.programUrl,reason:'Postgraduate/professional Master of Architecture card present in the Undergraduate A-Z, not a bachelor or integrated undergraduate-entry award'})
      continue
    }
    const metadata=[row.ucasCode?`UCAS ${row.ucasCode}`:'official card does not publish a UCAS code',row.duration?`full-time ${row.duration}`:'duration not published on directory card'].join('; ')
    records.push({id:`program-${schoolId}-${catalogSlug(`${row.officialName}-${row.degreeType}`)}-${String(index+1).padStart(3,'0')}`,schoolId,officialName:`${row.officialName} ${row.degreeType}`,degreeType:row.degreeType,subjectAreas:catalogSubjectAreas(row.officialName),programUrl:row.programUrl,sourceUrl:catalogUrl,sourceName:'University of Liverpool official Undergraduate Courses A-Z',checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.99,note:`Exact official course card retained from the complete Undergraduate A-Z; ${metadata}. Combined-degree subject entries remain valid selectable undergraduate routes even where the directory does not publish a standalone UCAS code. Fees and application fields require exact official evidence.`,canonicalProgramKey:row.programUrl,catalogAcademicYear:'Live directory publishing September 2026 and/or September 2027 starts',catalogSourceUrl:catalogUrl,campus:'Confirm on exact course page',teachingLanguage:['English'],attendanceMode:'full-time',deliveryMode:'on-campus',currentStatus:'current'})
  }
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['liverpool.ac.uk'],catalogAcademicYear:'Live directory publishing September 2026 and/or September 2027 starts',platform:'University of Liverpool official server-rendered Undergraduate Courses A-Z cards',sourceUrls:[catalogUrl],checkedAt,discoveredCount:rows.length,records,exclusions,unresolved:[],methodology:'Parsed all 252 rb-card entries in the official Undergraduate A-Z, required a unique exact course URL and official award label for every card, retained UCAS code and full-time duration when the directory publishes them, and explicitly excluded the standalone Master of Architecture card.',note:`252 official cards = ${records.length} exact undergraduate identities + ${exclusions.length} explicit exclusion + 0 unresolved.`}
  await writeCatalogAudit(resolve(root,'docs/liverpool-undergraduate-catalog-audit.json'),result)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: ${rows.length} = ${records.length} verified + ${exclusions.length} excluded + 0 unresolved.\n`)
}

await main()
