import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ProgramRequirementEvidence, UndergraduateProgramIdentity } from '../../src/types'
import { importRequirementReconciliation } from '../lib/requirement-reconciliation'

type Snapshot={records:UndergraduateProgramIdentity[];catalogs?:Array<{schoolId:string;status:string;verifiedCount:number}>}
type Manifest={records:Array<{id:string;programUrl:string;evidencePath:string}>}
const root=process.cwd(),schoolId='polyu',expectedCount=103,checkedAt='2026-07-31'
const fields:ProgramRequirementEvidence['field'][]=['academic','subject-prerequisites','language','portfolio-interview','application-rounds']
const generalUrl='https://www.polyu.edu.hk/study/ug/admissions/international-other-qualifications/international-other-qualifications-general'
const englishUrl='https://www.polyu.edu.hk/study/ug/admissions/international-other-qualifications/international-other-qualifications-english'
const preferredUrl='https://www.polyu.edu.hk/study/ug/admissions/international-other-qualifications/international-other-qualifications-preferred'
const hash=(value:string)=>createHash('sha1').update(value).digest('hex').slice(0,12)
const clean=(value:string)=>value.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,' ').replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi,' ').replace(/<[^>]+>/g,' ').replace(/&nbsp;|&#160;/gi,' ').replace(/&amp;/gi,'&').replace(/&#39;|&apos;|&rsquo;|&#039;/gi,"'").replace(/&quot;/gi,'"').replace(/\s+/g,' ').trim()
const canonical=(value:string)=>value.replace(/\/$/,'').toLowerCase()
const snapshot=JSON.parse(await readFile(resolve(root,'src/data/program-identities.verified.json'),'utf8')) as Snapshot
const manifest=JSON.parse(await readFile(resolve(root,'docs/catalog-evidence/hong-kong/polyu/program-pages.official.json'),'utf8')) as Manifest
const identities=snapshot.records.filter(record=>record.schoolId===schoolId),catalog=snapshot.catalogs?.find(record=>record.schoolId===schoolId)
if(!catalog||catalog.status!=='complete'||catalog.verifiedCount!==expectedCount||identities.length!==expectedCount||manifest.records.length!==expectedCount)throw new Error('PolyU complete 103-program catalogue and page cache required.')
const pages=new Map(manifest.records.map(record=>[canonical(record.programUrl),record]))
const preferredHtml=await readFile(resolve(root,'docs/catalog-evidence/hong-kong/polyu/admissions/preferred.official.html'),'utf8')
const preferred=new Map<string,string>()
for(const match of preferredHtml.matchAll(/<p><a href="(https:\/\/www\.polyu\.edu\.hk\/study\/ug\/international\/2026\/[^"]+)"[^>]*>[\s\S]*?<\/a>[\s\S]*?<td>([\s\S]*?)<\/td>/g))preferred.set(canonical(match[1]),clean(match[2]))
if(preferred.size!==46)throw new Error(`PolyU preferred-subject denominator changed to ${preferred.size}.`)

const academicDetail='PolyU requires both its general entrance requirement and English requirement. Published non-country-specific routes include three GCE/International A-level subjects at grade B or above, or the IB Diploma. Recent successful IB applicants typically achieved 32/45 or higher; predicted IB 30+ may be considered for interview. The US route requires an 80% high-school average plus SAT 1190 or ACT 24 and two AP subjects at 3+, or five AP subjects at 3+.'
const academicRaw='GCE/IAL: grade B or above in three AL subjects. IB Diploma; recent successful applicants typically 32/45+, predicted 30+ may be considered for interview. US: 80% diploma average plus SAT 1190 or ACT 24 and two AP 3+, or five AP 3+.'
const languageDetail='PolyU accepts TOEFL iBT 80 in one sitting (Home Edition not accepted), IELTS Academic overall 6.0 in one sitting (Online, Indicator and One Skill Retake not accepted), SAT EBRW 590, ACT English and Reading 23 in one sitting, CAE 180/C1, and multiple curriculum-based alternatives including IB English grade 4.'
const languageRaw='TOEFL iBT 80; IELTS Academic 6.0; SAT EBRW 590; ACT English and Reading 23; CAE 180/C1; IB English or English Literature grade 4. Published test-format restrictions apply.'
const records:ProgramRequirementEvidence[]=[]
const add=(identity:UndergraduateProgramIdentity,field:ProgramRequirementEvidence['field'],status:ProgramRequirementEvidence['status'],detail:string,rawStatement:string,sourceUrl:string,note:string,curriculum?:string)=>{const key=identity.canonicalProgramKey||identity.programUrl;records.push({id:`requirement-polyu-${hash(key)}-${field}`,schoolId,officialName:identity.officialName,programUrl:identity.programUrl,canonicalProgramKey:key,audience:'international',field,status,academicYear:'September 2026 entry',detail,rawStatement,sourceUrl,sourceName:'PolyU official undergraduate admissions',checkedAt,accessMethod:'direct-official-page',confidence:.998,note,curriculum})}

let applicableProgramCount=0,notApplicableProgramCount=0
for(const identity of identities){
  const item=pages.get(canonical(identity.programUrl));if(!item)throw new Error(`PolyU cached page missing: ${identity.programUrl}`)
  const html=await readFile(resolve(root,item.evidencePath),'utf8')
  if(identity.programUrl.includes('/non-jupas-adhd-grad/')){
    notApplicableProgramCount+=1
    add(identity,'academic','verified-not-applicable','This exact advanced-standing route is published under Non-JUPAS Local Senior Year Admissions only and is not available through International / Other Qualifications.','Applicant route on exact page: Non-JUPAS Local Senior Year Admissions.',identity.programUrl,'One explicit international not-applicable record closes this route without fabricating four unused international fields.')
    continue
  }
  applicableProgramCount+=1
  const pref=preferred.get(canonical(identity.programUrl));if(pref===undefined)throw new Error(`PolyU preferred subject missing: ${identity.programUrl}`)
  const start=html.indexOf('<div class="ac" data-admission-type="prog_detail_international">'),next=start<0?-1:html.indexOf('<div class="ac" data-admission-type=',start+20),block=start<0?'':html.slice(start,next<0?html.length:next),selection=clean(block)
  const deadlineBlock=html.match(/<div class="non-local">\s*<div class="non-local">International \/ Other Qualification<\/div>\s*<div class="deadline">([\s\S]*?)<\/div>/i)
  const deadline=clean(deadlineBlock?.[1]||'')
  if(!/^2026-\d{2}-\d{2}$/.test(deadline))throw new Error(`PolyU international deadline missing: ${identity.programUrl}`)
  add(identity,'academic','verified-applicable',academicDetail,academicRaw,generalUrl,'Eligibility examples are not presented as guaranteed admission scores; applicants must use their country/qualification row.','International / Other Qualifications')
  const noPreferred=/^no preferred subjects/i.test(pref)
  add(identity,'subject-prerequisites',noPreferred?'verified-not-applicable':'verified-applicable',noPreferred?'The official 2026 programme table states that this exact programme has no preferred secondary-school subjects.':`${pref} This is a published preference, not an absolute prerequisite unless the programme explicitly states otherwise.`,pref,preferredUrl,'Programme URL was matched directly in PolyU’s complete 46-programme preferred-subject table; preference is not mislabeled as mandatory.')
  add(identity,'language','verified-applicable',languageDetail,languageRaw,englishUrl,'The shared minimum applies unless an exact programme publishes a stricter condition; no teaching-language statement is used as an admissions threshold.')
  if(/Interview Arrangement|portfolio/i.test(block))add(identity,'portfolio-interview','verified-applicable',selection,selection,identity.programUrl,'Extracted only from the exact page’s International / Other Qualification accordion. Conditional invitations, required portfolios and interview modes remain in the official wording.')
  else add(identity,'portfolio-interview','official-not-published','The exact International / Other Qualification accordion was reviewed and does not publish a programme-specific interview, portfolio or audition arrangement.','Exact international applicant accordion reviewed; no programme-specific interview/portfolio arrangement published.',identity.programUrl,'Local-route selection requirements elsewhere on the page are not imported into the international route.')
  add(identity,'application-rounds','verified-applicable',`The exact programme page publishes ${deadline} as the Application Deadline for International / Other Qualification applicants.`,deadline,identity.programUrl,'Exact programme deadline; local Non-JUPAS and Mainland Gaokao dates on the same page are kept separate.')
}

await importRequirementReconciliation({schoolId,records,unresolved:[],catalogProgramCount:expectedCount,applicableProgramCount,notApplicableProgramCount,requiredFields:fields,checkedAt,methodology:'Reconciled all 103 exact identities by applicant route. Forty-six international programme pages receive five fields from the complete official qualification, English, preferred-subject and exact programme evidence; 57 local-only Senior Year identities receive explicit international not-applicable closure. Interview and portfolio evidence is parsed only from each page’s International / Other Qualification accordion.',note:`${records.length} records = ${applicableProgramCount} international routes x 5 + ${notApplicableProgramCount} local-only not-applicable routes; 0 unresolved.`},resolve(root,'src/data/program-requirement-evidence.verified.json'))
process.stdout.write(`PolyU: ${records.length} requirement records; ${applicableProgramCount} international x 5 + ${notApplicableProgramCount} not-applicable; 0 unresolved.\n`)
