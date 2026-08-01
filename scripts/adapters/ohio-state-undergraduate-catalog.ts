import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { catalogSlug,catalogSubjectAreas,currentHongKongDate,importCatalogReconciliation,type CatalogExclusion,type CatalogReconciliation,writeCatalogAudit } from '../lib/catalog-reconciliation'

const schoolId='catalog-united-states-23'
const schoolName='Ohio State University'
const catalogUrl='https://undergrad.osu.edu/majors-and-academics/majors'
const evidencePath=resolve(process.cwd(),'docs/catalog-evidence/ohio-state/all-majors-preview.official.json')
const auditPath=resolve(process.cwd(),'docs/ohio-state-undergraduate-catalog-audit.json')
const expectedCount=197
type Row={Id:number;Name:string;Preview:string;Degree:string|null;Campus:string;School:string;ProgramType:string;Degrees:string[];Campuses:string[]}
type Evidence={checkedAt:string;directoryUrl:string;apiPath:string;discoveredCount:number;rows:Row[]}

const retainedBlank=new Map<number,string>([[18,'BAE'],[136,'Bachelor degree'],[247,'BSBA'],[274,'1+3 bachelor pathway']])
const exclusion=(row:Row)=>{
  const degree=(row.Degree||'').trim()
  if(['AAS','AS'].includes(degree))return `Official directory classifies the route as the ${degree} associate degree, outside bachelor scope.`
  if(/University Exploration|Exploring|Undecided/i.test(row.Name))return 'Official detail identifies an exploration or undecided entry pathway rather than a completed bachelor major identity.'
  if(/^Pre-/i.test(row.Name))return 'Official detail identifies a pre-professional academic interest, not a bachelor major.'
  if(['Occupational Therapy','Physical Therapy'].includes(row.Name))return 'Official detail describes a post-baccalaureate professional doctorate requiring a bachelor degree, outside undergraduate bachelor scope.'
  if(row.Id===371)return 'Official detail identifies an ATI associate-degree/certificate 1+3 route; the exact page does not establish a distinct bachelor identity.'
  return ''
}

const main=async()=>{
  const evidence=JSON.parse(await readFile(evidencePath,'utf8')) as Evidence
  if(evidence.directoryUrl!==catalogUrl||evidence.discoveredCount!==expectedCount||evidence.rows.length!==expectedCount)throw new Error(`${schoolName}: expected ${expectedCount} official major rows.`)
  if(new Set(evidence.rows.map(row=>row.Id)).size!==expectedCount)throw new Error(`${schoolName}: official major IDs are not unique.`)
  const checkedAt=currentHongKongDate(),records:UndergraduateProgramIdentity[]=[],exclusions:CatalogExclusion[]=[]
  for(const row of evidence.rows){
    const programUrl=`https://undergrad.osu.edu/majors-and-academics/majors/detail/${row.Id}`
    const reason=exclusion(row)
    if(reason){exclusions.push({officialName:row.Name.trim(),url:programUrl,reason});continue}
    const degree=(row.Degree||'').trim()||retainedBlank.get(row.Id)
    if(!degree)throw new Error(`${schoolName}: unclassified blank-degree row ${row.Id} ${row.Name}.`)
    records.push({id:`program-${schoolId}-${catalogSlug(row.Name)}-${row.Id}`,schoolId,officialName:row.Name.trim(),degreeType:degree,subjectAreas:catalogSubjectAreas(row.Name),programUrl,sourceUrl:catalogUrl,sourceName:'Ohio State Undergraduate Admissions official Majors and degrees API',checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.997,note:`Exact current undergraduate identity retained from the complete official admissions API. Published campus: ${row.Campus.trim()}; academic unit: ${row.School.trim()}. Blank API degree labels are retained only for four exact pages whose official text confirms a bachelor or bachelor-completion route.`,canonicalProgramKey:programUrl,catalogAcademicYear:`Live official admissions directory checked ${checkedAt}`,catalogSourceUrl:catalogUrl,campus:row.Campus.trim(),teachingLanguage:['English'],attendanceMode:'full-time',deliveryMode:'on-campus',currentStatus:'current'})
  }
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['undergrad.osu.edu'],catalogAcademicYear:`Live official admissions directory checked ${checkedAt}`,platform:'Ohio State official complete Majors and degrees JSON API',sourceUrls:[catalogUrl,...evidence.rows.map(row=>`https://undergrad.osu.edu/majors-and-academics/majors/detail/${row.Id}`)],checkedAt,discoveredCount:expectedCount,records,exclusions,unresolved:[],methodology:'Captured the complete official majors API response used by the admissions directory, asserted 197 unique numeric identities, retained explicit bachelor awards and four blank-label pages independently confirmed by exact official detail text, and explicitly excluded associate awards, exploration/undecided routes, pre-professional interests and post-baccalaureate professional doctorates.',note:`${expectedCount} official directory rows = ${records.length} verified bachelor or bachelor-completion identities + ${exclusions.length} explicit exclusions + 0 unresolved.`}
  await writeCatalogAudit(auditPath,result);if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result);process.stdout.write(`${schoolName}: ${expectedCount} = ${records.length} verified + ${exclusions.length} excluded + 0 unresolved.\n`)
}
await main()
