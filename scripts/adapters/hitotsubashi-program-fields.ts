import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ProgramRequirementEvidence, UndergraduateProgramIdentity } from '../../src/types'
import { currentHongKongDate } from '../lib/catalog-reconciliation'
import { importRequirementReconciliation } from '../lib/requirement-reconciliation'

type Snapshot={records:UndergraduateProgramIdentity[];catalogs?:Array<{schoolId:string;status:string;verifiedCount:number}>}
const root=process.cwd(),schoolId='catalog-japan-11',schoolName='Hitotsubashi University',expectedCount=5
const fields:ProgramRequirementEvidence['field'][]=['academic','subject-prerequisites','language','portfolio-interview','application-rounds']
const overviewUrl='https://juken.hit-u.ac.jp/admission/info/guidelines/'
const selectionUrl='https://juken.hit-u.ac.jp/admission/info/guidelines/files/R9senbatsu.pdf'
const checkedAt=currentHongKongDate(),academicYear='2027 selection overview currently published; detailed route guides scheduled for September/October 2026'
const hash=(value:string)=>createHash('sha1').update(value).digest('hex').slice(0,12)
const facultyJapanese:Record<string,string>={
  'Faculty of Commerce and Management':'商学部','Faculty of Economics':'経済学部','Faculty of Law':'法学部','Faculty of Social Sciences':'社会学部','Faculty of Social Data Science':'ソーシャル・データサイエンス学部'
}

const main=async()=>{
  const snapshot=JSON.parse(await readFile(resolve(root,'src/data/program-identities.verified.json'),'utf8')) as Snapshot
  const identities=snapshot.records.filter(record=>record.schoolId===schoolId)
  const catalog=snapshot.catalogs?.find(record=>record.schoolId===schoolId)
  if(!catalog||catalog.status!=='complete'||catalog.verifiedCount!==expectedCount||identities.length!==expectedCount)throw new Error(`${schoolName}: complete ${expectedCount}-faculty catalog required.`)
  const records:ProgramRequirementEvidence[]=[]
  const add=(identity:UndergraduateProgramIdentity,field:ProgramRequirementEvidence['field'],status:ProgramRequirementEvidence['status'],detail:string,rawStatement:string,sourceUrl:string,note:string)=>{
    const key=identity.canonicalProgramKey||identity.programUrl
    records.push({id:`requirement-hitotsubashi-${hash(key)}-${field}`,schoolId,officialName:identity.officialName,programUrl:identity.programUrl,canonicalProgramKey:key,audience:'international',field,status,academicYear,detail,rawStatement,sourceUrl,sourceName:`${schoolName} official 2027 undergraduate selection publication`,checkedAt,accessMethod:'direct-official-page',confidence:status==='official-not-published'?.999:.985,note})
  }
  for(const identity of identities){
    const jp=facultyJapanese[identity.officialName]
    add(identity,'academic','verified-applicable',`The university confirms that privately financed international-student selection is available to foreign nationals who do not hold Japanese permanent residence and who completed a 12-year school-education course outside Japan. The exact qualification-document and equivalency rules for 2027 ${jp} will be controlled by the detailed route guide scheduled for late September 2026. General selection and school-recommendation routes require the university-specified Common Test subjects.`,`The admissions overview defines the private-international applicant as a foreign national without Japanese permanent residence who completed 12 years of schooling overseas; all five faculties run school-recommendation selection.`,selectionUrl,'The current official route boundary is retained; unpublished document mechanics are not inferred from 2026.')
    add(identity,'subject-prerequisites','official-not-published',`The current 2027 selection overview establishes the route and faculty denominator, but the exact EJU, Common Test, mathematics or other subject combination for ${jp} is not yet available in the detailed 2027 route guide. The university schedules the private-international and foreign-school guides for late September and the general-selection guide for late October 2026. No 2026 subject table is rolled forward.`,`2027 detailed route guides: private international and foreign-school selection scheduled for late September 2026; general selection scheduled for late October 2026.`,overviewUrl,'Official publication boundary, not a missing-data guess. This field must be refreshed when the named current-cycle guide is published.')
    add(identity,'language','official-not-published',`The university confirms that the privately financed international route evaluates language evidence, but the exact 2027 EJU Japanese and TOEFL/other external score rules for ${jp} remain pending the detailed private-international guide scheduled for late September 2026. An English faculty page or an English-taught class is not treated as English-medium degree delivery or a waiver.`,`The current page schedules the 2027 privately financed international-student application guide for late September 2026.`,overviewUrl,'No prior-cycle TOEFL/EJU score, validity window or delivery method is carried into 2027.')
    add(identity,'portfolio-interview','official-not-published',`The exact 2027 written examination, essay, document review or interview combination for ${jp} will be published in the route-specific guide. The current official overview confirms the selection routes but does not yet provide enough current-cycle detail to state a faculty-specific interview or portfolio rule.`,`The detailed 2027 selection method is to be published in the route-specific application guide.`,overviewUrl,'No interview or essay is copied from another faculty or from the completed 2026 cycle.')
    add(identity,'application-rounds','official-not-published',`The 2027 selection overview is published, but the university states that application procedures and detailed dates will appear in separate guides: school recommendation, foreign-school and privately financed international selection around late September 2026; general selection around late October 2026. Prior-cycle deadlines are not reused. General selection has a first-term route for every faculty, while the second-term route is limited to Economics and Social Data Science.`,`2027 guide publication schedule: recommendation/foreign-school/private-international in late September; general selection in late October. General selection second term is offered only by Economics and Social Data Science.`,overviewUrl,'This is a current official non-publication state with a named refresh trigger, not a fabricated deadline.')
  }
  if(records.length!==expectedCount*fields.length)throw new Error(`${schoolName}: expected ${expectedCount*fields.length} field states, found ${records.length}.`)
  await importRequirementReconciliation({schoolId,records,unresolved:[],catalogProgramCount:expectedCount,applicableProgramCount:expectedCount,notApplicableProgramCount:0,requiredFields:fields,checkedAt,methodology:'Closed all five field slots for the five exact undergraduate faculty choices using the current 2027 selection overview and official guide-publication schedule. Existing route facts are retained; subject, language, selection-method and deadline detail that the university has explicitly deferred to September/October is recorded as official-not-published. The completed 2026 guides are not rolled forward.',note:'25/25 exact faculty-field states represented; 0 unresolved. Four current-cycle detail fields remain official-not-published with an official named publication trigger, and must be refreshed after release.'},resolve(root,'src/data/program-requirement-evidence.verified.json'))
  process.stdout.write(`${schoolName}: all ${records.length} exact current-cycle field states imported.\n`)
}

await main()
