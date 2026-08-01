import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ProgramRequirementEvidence, UndergraduateProgramIdentity } from '../../src/types'
import { currentHongKongDate } from '../lib/catalog-reconciliation'
import { importRequirementReconciliation } from '../lib/requirement-reconciliation'

type Snapshot={records:UndergraduateProgramIdentity[];catalogs?:Array<{schoolId:string;status:string;verifiedCount:number}>}
const root=process.cwd(),schoolId='catalog-japan-27',schoolName='Doshisha University',expectedCount=34,checkedAt=currentHongKongDate()
const fields:ProgramRequirementEvidence['field'][]=['academic','subject-prerequisites','language','portfolio-interview','application-rounds']
const routeUrl='https://www.doshisha.ac.jp/files/nyugk/page/p2_2027.pdf'
const admissionsUrl='https://www.doshisha.ac.jp/admissions_undergrad/exam_enrollment/index.html'
const academicYear='2027 entrance-examination route matrix published; detailed 2027 application guide not yet published on the official undergraduate admissions site as of 2026-07-30'
const hash=(value:string)=>createHash('sha1').update(value).digest('hex').slice(0,12)

const main=async()=>{
  const snapshot=JSON.parse(await readFile(resolve(root,'src/data/program-identities.verified.json'),'utf8')) as Snapshot
  const identities=snapshot.records.filter(record=>record.schoolId===schoolId),catalog=snapshot.catalogs?.find(record=>record.schoolId===schoolId)
  if(!catalog||catalog.status!=='complete'||catalog.verifiedCount!==expectedCount||identities.length!==expectedCount)throw new Error(`${schoolName}: complete ${expectedCount}-department catalog required.`)
  const records:ProgramRequirementEvidence[]=[]
  const add=(identity:UndergraduateProgramIdentity,field:ProgramRequirementEvidence['field'],detail:string,rawStatement:string,note:string,sourceUrl=routeUrl)=>{
    const key=identity.canonicalProgramKey||identity.programUrl
    records.push({id:`requirement-doshisha-${hash(key)}-${field}`,schoolId,officialName:identity.officialName,programUrl:identity.programUrl,canonicalProgramKey:key,audience:'international',field,status:'official-not-published',academicYear,detail,rawStatement,sourceUrl,sourceName:'Doshisha University official 2027 undergraduate entrance-examination type and capacity publication',checkedAt,accessMethod:'direct-official-page',confidence:.998,note})
  }
  for(const identity of identities){
    const exact=`The official 2027 entrance-examination type and capacity matrix lists ${identity.officialName} as an exact first-year department row.`
    add(identity,'academic',`${exact} The university has not yet published the detailed 2027 undergraduate application guide on the current admissions download page, so the exact international applicant credential, foreign-school equivalency, nationality/residence and document rules cannot yet be stated from the 2027 cycle. The completed 2026 guide is not rolled forward.`,`2027年度 入学試験の種類および入学定員: ${identity.officialName}. Detailed 2027 qualification wording is not present in the route matrix.`, 'The route and department denominator are current-cycle facts; this field is an official non-publication state for detailed 2027 eligibility, not a claim that the department is unavailable to international applicants.')
    add(identity,'subject-prerequisites',`${exact} The route matrix does not publish the exact 2027 examination subjects, Common Test combinations, scoring weights or course-system prerequisites for this department. Those must be transcribed from the detailed 2027 route guide after publication; no subject table is copied from 2026 or from another department.`,`The official 2027 matrix identifies available examination categories by department but does not contain the detailed subject and scoring table.`, 'A route marker is not converted into a subject prerequisite. Refresh when the detailed 2027 guide replaces the 2026 guide on the official admissions download page.')
    add(identity,'language',`${exact} No applicant Japanese/English test, score, component, validity period or score-delivery rule is published in the 2027 route matrix. Japanese-language delivery, an English faculty page, or an overseas-school route is not treated as an applicant language threshold or waiver.`,`The 2027 route-and-capacity matrix contains no language-test threshold table for ${identity.officialName}.`, 'No EJU Japanese, TOEFL, IELTS or other score is inferred from an older cycle or a university-wide assumption.')
    add(identity,'portfolio-interview',`${exact} The matrix identifies examination categories but does not publish the department-specific 2027 document review, essay, written test, practical test, portfolio, oral examination or interview components. A selection method will only become verified-applicable after the detailed current-cycle guide or an exact faculty notice states it.`,`The official 2027 route matrix does not provide the detailed selection components for ${identity.officialName}.`, 'The department name and discipline are not used to invent a portfolio, practical examination or interview.')
    add(identity,'application-rounds',`${exact} The current official admissions page links the 2027 route-and-capacity matrix, while its downloadable detailed undergraduate application guide is still labelled 2026. Therefore the exact 2027 opening date, submission window, document-arrival rule, examination date, result date and enrollment deadline are not yet published in the controlling detailed guide. No 2026 date is reused.`,`The official admissions page publishes “2027年度 入学試験の種類および入学定員” and separately continues to list “2026年度入試要項” as the detailed guide.`, 'The 2027 route matrix publication date is not an application deadline. Monitor the official admissions download page and replace this state when the detailed 2027 guide appears.',admissionsUrl)
  }
  if(records.length!==expectedCount*fields.length)throw new Error(`${schoolName}: expected ${expectedCount*fields.length} field states, found ${records.length}.`)
  await importRequirementReconciliation({schoolId,records,unresolved:[],catalogProgramCount:expectedCount,applicableProgramCount:expectedCount,notApplicableProgramCount:0,requiredFields:fields,checkedAt,methodology:'Represented all five required application-field slots for all 34 exact first-year department identities using the official 2027 route-and-capacity matrix and the current admissions publication state. The current-cycle department denominator and route publication are verified. Detailed eligibility, subject, language, selection-method and deadline fields remain official-not-published because the official download page still exposes the completed 2026 detailed guide; no old date or threshold is rolled forward.',note:'170/170 exact department-field publication states represented; 0 unresolved. These are explicit current-cycle non-publication states, with the official detailed-guide page as the refresh trigger, rather than fabricated 2027 thresholds.'},resolve(root,'src/data/program-requirement-evidence.verified.json'))
  process.stdout.write(`${schoolName}: all ${records.length} exact 2027 application-field publication states imported.\n`)
}
await main()
