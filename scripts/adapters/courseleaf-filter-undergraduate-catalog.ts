import { resolve } from 'node:path'
import { allSchools } from '../../src/data/schools'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, readOfficialOrEvidence, type CatalogExclusion, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'
import { parseCourseLeafFilterDirectory, resolveCourseLeafFilterRule } from '../lib/courseleaf-filter-directory'

type Configuration = { schoolId:string; schoolName:string; catalogUrl:string; domain:string; evidencePath:string; auditPath:string; labelGroups:string[][]; academicYear:string }
const configurations:Record<string,Configuration> = {
  'case-western': { schoolId:'case-western', schoolName:'Case Western Reserve University', catalogUrl:'https://bulletin.case.edu/academic-programs/', domain:'bulletin.case.edu', evidencePath:'docs/catalog-evidence/courseleaf-filter-batch/case-western/programs.html', auditPath:'docs/case-western-undergraduate-catalog-audit.json', labelGroups:[['Undergraduate'],['Bachelors']], academicYear:'2025-26 General Bulletin' },
  tulane: { schoolId:'catalog-united-states-32', schoolName:'Tulane University', catalogUrl:'https://catalog.tulane.edu/programs/', domain:'catalog.tulane.edu', evidencePath:'docs/catalog-evidence/courseleaf-filter-batch/tulane/programs.html', auditPath:'docs/tulane-undergraduate-catalog-audit.json', labelGroups:[['Undergraduate – Newcomb-Tulane College','Undergraduate – School of Professional Advancement'],['Major']], academicYear:'2026-2027 University Catalog' },
  nyu: { schoolId:'catalog-united-states-16', schoolName:'New York University', catalogUrl:'https://bulletins.nyu.edu/programs/', domain:'bulletins.nyu.edu', evidencePath:'docs/catalog-evidence/courseleaf-filter-batch/nyu/programs.html', auditPath:'docs/nyu-undergraduate-catalog-audit.json', labelGroups:[['Undergraduate'],['Bachelors']], academicYear:'2026-2027 NYU Bulletins' },
}
const key=process.argv.find(argument=>argument.startsWith('--institution='))?.slice('--institution='.length)
if(!key||!configurations[key])throw new Error(`Usage: tsx scripts/adapters/courseleaf-filter-undergraduate-catalog.ts --institution=${Object.keys(configurations).join('|')}`)
const configuration=configurations[key]

const main=async()=>{
  const checkedAt=currentHongKongDate()
  const html=await readOfficialOrEvidence(configuration.catalogUrl,resolve(process.cwd(),configuration.evidencePath),process.argv.includes('--refresh'),{minLength:30_000,timeoutMs:90_000})
  const rule=resolveCourseLeafFilterRule(html,configuration.labelGroups)
  const rows=parseCourseLeafFilterDirectory(html,configuration.catalogUrl,rule)
  const school=allSchools.find(record=>record.id===configuration.schoolId)
  if(!school||school.name!==configuration.schoolName)throw new Error(`${key}: application school identity mismatch (${school?.name||'missing'}).`)
  const records:UndergraduateProgramIdentity[]=[]
  const exclusions:CatalogExclusion[]=[]
  rows.forEach((row,index)=>{
    if(row.classification==='excluded-non-bachelor'){exclusions.push({officialName:row.name,url:row.url,reason:row.reason!});return}
    const credential=row.keywords.find(value=>/^(?:Bachelors|BA|BFA|BM|BS|BS\/BS)$/i.test(value))||(/\b(BA|BFA|BM|BS)\b/i.exec(row.name)?.[1]?.toUpperCase())||'Bachelor degree / undergraduate major'
    records.push({id:`program-${configuration.schoolId}-${catalogSlug(row.name)}-${String(index+1).padStart(4,'0')}`,schoolId:configuration.schoolId,officialName:row.name,degreeType:credential,subjectAreas:catalogSubjectAreas(row.name),programUrl:row.url,sourceUrl:configuration.catalogUrl,sourceName:`${configuration.schoolName} official CourseLeaf program directory`,checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.99,note:'Exact current undergraduate bachelor/major identity retained from the complete official CourseLeaf filtered directory. Every other directory row remains an explicit audit exclusion.',canonicalProgramKey:row.url,catalogAcademicYear:configuration.academicYear,catalogSourceUrl:configuration.catalogUrl,campus:row.keywords.find(value=>/campus|online|uptown|downtown|abu dhabi|shanghai/i.test(value))||school.city,teachingLanguage:['English'],attendanceMode:'unknown',deliveryMode:row.keywords.some(value=>/online/i.test(value))?'online':'unknown',currentStatus:'current'})
  })
  const result:CatalogReconciliation={schoolId:configuration.schoolId,schoolName:configuration.schoolName,catalogUrl:configuration.catalogUrl,expectedDomains:[configuration.domain],catalogAcademicYear:configuration.academicYear,platform:'CourseLeaf filterable complete program directory',sourceUrls:[configuration.catalogUrl],checkedAt,discoveredCount:rows.length,records,exclusions,unresolved:[],methodology:`Resolved filter IDs from their visible labels at runtime, then reconciled every unique row in the complete official CourseLeaf program finder. Accepted rows satisfy ${configuration.labelGroups.map(group=>`(${group.join(' OR ')})`).join(' AND ')}. All other rows are explicit exclusions; missing labels and duplicate canonical URLs fail closed.`,note:`${rows.length} official directory rows = ${records.length} exact undergraduate identities + ${exclusions.length} exclusions + 0 unresolved.`}
  await writeCatalogAudit(resolve(process.cwd(),configuration.auditPath),result)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${configuration.schoolName}: ${rows.length} = ${records.length} verified + ${exclusions.length} excluded + 0 unresolved.\n`)
}
await main()
