import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ProgramRequirementEvidence, UndergraduateProgramIdentity } from '../../src/types'
import { importRequirementReconciliation } from '../lib/requirement-reconciliation'

type Snapshot={records:UndergraduateProgramIdentity[];catalogs?:Array<{schoolId:string;status:string;verifiedCount:number}>}
const root=process.cwd(),schoolId='catalog-hong-kong-2',expectedCount=33,checkedAt='2026-07-31'
const fields:ProgramRequirementEvidence['field'][]=['academic','subject-prerequisites','language','portfolio-interview','application-rounds']
const admissionsUrl='https://www.ln.edu.hk/admissions/ug/apply-now/overseas-and-mainland-applicants-holding-international-qualifications'
const qualificationPdfUrl='https://www.ln.edu.hk/admissions/ug/f/upload/520/2576/Admission%20Information_International%20Qualifications.pdf'
const directoryUrl='https://www.ln.edu.hk/admissions/ug/programme?admissions-channel=overseas-and-mainland-applicants-holding-international-qualifications'
const hash=(value:string)=>createHash('sha1').update(value).digest('hex').slice(0,12)
const snapshot=JSON.parse(await readFile(resolve(root,'src/data/program-identities.verified.json'),'utf8')) as Snapshot
const identities=snapshot.records.filter(record=>record.schoolId===schoolId),catalog=snapshot.catalogs?.find(record=>record.schoolId===schoolId)
if(!catalog||catalog.status!=='complete'||catalog.verifiedCount!==expectedCount||identities.length!==expectedCount)throw new Error('Lingnan: complete 33-route current catalogue required.')
const directory=await readFile(resolve(root,'docs/catalog-evidence/hong-kong/lingnan/admissions/international-programmes.official.html'),'utf8')
const applicableUrls=new Set([...directory.matchAll(/<a class="programme-card__link" href="([^"]+)">/g)].map(match=>match[1]))
if(applicableUrls.size!==25)throw new Error(`Lingnan: international route denominator changed to ${applicableUrls.size}.`)

const records:ProgramRequirementEvidence[]=[]
const add=(identity:UndergraduateProgramIdentity,field:ProgramRequirementEvidence['field'],status:ProgramRequirementEvidence['status'],detail:string,rawStatement:string,sourceUrl:string,note:string,curriculum?:string)=>{const key=identity.canonicalProgramKey||identity.programUrl;records.push({id:`requirement-lingnan-${hash(key)}-${field}`,schoolId,officialName:identity.officialName,programUrl:identity.programUrl,canonicalProgramKey:key,audience:'international',field,status,academicYear:'2026 undergraduate admission cycle',detail,rawStatement,sourceUrl,sourceName:'Lingnan University official undergraduate admissions',checkedAt,accessMethod:'direct-official-page',confidence:.997,note,curriculum})}
let applicableProgramCount=0,notApplicableProgramCount=0
for(const identity of identities){
  if(!applicableUrls.has(identity.programUrl)){
    notApplicableProgramCount+=1
    add(identity,'academic','verified-not-applicable','This exact Senior Year identity is offered through the Hong Kong sub-degree applicant route and is absent from the official international-qualifications programme filter.','Official international filter: 25 programmes; this exact Hong Kong sub-degree route is not included.',directoryUrl,'One explicit international not-applicable record closes the route without fabricating four unused field slots.')
    continue
  }
  applicableProgramCount+=1
  add(identity,'academic','verified-applicable','Lingnan publishes qualification-specific minimum eligibility routes. Examples include the IB Diploma; three GCE/IAL passes excluding Chinese and English language subjects (or two AL plus two AS); US high-school graduation plus SAT 1190, ACT 24, or two AP subjects at grade 3; ATAR 80; and Canadian provincial patterns generally requiring a 70% average. Programme admission remains competitive.','Official International Qualifications pages 2-3 publish minimum thresholds by curriculum; meeting a threshold does not guarantee admission.',qualificationPdfUrl,'Applicants must use the row matching their actual curriculum. These are eligibility minima, not a universal predicted admission score.','International Qualifications')
  add(identity,'subject-prerequisites','official-not-published','The exact programme page and the current International Qualifications guide were reviewed. No single named secondary-school subject prerequisite applicable across IB, A-level, AP and other international curricula is separately published for this exact identity.','Exact programme page and International Qualifications guide reviewed; no cross-curriculum named-subject prerequisite was identified.',identity.programUrl,'The HKDSE Mathematics Level 3 condition published for Data Science is not automatically imposed on non-HKDSE curricula. No prerequisite is inferred from a programme title.')
  add(identity,'language','verified-applicable','Accepted routes include TOEFL iBT 79 in one sitting (MyBest not accepted), IELTS Academic 6.0 overall (One Skill Retake accepted), PTE Academic 62, SAT EBRW 590, ACT English and Reading 23, AP English 4, specified GCE/GCSE/IGCSE grades, and specified IB English grades including English A 4 or English B HL 4 / SL 5.','TOEFL iBT 79; IELTS Academic 6.0; PTE Academic 62; SAT EBRW 590; ACT English and Reading 23; qualification alternatives appear on pages 13-16.',qualificationPdfUrl,'The complete official table remains authoritative for test-format restrictions and curriculum alternatives.')
  add(identity,'portfolio-interview','official-not-published','The exact programme page does not publish a programme-specific portfolio, audition, interview or written-test condition for this international route. Lingnan states generally that applicants may be admitted directly or shortlisted for interview, and some programmes may require oral and/or written tests.','Exact programme page reviewed; general admission procedure says selection may include interview and, for some programmes, oral and/or written tests.',identity.programUrl,'The general possibility of assessment is retained in the note but is not misrepresented as a confirmed programme-specific requirement.')
  add(identity,'application-rounds','verified-applicable','The official 2026 non-local route opened on 9 October 2025 and publishes a Final Round deadline of 30 June 2026. Applications are processed on a rolling basis, so earlier submission is advised.','Apply Now from 9 Oct 2025; Next Key Date: 30 June 2026, Final Round Deadline (Non-local); applications processed on a rolling basis.',admissionsUrl,'Dates are recorded for the published 2026 cycle and are not rolled forward to a later intake.')
}

await importRequirementReconciliation({schoolId,records,unresolved:[],catalogProgramCount:expectedCount,applicableProgramCount,notApplicableProgramCount,requiredFields:fields,checkedAt,methodology:'Reconciled the 33 exact identities against the official 25-programme international filter. Each applicable identity receives five evidence slots from the qualification guide, exact programme page and current application route. Eight Hong Kong sub-degree Senior Year identities receive one explicit international not-applicable closure. Programme-specific selection requirements are never inferred from degree names.',note:`${records.length} evidence records close ${applicableProgramCount} applicable routes x 5 plus ${notApplicableProgramCount} not-applicable routes; 0 unresolved.`},resolve(root,'src/data/program-requirement-evidence.verified.json'))
process.stdout.write(`Lingnan: ${records.length} requirement records; ${applicableProgramCount} applicable x 5 + ${notApplicableProgramCount} not-applicable; 0 unresolved.\n`)
