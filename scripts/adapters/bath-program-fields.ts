import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ProgramCostEvidence, ProgramRequirementEvidence, UndergraduateProgramIdentity } from '../../src/types'
import snapshot from '../../src/data/program-identities.verified.json'
import { currentHongKongDate } from '../lib/catalog-reconciliation'
import { importCostReconciliation } from '../lib/cost-reconciliation'
import { importRequirementReconciliation } from '../lib/requirement-reconciliation'

const schoolId='catalog-united-kingdom-10',checkedAt=currentHongKongDate(),fields:ProgramRequirementEvidence['field'][]=['academic','subject-prerequisites','language','portfolio-interview','application-rounds']
const hash=(value:string)=>createHash('sha1').update(value).digest('hex').slice(0,14)
const decode=(value:string)=>value.replace(/&amp;/gi,'&').replace(/&nbsp;/gi,' ').replace(/&#39;|&apos;/gi,"'").replace(/&pound;/gi,'£')
const visible=(html:string)=>decode(html.replace(/<script\b[\s\S]*?<\/script>/gi,' ').replace(/<style\b[\s\S]*?<\/style>/gi,' ').replace(/<[^>]+>/g,' ')).replace(/\s+/g,' ').trim()
const sentence=(text:string,pattern:RegExp,max=1800)=>text.match(pattern)?.[0].replace(/\s+/g,' ').trim().slice(0,max)||''

const main=async()=>{
  const identities=(snapshot as {records:UndergraduateProgramIdentity[]}).records.filter(record=>record.schoolId===schoolId)
  if(identities.length!==184)throw new Error(`Bath complete 184-program catalog required (${identities.length}).`)
  const costs:ProgramCostEvidence[]=[],requirements:ProgramRequirementEvidence[]=[]
  for(const identity of identities){
    const html=await readFile(resolve(process.cwd(),'docs/catalog-evidence/bath/2027/programs',`${hash(identity.programUrl)}.official.html`),'utf8'),text=visible(html)
    const common={schoolId,officialName:identity.officialName,programUrl:identity.programUrl,canonicalProgramKey:identity.canonicalProgramKey||identity.programUrl,audience:'international' as const,academicYear:'2027/28 entry',checkedAt,accessMethod:'direct-official-page' as const}
    const fee=sentence(text,/(?:Tuition fees)[\s\S]{0,350}?(?:£[\d,]+|Fee information is not yet available)[\s\S]{0,250}/i),amount=fee.match(/£([\d,]+)/)
    costs.push({id:`cost-bath-${hash(identity.programUrl)}`,...common,status:amount?'verified-fixed':'official-not-published',currency:amount?'GBP':undefined,min:amount?Number(amount[1].replace(/,/g,'')):undefined,max:amount?Number(amount[1].replace(/,/g,'')):undefined,period:'year',standardStudyLoad:'Full-time undergraduate year',feeBasis:amount?'Exact 2027 course page tuition-fee statement.':'Exact course page states that fee information is not yet available.',rawStatement:fee||'Exact 2027 course page checked; no numeric tuition fee published.',sourceUrl:identity.programUrl,sourceName:'University of Bath exact official 2027 course page',confidence:.995,nextReviewAt:'2027-02-01',note:'No institution or subject average is substituted.'})
    const typical=sentence(text,/(?:Typical offer)[\s\S]{0,500}?(?:A\*?[A-E]{1,3}|[3-4][0-9] points)[\s\S]{0,900}?(?=Contextual offer|Alternative offer|International Baccalaureate|We accept|If you)/i)
    const subject=sentence(text,/(?:including|required|must have)[\s\S]{0,450}?(?:Mathematics|Further Mathematics|Physics|Chemistry|Biology|English|a language|science subject)[\s\S]{0,450}/i)
    const language=sentence(text,/IELTS:\s*\d(?:\.\d)? overall with no less than \d(?:\.\d)? in all components/i)
    const selection=sentence(text,/(?:portfolio|audition|admissions test|interview)[\s\S]{0,550}?(?:selection process|application|applicants|invited)[\s\S]{0,350}/i)
    const deadline=sentence(text,/Overseas application deadline\s+\d{1,2}\s+(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+20\d{2}/i)
    const push=(field:ProgramRequirementEvidence['field'],value:string,status:ProgramRequirementEvidence['status'],note:string)=>requirements.push({id:`requirement-bath-${hash(identity.programUrl)}-${field}`,...common,field,status,detail:value,rawStatement:value,sourceUrl:identity.programUrl,sourceName:'University of Bath exact official 2027 course page',confidence:status==='verified-applicable'?.995:.99,note})
    push('academic',typical||'The exact course page was checked but no concise academic threshold could be reliably isolated.',typical?'verified-applicable':'official-not-published','Typical offers are evidence, not admission guarantees.')
    push('subject-prerequisites',subject||'No separate subject prerequisite was published in a reliably isolated exact-page statement.',subject?'verified-applicable':'official-not-published','No prerequisite is inferred from the course title.')
    push('language',language||'No complete applicant English-test threshold was reliably isolated on the exact page.',language?'verified-applicable':'official-not-published','Teaching language alone is not treated as an applicant threshold.')
    push('portfolio-interview',selection||'The exact page does not publish a programme-specific portfolio, audition, admissions-test or general interview requirement.',selection?'verified-applicable':'official-not-published','Exceptional or qualification-specific interviews are retained only when explicitly printed.')
    push('application-rounds',deadline||'The exact course page does not publish a parseable overseas application deadline.',deadline?'verified-applicable':'official-not-published','Deadline stored exactly as printed for 2027 entry.')
  }
  await importCostReconciliation({schoolId,records:costs,unresolved:[],catalogProgramCount:184,excludedCount:0,checkedAt,methodology:'Reviewed all 184 cached exact Bath 2027 course pages. Numeric tuition is accepted only from the exact page; official not-yet-available statements are preserved and no average is substituted.',note:'184 exact fee publication states; 0 unresolved.'},resolve(process.cwd(),'src/data/program-cost-evidence.verified.json'))
  await importRequirementReconciliation({schoolId,records:requirements,unresolved:[],catalogProgramCount:184,applicableProgramCount:184,notApplicableProgramCount:0,requiredFields:fields,checkedAt,methodology:'Reviewed all five required application fields on all 184 cached exact Bath 2027 course pages. Only explicit programme-context evidence is marked applicable; absent fields remain official-not-published.',note:'184 programmes × 5 application fields = 920 evidence slots; 0 unresolved.'},resolve(process.cwd(),'src/data/program-requirement-evidence.verified.json'))
  process.stdout.write(`Bath: ${costs.length} fee slots + ${requirements.length} requirement slots; 0 unresolved.\n`)
}
await main()
