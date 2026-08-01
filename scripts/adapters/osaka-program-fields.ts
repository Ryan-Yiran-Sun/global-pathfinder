import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ProgramRequirementEvidence, UndergraduateProgramIdentity } from '../../src/types'
import { currentHongKongDate } from '../lib/catalog-reconciliation'
import { importRequirementReconciliation } from '../lib/requirement-reconciliation'

type Snapshot={records:UndergraduateProgramIdentity[];catalogs?:Array<{schoolId:string;status:string;verifiedCount:number}>}
const root=process.cwd(),schoolId='catalog-japan-2',schoolName='Osaka University',expectedCount=50
const fields:ProgramRequirementEvidence['field'][]=['academic','subject-prerequisites','language','portfolio-interview','application-rounds']
const sourceUrl='https://www.osaka-u.ac.jp/ja/admissions/faculty/general/files/R9_senbatsuyoukou.pdf/@@download/file'
const checkedAt=currentHongKongDate(),academicYear='2027 admission overview published 2026-07-17'
const hash=(value:string)=>createHash('sha1').update(value).digest('hex').slice(0,12)
const foreignStudies=(name:string)=>name.startsWith('Foreign Studies — ')
const health=(name:string)=>name.startsWith('Health Sciences — ')
const scienceLife='Biological Sciences — Life Science Course'
const engineering=new Set(['Applied Natural Sciences','Applied Science and Engineering','Electronic and Information Engineering','Sustainable Energy and Environmental Engineering','Global Architecture'])
const engineeringScience=new Set(['Electronics and Materials Physics','Chemical Science and Engineering','Systems Science','Information and Computer Sciences'])
const internationalRoute=(name:string)=>foreignStudies(name)||['Humanities','Human Sciences','Law','International Public Policy','Economics and Business Administration',scienceLife,'Medicine','Dentistry','Pharmaceutical Sciences'].includes(name)||health(name)||engineering.has(name)||engineeringScience.has(name)

const main=async()=>{
  const snapshot=JSON.parse(await readFile(resolve(root,'src/data/program-identities.verified.json'),'utf8')) as Snapshot
  const identities=snapshot.records.filter(record=>record.schoolId===schoolId)
  const catalog=snapshot.catalogs?.find(record=>record.schoolId===schoolId)
  if(!catalog||catalog.status!=='complete'||catalog.verifiedCount!==expectedCount||identities.length!==expectedCount)throw new Error(`${schoolName}: complete ${expectedCount}-programme catalog required.`)
  const records:ProgramRequirementEvidence[]=[]
  const add=(identity:UndergraduateProgramIdentity,field:ProgramRequirementEvidence['field'],status:ProgramRequirementEvidence['status'],detail:string,rawStatement:string,note:string)=>{
    const key=identity.canonicalProgramKey||identity.programUrl
    records.push({id:`requirement-osaka-${hash(key)}-${field}`,schoolId,officialName:identity.officialName,programUrl:identity.programUrl,canonicalProgramKey:key,audience:'international',field,status,academicYear,detail,rawStatement,sourceUrl,sourceName:`${schoolName} official 2027 Admissions Selection Overview`,checkedAt,accessMethod:'direct-official-page',confidence:.995,note})
  }
  for(const identity of identities){
    const name=identity.officialName
    const privateInternational=internationalRoute(name)
    add(identity,'academic','verified-applicable',privateInternational
      ? 'For the 2027 privately financed international-student special admission, the applicant must not hold Japanese nationality or Japanese permanent residence, must satisfy one of the published overseas-education or international-qualification routes, and must take the EJU and any TOEFL components specified for the chosen school. Accepted qualification routes include completion or expected completion of 12 years of overseas schooling, recognized equivalency examinations or preparatory routes, and specified international qualifications including IB, Abitur, French Baccalauréat, GCE/International A Level and European Baccalaureate.'
      : 'This direction is not listed for the 2027 privately financed international-student special admission. The published general-selection route requires an accepted upper-secondary completion/equivalency basis and every Common Test subject specified by the school. A current international applicant must use an applicable published route rather than assuming the private-international route covers this direction.',
      privateInternational?'Applicants must be non-Japanese (excluding Japanese permanent residents), satisfy one of ten published qualification routes, and take the EJU/TOEFL components specified by the school.':'General-selection applicants must satisfy the published university-entry qualification and school-specific Common Test subjects; this direction is absent from the private-international list.',
      'Route eligibility is preserved. Qualification names do not by themselves establish subject scores or teaching language.')
    const subjectDetail=foreignStudies(name)
      ? 'The 2027 private-international route requires the School of Foreign Studies EJU configuration and its school examinations; the official selection table treats all 25 language majors under the same school route while applicants apply to one exact major. The overview publishes the exact EJU/TOEFL threshold table on pages 39–40 and written English, written Japanese and an oral examination on page 42; the final current applicant guide controls document-level details.'
      : name===scienceLife
        ? 'The private-international Life Science course requires the school-specified EJU science and mathematics combination, TOEFL, and Osaka examinations in Mathematics and Physics/Chemistry. The exact 2027 threshold table is published on pages 39–40 of the official overview.'
        : health(name)
          ? `The private-international ${name} route requires the school-specified EJU subjects. Nursing then uses one of Physics, Chemistry or Biology in the Osaka science examination; Radiological Technology and Medical Technology use two of those sciences. The official table and examination section control.`
          : engineering.has(name)
            ? 'The private-international School of Engineering route requires EJU Japanese, Mathematics Course 2, Physics and Chemistry, TOEFL submission, and Osaka written examinations in advanced Mathematics plus Physics and one of Chemistry/Biology. Applicants apply to the department; later-year courses cannot be selected at application.'
            : engineeringScience.has(name)
              ? 'The private-international School of Engineering Science route requires the school-specified EJU Japanese, Mathematics Course 2 and science combination, TOEFL submission, and Osaka written advanced Mathematics plus two sciences. Applicants apply to the department; later-year courses cannot be selected at application.'
              : privateInternational
                ? 'The official 2027 pages 39–40 publish the exact EJU subject combination and any TOEFL application threshold for this school. The final applicant guide controls submission mechanics; no requirement is copied from another school.'
                : 'The 2027 overview publishes school-specific Common Test and Osaka individual-test subjects for general selection, but this direction has no private-international route. The relevant school table must be used; no other faculty’s international requirements are substituted.'
    add(identity,'subject-prerequisites','verified-applicable',subjectDetail,'The 2027 overview publishes route- and school-specific EJU/Common Test, mathematics, science and written-examination combinations.','Exact school scope is retained. Engineering later-year allocations are not promoted to separate applicant choices.')
    const languageDetail=!privateInternational
      ? 'No private-international language rule applies because this direction is absent from that route. General selection includes the school’s published foreign-language/Common Test components, while the overview does not establish an English-taught degree or a universal external English-score waiver.'
      : foreignStudies(name)||health(name)||name==='Dentistry'
        ? 'The 2027 privately financed international route does not require TOEFL submission for the School of Foreign Studies, the Health Sciences majors or Dentistry. This is only a TOEFL submission exception; the route still uses Japanese/EJU and school examinations and is not evidence of English-medium delivery.'
        : 'The 2027 privately financed international route requires both direct TOEFL score delivery from ETS (DI 8404) and a printed Test Taker Score Report by the application deadline. Only Test Date Scores from tests on or after 4 January 2025 are valid; TOEFL ITP and MyBest Scores are not accepted. The school-specific minimum, including any explicit no-minimum state, is controlled by the official pages 39–40 table.'
    add(identity,'language','verified-applicable',languageDetail,privateInternational?'TOEFL score delivery rules and school exceptions are published on page 41; EJU/language thresholds are on pages 39–40.':'This direction is outside the private-international route; general-selection foreign-language requirements remain school-specific.','A TOEFL exception is not converted into English-medium teaching or a language waiver.')
    const selectionDetail=!privateInternational
      ? 'The general-selection overview publishes the school’s individual tests and any interview, essay or practical component. This direction is outside the private-international route; private-international interviews or essays are not copied into it.'
      : foreignStudies(name)
        ? 'Private-international selection combines application documents, the specified EJU results, written English and Japanese examinations, and an oral examination. The oral result can make an applicant ineligible for final consideration. The Japanese-major language-preference survey is explicitly not used to decide admission.'
        : name==='Humanities'?'Private-international selection uses a Japanese essay and oral examination in addition to application documents, EJU and TOEFL evidence.':name==='Human Sciences'?'Private-international selection uses a Japanese writing examination and an oral interview in addition to application documents, EJU and TOEFL evidence.':name==='Law'?'Private-international selection uses an essay and oral examination in addition to application documents, EJU and TOEFL evidence.':name==='Economics and Business Administration'?'Private-international selection uses Mathematics followed by an oral examination for written-test qualifiers, together with documents, EJU and TOEFL evidence.':name===scienceLife?'Private-international selection uses advanced Mathematics, Physics and Chemistry, plus an oral examination, together with documents, EJU and TOEFL evidence.':name==='Medicine'?'Private-international selection uses a scientific essay followed by two approximately 30-minute individual interviews for written-test qualifiers. A negative suitability judgment can cause rejection regardless of the written score.':health(name)?'Private-international selection uses an individual interview, English and the major-specific science examination.':name==='Dentistry'?'Private-international selection uses an oral examination, English and two selected sciences; TOEFL is not required for this school route.':name==='Pharmaceutical Sciences'?'Private-international selection uses an oral examination and two selected sciences, together with documents, EJU and TOEFL evidence.':engineering.has(name)?'Private-international selection uses advanced Mathematics, two sciences and an oral examination; Physics is compulsory and the second science is Chemistry or Biology.':engineeringScience.has(name)?'Private-international selection uses advanced Mathematics, two selected sciences and an oral examination.':'The official 2027 school table publishes the route-specific written and oral selection components.'
    add(identity,'portfolio-interview','verified-applicable',selectionDetail,'The 2027 overview page 42 publishes school-specific written, oral and interview components.','No portfolio, interview or essay is inferred from a discipline name or another faculty.')
    const roundDetail=privateInternational
      ? 'Privately financed international-student applications run from 4 January to 8 January 2027. School examinations occur on the exact February/March dates published for each school, and final results are published 9 March 2027. The detailed special-admission guide remains controlling for submission instructions.'
      : 'For general selection, web registration runs 22 January–2 February 2027, application documents are accepted 25 January–3 February, individual tests occur 25–26 February as applicable, and results are published 9 March. The detailed general-selection guide is scheduled for late November 2026; its submission instructions will control.'
    add(identity,'application-rounds','verified-applicable',roundDetail,privateInternational?'Private-international application: 4–8 January 2027; final result: 9 March 2027.':'General-selection registration/application: 22 January–3 February 2027; tests: 25–26 February; result: 9 March 2027.','Dates are taken from the current 2027 official overview and are not rolled forward from a prior cycle.')
  }
  if(records.length!==expectedCount*fields.length)throw new Error(`${schoolName}: expected ${expectedCount*fields.length} field states, found ${records.length}.`)
  await importRequirementReconciliation({schoolId,records,unresolved:[],catalogProgramCount:expectedCount,applicableProgramCount:expectedCount,notApplicableProgramCount:0,requiredFields:fields,checkedAt,methodology:'Mapped the official 2027 admissions overview to all 50 exact first-year entry directions while preserving general selection, privately financed international, returnee, comprehensive/recommendation and English-course route boundaries. The private-international list is applied only to directions explicitly named by the official overview. EJU/TOEFL, written-test, oral/interview and date evidence remains school- or route-specific; later-year Engineering allocations and the ended International Science route are excluded.',note:'All 250 exact program-field states are represented with current official 2027 evidence; 0 unresolved. A complete field ledger does not imply English-medium delivery or universal international eligibility.'},resolve(root,'src/data/program-requirement-evidence.verified.json'))
  process.stdout.write(`${schoolName}: all ${records.length} exact route-aware field states imported.\n`)
}

await main()
