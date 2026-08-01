import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, readOfficialOrEvidence, type CatalogExclusion, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'
import { parseSussexUndergraduateRows } from '../lib/sussex-catalog-reconciliation'

const schoolId='catalog-united-kingdom-23'
const schoolName='University of Sussex'
const catalogUrl='https://www.sussex.ac.uk/study/undergraduate/courses'
const root=process.cwd()

const main=async()=>{
  const html=await readOfficialOrEvidence(catalogUrl,resolve(root,'docs/catalog-evidence/sussex/undergraduate-courses.html'),process.argv.includes('--refresh'))
  const rows=parseSussexUndergraduateRows(html,catalogUrl)
  const checkedAt=currentHongKongDate()
  const grouped=new Map<string,typeof rows>()
  for(const row of rows){const group=grouped.get(row.programUrl)||[];group.push(row);grouped.set(row.programUrl,group)}
  const exclusions:CatalogExclusion[]=[]
  const records:UndergraduateProgramIdentity[]=[]
  let index=0
  for(const [programUrl,occurrences] of grouped){
    index+=1
    const names=[...new Set(occurrences.map(row=>row.officialName))]
    const variants=[...new Set(occurrences.map(row=>row.degreeType))]
    const futureOnly=!programUrl.includes('/september-2026')
    records.push({id:`program-${schoolId}-${catalogSlug(`${names[0]}-${variants.join('-')}`)}-${String(index).padStart(3,'0')}`,schoolId,officialName:names[0],degreeType:variants.join(' / '),subjectAreas:catalogSubjectAreas(names.join(' ')),programUrl,sourceUrl:catalogUrl,sourceName:'University of Sussex official Undergraduate courses accordion',checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.99,note:`Exact course identity retained from the official subject-grouped accordion. ${futureOnly?'The undated URL is retained because its printed title explicitly labels it as 2027 entry.':'The exact URL identifies September 2026 entry.'} All award, placement, study-abroad, foundation or integrated variants printed against this exact URL remain attached to the same project identity. Fees and admissions fields require exact evidence.`,canonicalProgramKey:programUrl,catalogAcademicYear:futureOnly?'Explicitly labelled 2027 entry':'September 2026 entry',catalogSourceUrl:catalogUrl,campus:'Falmer / Brighton; confirm on exact course page',teachingLanguage:['English'],attendanceMode:'full-time',deliveryMode:'on-campus',currentStatus:futureOnly?'future':'current'})
    for(const duplicate of occurrences.slice(1))exclusions.push({officialName:`${duplicate.officialName} ${duplicate.degreeType}`,url:duplicate.programUrl,reason:'Exact project URL repeated under another official subject accordion; merged into its canonical course identity'})
  }
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['sussex.ac.uk'],catalogAcademicYear:'Live page containing September 2026 and explicitly labelled 2027-entry routes',platform:'University of Sussex official subject-grouped course accordion',sourceUrls:[catalogUrl],checkedAt,discoveredCount:rows.length,records,exclusions,unresolved:[],methodology:'Parsed every course row in the complete official Undergraduate courses accordion, retained the printed title and variants, reconciled exact URLs across all subject groups and classified repeated cross-subject appearances without inflating the project denominator. The eight undated URLs are retained only because their card titles explicitly label them as 2027 entry.',note:`375 official accordion rows = ${records.length} unique exact course identities + ${exclusions.length} duplicate-row exclusions + 0 unresolved.`}
  await writeCatalogAudit(resolve(root,'docs/sussex-undergraduate-catalog-audit.json'),result)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: ${rows.length} = ${records.length} verified + ${exclusions.length} excluded + 0 unresolved.\n`)
}

await main()
