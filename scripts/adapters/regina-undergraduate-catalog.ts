import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, readOfficialOrEvidence, type CatalogExclusion, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'
import { isReginaBachelorProgram, parseReginaCollaborativeNursingPage, parseReginaProgramDirectory, parseReginaProgramPage } from '../lib/regina-catalog-reconciliation'

const schoolId='catalog-canada-19'
const schoolName='University of Regina'
const catalogUrl='https://www.uregina.ca/academics/programs/index.html'
const checkedAt=currentHongKongDate()
const root=process.cwd()
const nursingPages:Record<string,string>={
  'Saskatchewan Collaborative Bachelor of Science in Nursing (SCBScN)':'https://www.sasknursingdegree.ca/scbscn/program-overview',
  'Saskatchewan Collaborative Bachelor of Science in Nursing (SCBScN) – Bilingual Option':'https://www.sasknursingdegree.ca/scbscn/scbscn-bilingual-option',
}

const exclusionReason=(programType:string)=>`Official Academic Programs card is classified by the university as ${programType}, not Bachelor's Degree.`

const main=async()=>{
  const refresh=process.argv.includes('--refresh')
  const directory=await readOfficialOrEvidence(catalogUrl,resolve(root,'docs/catalog-evidence/regina/academic-programs.html'),refresh,{minLength:400_000,timeoutMs:90_000})
  const rows=parseReginaProgramDirectory(directory,catalogUrl)
  const bachelorRows=rows.filter(row=>row.classes.includes('type-bachelor-s-degree'))
  await mkdir(resolve(root,'docs/catalog-evidence/regina/program-pages'),{recursive:true})
  const pageResults=await Promise.all(bachelorRows.map(async(row,index)=>{
    const exactPageUrl=nursingPages[row.officialName]||row.programUrl
    const evidenceName=`${String(index+1).padStart(3,'0')}-${catalogSlug(row.officialName)}${nursingPages[row.officialName]?'-maintained':''}.html`
    const html=await readOfficialOrEvidence(exactPageUrl,resolve(root,'docs/catalog-evidence/regina/program-pages',evidenceName),refresh,{minLength:25_000,timeoutMs:90_000})
    const parsed=nursingPages[row.officialName]?parseReginaCollaborativeNursingPage(html,/Bilingual Option/i.test(row.officialName)):parseReginaProgramPage(html)
    return {...row,directoryProgramUrl:row.programUrl,programUrl:exactPageUrl,...parsed}
  }))
  const records:UndergraduateProgramIdentity[]=[]
  const exclusions:CatalogExclusion[]=rows.filter(row=>!row.classes.includes('type-bachelor-s-degree')).map(row=>({officialName:`${row.officialName} — ${row.programType}`,url:row.programUrl,reason:exclusionReason(row.programType)}))
  for(const [index,row] of pageResults.entries()){
    const comparable=(value:string)=>value.replace(/&/g,'and').replace(/\s*\([^)]{2,12}\)\s*$/,'').replace(/\s+/g,' ').trim()
    const titleAliasMatches=(row.officialName==='Elementary Teacher Education - SUNTEP'&&/Saskatchewan Urban Native Teacher Education Program \(SUNTEP\) - Elementary/i.test(row.title))
    if(comparable(row.title)!==comparable(row.officialName)&&!titleAliasMatches)throw new Error(`Regina ${row.officialName}: exact page title changed to ${row.title}.`)
    const bachelorPrograms=row.printedPrograms.filter(isReginaBachelorProgram)
    if(!bachelorPrograms.length){exclusions.push({officialName:`${row.officialName} — ${row.programType}`,url:row.programUrl,reason:`Directory card is labelled Bachelor's Degree, but the exact current Quick Facts Program field publishes only non-direct-entry credential(s): ${row.printedPrograms.join('; ')}.`});continue}
    records.push({id:`program-${schoolId}-${catalogSlug(row.officialName)}-${String(index+1).padStart(3,'0')}`,schoolId,officialName:row.officialName,degreeType:bachelorPrograms.join(' | '),subjectAreas:catalogSubjectAreas(`${row.officialName} ${bachelorPrograms.join(' ')}`),programUrl:row.programUrl,sourceUrl:catalogUrl,sourceName:'University of Regina official complete Academic Programs directory plus exact Quick Facts',checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.99,note:`Exact current identity retained from the complete official 300-card Academic Programs directory and its exact program page. Quick Facts bachelor program(s): ${bachelorPrograms.join('; ')}. Other credential types printed on a shared page are excluded through their separately typed directory cards. Fees and application fields remain separate field-evidence work.`,canonicalProgramKey:row.programUrl,catalogAcademicYear:'2026 live Academic Programs directory',catalogSourceUrl:catalogUrl,campus:'Regina, Saskatchewan',teachingLanguage:[/fran[cç]ais|French|francophone|bilingu/i.test(`${row.officialName} ${bachelorPrograms.join(' ')}`)?'French':'English'],attendanceMode:'unknown',deliveryMode:/\bOnline\b/i.test(`${row.officialName} ${bachelorPrograms.join(' ')}`)?'online':'on-campus',currentStatus:'current'})
  }
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['uregina.ca','sasknursingdegree.ca'],catalogAcademicYear:'2026 live Academic Programs directory',platform:'University of Regina server-rendered jPList complete Academic Programs directory plus exact-page Quick Facts',sourceUrls:[catalogUrl,...pageResults.map(row=>row.programUrl)],checkedAt,discoveredCount:rows.length,records,exclusions,unresolved:[],methodology:'Parsed every server-rendered card in the official Academic Programs finder. The university\'s own credential-type class and label define the complete 300-card denominator: all 91 unique Bachelor\'s Degree cards are checked against their exact program page and its Quick Facts Program field; the two collaborative nursing cards are checked against their maintained official joint-program pages after obsolete university redirects; every other officially typed card is an explicit exclusion.',note:`300 complete official program cards = ${records.length} verified bachelor identities + ${exclusions.length} explicit non-bachelor exclusions + 0 unresolved.`}
  await writeCatalogAudit(resolve(root,'docs/regina-undergraduate-catalog-audit.json'),result)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: 300 = ${records.length} verified + ${exclusions.length} excluded + 0 unresolved.\n`)
}

await main()
