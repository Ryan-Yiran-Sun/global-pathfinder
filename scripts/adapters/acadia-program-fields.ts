import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ProgramCostEvidence, ProgramRequirementEvidence, UndergraduateProgramIdentity } from '../../src/types'
import { currentHongKongDate } from '../lib/catalog-reconciliation'
import { importCostReconciliation } from '../lib/cost-reconciliation'
import { importRequirementReconciliation } from '../lib/requirement-reconciliation'

const root=process.cwd(),schoolId='catalog-canada-24',schoolName='Acadia University',checkedAt=currentHongKongDate()
const fields:ProgramRequirementEvidence['field'][]=['academic','subject-prerequisites','language','portfolio-interview','application-rounds']
const hash=(value:string)=>createHash('sha1').update(value).digest('hex').slice(0,12)
const slug=(url:string)=>new URL(url).pathname.split('/').pop()?.replace(/\.html$/,'')||'theology'
const visible=(html:string)=>html.replace(/<script\b[\s\S]*?<\/script>/gi,' ').replace(/<style\b[\s\S]*?<\/style>/gi,' ').replace(/<svg\b[\s\S]*?<\/svg>/gi,' ').replace(/<[^>]+>/g,' ').replace(/&nbsp;|&#160;/gi,' ').replace(/&amp;|&#038;/gi,'&').replace(/&quot;/gi,'"').replace(/&#39;|&apos;/gi,"'").replace(/\s+/g,' ').trim()
const sectionByClass=(html:string,className:string)=>{
  const openings=[...html.matchAll(/<div class="([^"]*\brequirement\b[^"]*)">/gi)]
  const target=openings.find(match=>new RegExp(`(?:^|\\s)${className}(?:\\s|$)`,'i').test(match[1])&&/(?:^|\s)int(?:\s|$)/i.test(match[1]))
  if(!target||target.index===undefined)return ''
  const next=openings.find(match=>match.index!>target.index&&/(?:^|\s)int(?:\s|$)/i.test(match[1]))
  return visible(html.slice(target.index+(target[0]?.length||0),next?.index||html.length))
}
const classKey=(html:string)=>html.match(/<body[^>]*class="[^"]*\bprog-([a-z0-9]+)\b/i)?.[1]||''
const requirementKeyAliases:Record<string,string>={poli:'pols'}

export type AcadiaFieldParse={key:string;academic:string;subjects:string;selection:string;regularFee:number;educationFee:number}
export const parseAcadiaFields=(html:string):AcadiaFieldParse=>{
  const key=classKey(html),requirementKey=requirementKeyAliases[key]||key
  if(!key)throw new Error('Acadia exact program page has no program class key.')
  const requirement=sectionByClass(html,requirementKey)
  if(!requirement)throw new Error(`Acadia exact program page has no international requirement block for ${key}.`)
  const academic=requirement
  const subjectStart=requirement.search(/The following courses must be completed|Grade 12|Precalculus|Mathematics|Chemistry|Physics|Biology|English/i)
  const subjects=subjectStart>=0?requirement.slice(subjectStart):''
  const selection=/(?:audition|interview|portfolio|School of Music application|music recommendations|supplementary application)/i.test(requirement)?requirement:''
  const money=(title:string)=>{const block=html.match(new RegExp(`<h2>${title}<\\/h2>([\\s\\S]*?)(?:<\\/div>\\s*){4}`,'i'))?.[1]||'';return Number((visible(block).match(/TOTAL\s*\$([\d,]+\.\d{2})/i)?.[1]||'').replace(/,/g,''))}
  const regularFee=money('Undergraduate Full Course Load Fees for International Students'),educationFee=money('Bachelor of Education Fees for International Students')
  if(!regularFee||!educationFee)throw new Error(`Acadia ${key}: current official international fee tables were not parsed.`)
  return {key,academic,subjects,selection,regularFee,educationFee}
}

const main=async()=>{
  const snapshot=JSON.parse(await readFile(resolve(root,'src/data/program-identities.verified.json'),'utf8')) as {records:UndergraduateProgramIdentity[]}
  const identities=snapshot.records.filter(record=>record.schoolId===schoolId)
  if(identities.length!==34)throw new Error(`${schoolName}: expected 34 exact identities, found ${identities.length}.`)
  const costs:ProgramCostEvidence[]=[],requirements:ProgramRequirementEvidence[]=[]
  for(const identity of identities){
    const url=identity.programUrl,key=slug(url),isTheology=key==='theology',isNursing=key==='nursing',html=await readFile(resolve(root,'docs/catalog-evidence/canada/acadia/programs',`${key}.official.html`),'utf8')
    const parsed=isTheology||isNursing?null:parseAcadiaFields(html),routeNotComparable=/partnership|pathway/i.test(identity.degreeType),isEducation=/\bEducation\b/i.test(identity.degreeType)
    const common={schoolId,officialName:identity.officialName,programUrl:url,canonicalProgramKey:identity.canonicalProgramKey||url,audience:'international' as const,academicYear:'Current official page checked 2026-07-30',checkedAt,accessMethod:'direct-official-page' as const}
    const amount=!isTheology&&!routeNotComparable?(isEducation?parsed!.educationFee:parsed!.regularFee):undefined
    costs.push({id:`cost-acadia-${hash(url)}`,...common,status:isNursing?'not-applicable':amount?'verified-fixed':'official-not-published',currency:amount?'CAD':undefined,min:amount,max:amount,period:'year',standardStudyLoad:amount?'Typical full course load of 4–6 courses per term':undefined,feeBasis:isNursing?'The exact CBU-partner Nursing route states that international applicants are ineligible unless they hold Canadian permanent-resident status.':amount?'Exact program page current international full-course-load total, including the published mandatory fee components.':routeNotComparable?'This partnership/pathway page does not publish an exact international total attributable to the complete named route.':'The exact Acadia Divinity College program directory page does not publish a numeric Bachelor of Theology tuition amount.',rawStatement:isNursing?'CBU’s BScN program is open to Canadian Citizens and Permanent Residents of Canada only.':amount?`International full-course-load TOTAL CAD ${amount.toLocaleString('en-CA',{minimumFractionDigits:2})}.`:'Exact official route reviewed; no numeric international total attributable to the complete route is published.',sourceUrl:url,sourceName:isTheology?'Acadia Divinity College exact official program page':'Acadia exact official undergraduate program page',confidence:amount?.995:.98,nextReviewAt:'2027-03-01',note:isNursing?'International fee comparison is not applicable to this route; residency eligibility must be established first.':amount?'This is the official published full-load total, not living cost. Fewer or more courses are charged per course.':routeNotComparable?'Acadia-stage, partner-institution and post-transfer costs are not collapsed into one false program fee.':'No other Acadia program amount is substituted.'})
    const add=(field:ProgramRequirementEvidence['field'],detail:string,status:ProgramRequirementEvidence['status'],note:string)=>requirements.push({id:`requirement-acadia-${hash(url)}-${field}`,...common,field,status,curriculum:field==='academic'||field==='subject-prerequisites'?'International applicant route; exact page currently displays the international program block':undefined,detail,rawStatement:detail,sourceUrl:url,sourceName:isTheology?'Acadia Divinity College exact official program page':'Acadia exact official undergraduate program page',confidence:status==='official-not-published'?.97:.99,note})
    if(isTheology){for(const field of fields)add(field,`The exact Bachelor of Theology directory page does not publish a self-contained ${field.replaceAll('-',' ')} admission condition.`,'official-not-published','No Acadia University requirement is transferred to the separately operated Divinity College route.');continue}
    if(isNursing){add('academic','The exact partner Nursing route is unavailable to international applicants without Canadian permanent-resident status.','verified-not-applicable','One explicit not-applicable record closes this international route; the other four field slots are intentionally not fabricated.');continue}
    add('academic',parsed!.academic,parsed!.academic?'verified-applicable':'official-not-published','The exact international program block is retained without converting its curriculum-specific grades to another system.')
    add('subject-prerequisites',parsed!.subjects||'The exact international program block does not publish a separately identifiable school-subject prerequisite.',parsed!.subjects?'verified-applicable':'official-not-published','Only the selected program class block is used; requirements embedded for other programs on the same dynamic page are excluded.')
    add('language','The exact program page embeds international country/qualification guidance but does not publish a program-specific IELTS, TOEFL, Duolingo or PTE score threshold.','official-not-published','Country-specific English school-subject evidence is not misrepresented as a universal language-test threshold.')
    add('portfolio-interview',parsed!.selection||'The exact selected program requirement block does not publish a portfolio, audition, interview or supplementary selection requirement.',parsed!.selection?'verified-applicable':'official-not-published','Selection requirements from other hidden program blocks on the same page are excluded.')
    add('application-rounds','The exact selected program page does not publish a dated application round or deadline for this international route.','official-not-published','Graduate thesis deadlines and navigation labels are excluded.')
  }
  if(costs.length!==34||requirements.length!==166)throw new Error(`${schoolName}: field denominator failed.`)
  await importCostReconciliation({schoolId,records:costs,unresolved:[],catalogProgramCount:34,excludedCount:0,checkedAt,methodology:'Parsed the international fee table embedded on each exact program page. Standard and Bachelor of Education totals remain distinct; Nursing/Engineering partner pathways and the Divinity College award stay official-not-published because the page does not establish a complete-route amount.',note:'34/34 exact fee publication states closed; no partner or institutional amount substituted.'},resolve(root,'src/data/program-cost-evidence.verified.json'))
  await importRequirementReconciliation({schoolId,records:requirements,unresolved:[],catalogProgramCount:34,applicableProgramCount:33,notApplicableProgramCount:1,requiredFields:fields,checkedAt,methodology:'Selected only the CSS program-key and international-audience requirement block embedded on each exact page. Other programs’ hidden blocks, generic language navigation and unrelated deadlines are excluded. The partner Nursing route is explicitly not applicable to international applicants without Canadian permanent-resident status.',note:'33 applicable programmes/pathways × 5 fields + 1 explicitly unavailable international Nursing route = 166 evidence records; 0 unresolved.'},resolve(root,'src/data/program-requirement-evidence.verified.json'))
  process.stdout.write(`${schoolName}: 34 fee states + 166 application-field records; 0 unresolved.\n`)
}

if(process.argv[1]?.endsWith('acadia-program-fields.ts'))await main()
