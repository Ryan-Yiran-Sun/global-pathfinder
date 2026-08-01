import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, readOfficialJsonOrEvidence, type CatalogExclusion, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

type ApiItem={id:number;name:string;is_paused:boolean;academic_field:string;level:Array<{name:string}>;topics:string[];url:string|null;course_catalog_url:string|null;credits:string|null;schools:string[];get_delivery_method_display:string|null}
type ApiResponse={meta:{total_count:number};items:ApiItem[]}

const schoolId='catalog-united-states-34'
const schoolName='Syracuse University'
const catalogUrl='https://www.syracuse.edu/academics/programs/?level=undergraduate'
const apiUrl='https://data-hub.apps.syr.edu/api/v2/academic-programs/?fields=name%2Cacademic_field%2Ctopics%2Clevel%2Cfocus_of_study%2Curl%2Ccourse_catalog_url%2Ccredits%2Cschools%2Clocation%2Cget_delivery_method_display%2Ctags&limit=600'
const apiEvidencePath=resolve(process.cwd(),'docs/catalog-evidence/next-batch/syracuse-program-api.json')
const degreePattern=/^(?:Online )?(?:B(?:\.[A-Z]+)*\.?|Bachelor)|^B\.S\.\/MPH$/i
const secureUrl=(value:string)=>value.replace(/^http:\/\//i,'https://')

export const classifySyracuseUndergraduate=(payload:ApiResponse)=>{
  if(payload.meta.total_count!==payload.items.length)throw new Error(`Syracuse: API total ${payload.meta.total_count} does not equal returned ${payload.items.length}.`)
  const undergraduate=payload.items.filter(item=>item.level.some(level=>level.name==='Undergraduate'))
  const verified=undergraduate.filter(item=>degreePattern.test(item.name)&&!item.is_paused)
  const excluded=undergraduate.filter(item=>!verified.includes(item))
  return {undergraduate,verified,excluded}
}

const main=async()=>{
  const raw=await readOfficialJsonOrEvidence(apiUrl,apiEvidencePath,process.argv.includes('--refresh'),{minLength:400_000,timeoutMs:90_000})
  const payload=JSON.parse(raw) as ApiResponse
  const {undergraduate,verified,excluded}=classifySyracuseUndergraduate(payload)
  if(payload.meta.total_count!==496||undergraduate.length!==268||verified.length!==127)throw new Error(`Syracuse: expected API/UG/active bachelor denominator 496/268/127, found ${payload.meta.total_count}/${undergraduate.length}/${verified.length}.`)
  if(verified.some(item=>!(item.course_catalog_url||item.url)))throw new Error('Syracuse: active bachelor row lacks an exact official program URL.')
  const checkedAt=currentHongKongDate()
  const records:UndergraduateProgramIdentity[]=verified.map((item,index)=>{
    const catalogCandidate=secureUrl(item.course_catalog_url||'')
    const programUrl=/\/graduate\//i.test(new URL(catalogCandidate||catalogUrl).pathname)?secureUrl(item.url!):catalogCandidate||secureUrl(item.url!)
    const officialName=`${item.academic_field}, ${item.name}`
    return {id:`program-${schoolId}-${catalogSlug(officialName)}-${String(index+1).padStart(3,'0')}`,schoolId,officialName,degreeType:item.name,subjectAreas:[...new Set([...catalogSubjectAreas(item.academic_field),...item.topics])],programUrl,sourceUrl:apiUrl,sourceName:`${schoolName} official academic programs API`,checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.99,note:`Active undergraduate bachelor identity from the complete official API denominator${item.credits?`; published credits: ${item.credits}`:''}; school: ${item.schools.join(', ')||'not published'}; delivery: ${item.get_delivery_method_display||'not published'}. Fees and application fields require separate official evidence.`,canonicalProgramKey:`${programUrl}#${catalogSlug(item.academic_field)}`,catalogAcademicYear:'Fall 2026 live directory',catalogSourceUrl:catalogUrl,campus:'Syracuse / as stated on exact page',teachingLanguage:['English'],attendanceMode:'unknown',deliveryMode:item.get_delivery_method_display==='Fully Online'?'online':'on-campus',currentStatus:'current'}
  })
  const exclusions:CatalogExclusion[]=excluded.map(item=>({officialName:`${item.academic_field}, ${item.name}`,url:secureUrl(item.course_catalog_url||item.url||catalogUrl),reason:item.is_paused?'Official directory marks the bachelor program paused and not accepting Fall 2026 applications.':degreePattern.test(item.name)?'Official paused undergraduate bachelor program.':'Official undergraduate row is a minor, associate degree, certificate, advising/exploration route or other non-bachelor credential.'}))
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['syracuse.edu','syr.edu','syr.catalog.acalog.com'],catalogAcademicYear:'Fall 2026 live directory',platform:'Official data-hub academic programs API',sourceUrls:[catalogUrl,apiUrl,...records.map(record=>record.programUrl)],checkedAt,discoveredCount:undergraduate.length,records,exclusions,unresolved:[],methodology:'Called the same public official data-hub API configured by the Syracuse program finder, asserted the complete API total, selected every row carrying the structured Undergraduate level, retained active bachelor credentials, and explicitly reconciled paused bachelor, minor, associate, certificate and advising rows as exclusions. Legacy exact catalog URLs remain on Syracuse\'s institution-managed Acalog host.',note:`${undergraduate.length} official Undergraduate rows = ${records.length} active bachelor identities + ${exclusions.length} explicit non-current/non-bachelor exclusions + 0 unresolved.`}
  await writeCatalogAudit(resolve(process.cwd(),'docs/syracuse-undergraduate-catalog-audit.json'),result)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: ${undergraduate.length} = ${records.length} verified + ${exclusions.length} excluded + 0 unresolved.\n`)
}

if(process.argv[1]?.endsWith('syracuse-undergraduate-catalog.ts'))await main()
