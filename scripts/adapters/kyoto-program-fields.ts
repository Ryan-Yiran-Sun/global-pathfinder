import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ProgramRequirementEvidence, UndergraduateProgramIdentity } from '../../src/types'
import { currentHongKongDate } from '../lib/catalog-reconciliation'
import { importRequirementReconciliation } from '../lib/requirement-reconciliation'

type Snapshot={records:UndergraduateProgramIdentity[];catalogs?:Array<{schoolId:string;status:string;verifiedCount:number}>}
const root=process.cwd(),schoolId='catalog-japan-1',schoolName='Kyoto University',expectedCount=22
const checkedAt=currentHongKongDate(),academicYear='Current official route overview checked 2026-07-30'
const fields:ProgramRequirementEvidence['field'][]=['academic','subject-prerequisites','language','portfolio-interview','application-rounds']
const applyUrl='https://www.kyoto-u.ac.jp/en/education-campus/education-and-admissions/undergraduate-degree-programs/how-to-apply'
const hash=(value:string)=>createHash('sha1').update(value).digest('hex').slice(0,12)

const main=async()=>{
  const snapshot=JSON.parse(await readFile(resolve(root,'src/data/program-identities.verified.json'),'utf8')) as Snapshot
  const identities=snapshot.records.filter(record=>record.schoolId===schoolId)
  const catalog=snapshot.catalogs?.find(record=>record.schoolId===schoolId)
  if(!catalog||catalog.status!=='complete'||catalog.verifiedCount!==expectedCount||identities.length!==expectedCount)throw new Error(`${schoolName}: complete ${expectedCount}-programme catalog required.`)
  const records:ProgramRequirementEvidence[]=[]
  const add=(identity:UndergraduateProgramIdentity,field:ProgramRequirementEvidence['field'],status:ProgramRequirementEvidence['status'],detail:string,rawStatement:string,note:string,sourceUrl=applyUrl)=>{
    const key=identity.canonicalProgramKey||identity.programUrl
    records.push({id:`requirement-kyoto-${hash(key)}-${field}`,schoolId,officialName:identity.officialName,programUrl:identity.programUrl,canonicalProgramKey:key,audience:'international',field,status,academicYear,detail,rawStatement,sourceUrl,sourceName:`${schoolName} official undergraduate application route overview`,checkedAt,accessMethod:'direct-official-page',confidence:.995,note})
  }
  for(const identity of identities){
    const engineering=['Civil, Environmental, and Resources Engineering','Architecture','Engineering Science','Electrical and Electronic Engineering','Informatics and Mathematical Science','Chemical Science and Technology'].includes(identity.officialName)
    const civil=identity.officialName==='Civil, Environmental, and Resources Engineering'
    const foreignSchoolSpecial=['Law','Economics and Management'].includes(identity.officialName)
    add(identity,'academic','verified-applicable','Kyoto University publishes two common first-year eligibility bases for faculty admission: completion (or expected completion by the end of the year before admission) of 12 years of schooling or an equivalent route designated by MEXT, or possession of a high-school-equivalent diploma recognized by MEXT, including the International Baccalaureate. Each faculty and route may impose additional requirements, and preliminary selection may occur before application.','Candidates must have completed or expect to complete 12 years of schooling or equivalent specified by MEXT, or obtained a MEXT-recognized high school equivalent diploma such as an International Baccalaureate.','This is the verified university-wide eligibility floor. It does not replace faculty-specific nationality, residence, qualification-date, grade or document conditions.')
    add(identity,'subject-prerequisites','official-not-published',engineering
      ? 'The current central page confirms a Faculty of Engineering privately financed international-applicant selection and the general-selection requirement to take both the national Common Test and a Kyoto University faculty examination, but it does not publish the exact EJU/Common Test subjects, school-course prerequisites or score thresholds for this engineering direction. The latest Faculty of Engineering guide controls.'
      : foreignSchoolSpecial
        ? 'The current central page confirms a special procedure for graduates of schools outside Japan in this faculty, but it does not publish the exact school-subject, standardized-test or score requirements for the current cycle. The latest faculty application guideline controls.'
        : 'The current central page does not publish an exact subject-prerequisite or standardized-test table for this bachelor direction. General selection uses both the national Common Test and a Kyoto University faculty examination, while AO/iUP or other routes may differ; the exact current faculty guide controls.',
      engineering?'Faculty of Engineering conducts special selection for international applicants; general selection requires the national examination and a Kyoto University Faculty examination.':foreignSchoolSpecial?'The Faculty has special admissions procedures for graduates of schools located outside Japan.':'Each Faculty has its own admission requirements; general-selection applicants take the national examination and a Kyoto University Faculty examination.',
      'A current official route exists, but no subject combination or threshold is inferred from the degree title or another faculty.')
    add(identity,'language','verified-applicable',civil
      ? 'Kyoto University states that undergraduate classes are generally taught in Japanese and Japanese proficiency is normally required, but this exact engineering direction also contains the official Undergraduate International Course Program of Civil Engineering, taught and assessed entirely in English and not requiring Japanese proficiency at admission. Route-specific English proof and later Japanese-study conditions must be checked in the current course guide.'
      : 'Kyoto University states that undergraduate classes are generally taught in Japanese and that sufficient Japanese proficiency is required for ordinary faculty admission. Kyoto iUP is a separate 4.5-year admissions/preparatory route that does not require Japanese proficiency at the outset and leads students into chosen faculty fields while they develop Japanese. The central page publishes no universal JLPT, EJU Japanese, IELTS or TOEFL minimum for this exact direction.',
      civil?'Classes are generally taught in Japanese; the Faculty of Engineering offers one undergraduate program taught and assessed entirely in English, the Undergraduate International Course Program of Civil Engineering.':'Classes are generally taught in Japanese; Kyoto iUP does not require Japanese proficiency at the outset.',
      civil?'The Japanese-taught and English-taught civil-engineering routes remain separate; no English score is invented from the English-medium statement.':'The ordinary Japanese route and Kyoto iUP route remain separate; absence of a universal score on the central page is not a waiver.')
    add(identity,'portfolio-interview','official-not-published',engineering
      ? 'The central page verifies a Faculty of Engineering special selection for privately financed international applicants, but it does not publish this direction’s current document screening, written examination, interview, practical test or portfolio components. General selection separately requires a Kyoto University faculty examination. The latest route guide controls.'
      : foreignSchoolSpecial
        ? 'The central page verifies a special overseas-school-graduate procedure for this faculty, but it does not publish the current document review, essay, interview, written test or portfolio components. The latest faculty guideline controls.'
        : 'The central page states that selection is administered by the chosen faculty and that some cases may use preliminary selection. It does not publish the exact current document review, examination, interview, practical test or portfolio components for this direction.',
      engineering?'Faculty of Engineering conducts a special selection; exact current selection components are in the faculty guide.':foreignSchoolSpecial?'Special admissions procedures exist; details are in the faculty application guideline.':'Selection is administered by the chosen program and preliminary selection may take place in some cases.',
      'No interview, essay, practical test or portfolio is copied from another route or inferred from the discipline.')
    add(identity,'application-rounds','official-not-published',engineering
      ? 'The central page confirms the Faculty of Engineering international special-selection route but does not publish its current application window, examination date and result date. The linked historical route URL is presently unavailable, so no prior-cycle dates are reused. General selection is described only as usually opening in late January with faculty examinations in late February.'
      : foreignSchoolSpecial
        ? 'The central page confirms the overseas-school-graduate special procedure but does not publish a current application window, examination date or result date for this faculty. The latest faculty application guideline must be monitored; prior-cycle dates are not rolled forward.'
        : 'The central page publishes only a general planning pattern—general-selection applications usually open in late January and Kyoto University faculty examinations take place in late February—not a current exact deadline for this direction. The latest faculty or route guide controls, and old dates are not reused.',
      engineering?'Faculty of Engineering special-selection details are delegated to the faculty; general applications usually open in late January and faculty examinations occur in late February.':foreignSchoolSpecial?'Each Faculty provides its own application guidelines for the special overseas-school-graduate procedure.':'General-selection faculty examinations take place in late February, with applications usually opening in late January.',
      'This closes the current publication-state field without presenting a planning month as an exact application deadline.')
  }
  if(records.length!==expectedCount*fields.length)throw new Error(`${schoolName}: expected ${expectedCount*fields.length} field states, found ${records.length}.`)
  await importRequirementReconciliation({schoolId,records,unresolved:[],catalogProgramCount:expectedCount,applicableProgramCount:expectedCount,notApplicableProgramCount:0,requiredFields:fields,checkedAt,methodology:'Mapped Kyoto University’s current central undergraduate eligibility and route overview to all 22 exact bachelor directions while preserving route boundaries. The Engineering privately financed international selection, Law/Economics overseas-school procedures, general selection, Kyoto iUP and the English civil-engineering course remain distinct. Exact faculty subjects, selection components and deadlines not printed on the current central page are recorded as official non-publication rather than guessed or rolled forward.',note:'All 110 exact program-field publication states are represented; 0 unresolved. A complete field ledger means every slot has a current official evidence state, not that Kyoto University publishes one universal set of faculty requirements or deadlines.'},resolve(root,'src/data/program-requirement-evidence.verified.json'))
  process.stdout.write(`${schoolName}: all ${records.length} exact route-aware field states imported.\n`)
}

await main()
