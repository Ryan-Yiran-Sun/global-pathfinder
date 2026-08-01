import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliations, readOfficialOrEvidence, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'
import { parseEmlyonBachelorDirectory, parseEssecBachelorDirectory, parseHecBachelorDirectory, type FranceBusinessProgram } from '../lib/france-business-catalog-reconciliation'
import { writeJsonAtomic } from '../lib/atomic-json'

const root=process.cwd()
const refresh=process.argv.includes('--refresh')
const auditOnly=process.argv.includes('--audit-only')

type Spec={schoolId:string;schoolName:string;catalogUrl:string;evidencePath:string;expectedDomains:string[];platform:string;academicYear:string;parse:(html:string)=>FranceBusinessProgram[];note:string}
const specs:Spec[]=[
  {schoolId:'catalog-france-1',schoolName:'HEC Paris',catalogUrl:'https://www.hec.edu/en/basc-data-society-organisations',evidencePath:'docs/requirement-evidence/france-business/hec.html',expectedDomains:['hec.edu'],platform:'HEC Drupal official Bachelor programme hub and programme navigation',academicYear:'2026 live official Bachelor directory',parse:parseHecBachelorDirectory,note:'HEC Paris currently exposes one post-secondary Bachelor award in its dedicated Bachelor programme navigation. Master, MBA, PhD, executive education, summer and news pages are outside the undergraduate award denominator.'},
  {schoolId:'catalog-france-2',schoolName:'ESSEC Business School',catalogUrl:'https://essec.edu/en/programmes/our-bachelors/',evidencePath:'docs/requirement-evidence/france-business/essec-directory.html',expectedDomains:['essec.edu'],platform:'ESSEC Contentful-backed official All our bachelors directory',academicYear:'2026 live official Bachelor directory',parse:parseEssecBachelorDirectory,note:'The official All our bachelors payload presents five distinct current award identities. Language-, curriculum- and entry-route pages for the same award are consolidated; summer/youth programmes, Masters and executive education are outside the directory denominator.'},
  {schoolId:'catalog-france-7',schoolName:'Emlyon Business School',catalogUrl:'https://em-lyon.com/en/bachelor-programs',evidencePath:'docs/requirement-evidence/france-business/emlyon-directory.html',expectedDomains:['em-lyon.com'],platform:'emlyon Drupal official Bachelor Programs directory',academicYear:'2026 live official Bachelor directory',parse:parseEmlyonBachelorDirectory,note:'The official Bachelor Programs directory presents exactly two current award cards: Global BBA and the BSc in Data Science for Responsible Business. News, guides, exchange pages, events and career examples are excluded before discovery because they are not programme cards.'},
]

const build=(spec:Spec,programs:FranceBusinessProgram[]):CatalogReconciliation=>{
  const checkedAt=currentHongKongDate()
  const records:UndergraduateProgramIdentity[]=programs.map((program,index)=>({
    id:`program-${spec.schoolId}-${catalogSlug(program.officialName)}-${String(index+1).padStart(3,'0')}`,
    schoolId:spec.schoolId,officialName:program.officialName,degreeType:program.degreeType,
    subjectAreas:catalogSubjectAreas(program.officialName),programUrl:program.programUrl,sourceUrl:spec.catalogUrl,
    sourceName:`${spec.schoolName} official Bachelor directory`,checkedAt,status:'verified-identity',
    discoveryMethod:'official-course-catalog',confidence:.99,note:spec.note,canonicalProgramKey:program.programUrl,
    catalogAcademicYear:spec.academicYear,catalogSourceUrl:spec.catalogUrl,attendanceMode:'full-time',deliveryMode:'on-campus',currentStatus:'current',
  }))
  return {schoolId:spec.schoolId,schoolName:spec.schoolName,catalogUrl:spec.catalogUrl,expectedDomains:spec.expectedDomains,catalogAcademicYear:spec.academicYear,platform:spec.platform,sourceUrls:[spec.catalogUrl],checkedAt,discoveredCount:records.length,records,exclusions:[],unresolved:[],methodology:`Read the institution's official Bachelor-specific directory or programme hub and retained each distinct current Bachelor-level award exactly once. Graduate, executive, short-course, news, event, guide, exchange and non-award route pages do not enter the discovery denominator. Reconciliation invariant: discovered = verified + excluded + unresolved.`,note:spec.note}
}

const main=async()=>{
  const results:CatalogReconciliation[]=[]
  for(const spec of specs){
    const html=await readOfficialOrEvidence(spec.catalogUrl,resolve(root,spec.evidencePath),refresh)
    const result=build(spec,spec.parse(html))
    await writeCatalogAudit(resolve(root,`docs/${spec.schoolId}-undergraduate-catalog-audit.json`),result)
    await writeJsonAtomic(resolve(root,'docs/staging/france-catalog-batch',`${spec.schoolId}.catalog-reconciliation.json`),result)
    results.push(result)
    process.stdout.write(`${spec.schoolName}: ${result.discoveredCount} = ${result.records.length} verified + 0 excluded + 0 unresolved.\n`)
  }
  if(!auditOnly)await importCatalogReconciliations(results)
}

await main()
