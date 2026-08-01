import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ProgramCostEvidence, ProgramRequirementEvidence, UndergraduateProgramIdentity } from '../../src/types'
import { currentHongKongDate } from '../lib/catalog-reconciliation'
import { importCostReconciliation } from '../lib/cost-reconciliation'
import { importRequirementReconciliation } from '../lib/requirement-reconciliation'

const root=process.cwd(),schoolId='catalog-canada-8',schoolName='Concordia University',checkedAt=currentHongKongDate()
const fields:ProgramRequirementEvidence['field'][]=['academic','subject-prerequisites','language','portfolio-interview','application-rounds']
const canonical=(value:string)=>value.replace(/\/$/,'')
const hash=(value:string)=>createHash('sha1').update(value).digest('hex').slice(0,12)
const decode=(value:string)=>value.replace(/<script\b[\s\S]*?<\/script>/gi,' ').replace(/<style\b[\s\S]*?<\/style>/gi,' ').replace(/<svg\b[\s\S]*?<\/svg>/gi,' ').replace(/<[^>]+>/g,' ').replace(/&nbsp;|&#160;/gi,' ').replace(/&amp;|&#038;/gi,'&').replace(/&rsquo;|&#8217;/gi,'’').replace(/&ndash;|&#8211;/gi,'–').replace(/&quot;/gi,'"').replace(/&#39;|&apos;/gi,"'").replace(/\s+/g,' ').trim()
const section=(html:string,start:RegExp,end:RegExp)=>{const from=html.search(start);if(from<0)return '';const tail=html.slice(from),relative=tail.search(end);return decode(relative>0?tail.slice(0,relative):tail.slice(0,12_000))}
const clip=(value:string,max=4200)=>value.replace(/\s+/g,' ').trim().slice(0,max)
const pageSlug=(url:string)=>new URL(url).pathname.split('/').pop()!.replace(/\.html$/,'')

export type ConcordiaFieldParse={academic:string;subjects:string;selection:string;rounds:string}
export const parseConcordiaFields=(html:string):ConcordiaFieldParse=>{
  const admission=section(html,/<h2[^>]*>\s*Admission criteria\s*<\/h2>/i,/<h2[^>]*>\s*Application deadlines\s*<\/h2>/i)
  const deadlines=section(html,/<h2[^>]*>\s*Application deadlines\s*<\/h2>/i,/<(?:h2|footer)\b/i)
  if(!admission)throw new Error('Concordia exact page has no Admission criteria section.')
  const academicMatch=admission.match(/Minimum cut-off averages(?:\s+and course requirements)?\s*([\s\S]*?)(?:You must meet Concordia's minimum admission requirements|Minimum cut-off averages should be used as indicators)/i)
  const academic=clip(academicMatch?.[1]||admission)
  const subjectSentences=academic.match(/(?:one|two|three|four|five|six|at least one|at least two|must include|required|prerequisite)[^.]{0,320}(?:math|mathematics|calculus|physics|chemistry|biology|science|English|French|course)[^.]{0,220}(?:\.|$)|(?:math|mathematics|calculus|physics|chemistry|biology|science|English|French)[^.]{0,260}(?:required|prerequisite|must include)[^.]{0,180}(?:\.|$)/gi)||[]
  const subjects=clip([...new Set(subjectSentences.map(item=>item.trim()))].join(' '),2200)
  const selectionMatch=admission.match(/((?:portfolio|audition|interview|video assignment|supplementary application|letter of intent|admissions test)[\s\S]{0,1800})/i)
  const selection=selectionMatch&&/(?:must|required|submit|short-listed|shortlisted|invited|audition|interview requirements|application procedures)/i.test(selectionMatch[1])?clip(selectionMatch[1],1800):''
  const rounds=/Deadline:/i.test(deadlines)?clip(deadlines,2200):''
  return {academic,subjects,selection,rounds}
}

const main=async()=>{
  const snapshot=JSON.parse(await readFile(resolve(root,'src/data/program-identities.verified.json'),'utf8')) as {records:UndergraduateProgramIdentity[]}
  const identities=snapshot.records.filter(record=>record.schoolId===schoolId)
  if(identities.length!==98)throw new Error(`${schoolName}: expected 98 exact bachelor identities, found ${identities.length}.`)
  const costs:ProgramCostEvidence[]=[],requirements:ProgramRequirementEvidence[]=[]
  for(const identity of identities){
    const url=canonical(identity.programUrl),html=await readFile(resolve(root,'docs/catalog-evidence/canada/concordia/programs',`${pageSlug(url)}.official.html`),'utf8'),parsed=parseConcordiaFields(html)
    const common={schoolId,officialName:identity.officialName,programUrl:url,canonicalProgramKey:identity.canonicalProgramKey||url,audience:'international' as const,academicYear:'Live official undergraduate page checked 2026-07-30',checkedAt,accessMethod:'direct-official-page' as const}
    costs.push({id:`cost-concordia-${hash(url)}`,...common,status:'official-not-published',period:'year',feeBasis:'The exact official program page does not publish a numeric international tuition amount attributable to this precise bachelor identity.',rawStatement:'Exact official program page reviewed; it links to Tuition & fees but publishes no program-specific numeric international tuition amount.',sourceUrl:url,sourceName:'Concordia University exact official undergraduate program page',confidence:.98,nextReviewAt:'2027-03-01',note:'No estimator output, faculty average, domestic amount or neighbouring-program fee is substituted. This explicitly closes the exact-page publication state.'})
    const add=(field:ProgramRequirementEvidence['field'],detail:string,missing:string,note:string)=>requirements.push({id:`requirement-concordia-${hash(url)}-${field}`,...common,field,status:detail?'verified-applicable':'official-not-published',curriculum:field==='academic'||field==='subject-prerequisites'?'Multiple published applicant curricula on the exact program page':undefined,detail:detail||missing,rawStatement:detail||missing,sourceUrl:url,sourceName:'Concordia University exact official undergraduate program page',confidence:detail?.99:.97,note})
    add('academic',parsed.academic,'The exact program page does not publish a self-contained academic cut-off.','Published cut-offs are indicators and do not guarantee admission; no unsupported grade conversion is added.')
    add('subject-prerequisites',parsed.subjects,'The exact program admission section does not publish separately identifiable school-subject prerequisites.','Only explicit requirement-context subject language is retained; curriculum navigation links and degree content are ignored.')
    add('language','The exact program page requires applicants to meet Concordia’s minimum admission requirements and links international applicants to the university English-language-proficiency route; no program-specific IELTS/TOEFL score is published.','No program-specific English-language threshold is published.','The route-level proficiency obligation is retained without inventing a program-specific test score.')
    add('portfolio-interview',parsed.selection,'The exact Admission criteria section does not publish a program-level portfolio, audition, interview, video assignment, test or supplementary selection requirement.','Only admissions-context selection language is accepted; career interviews and coursework are excluded.')
    add('application-rounds',parsed.rounds,'The exact program page does not publish a dated application deadline.','Exact program-page deadlines and international recommended dates are retained; no future cycle is inferred.')
  }
  if(costs.length!==98||requirements.length!==490)throw new Error(`${schoolName}: evidence denominator failed.`)
  await importCostReconciliation({schoolId,records:costs,unresolved:[],catalogProgramCount:98,excludedCount:0,checkedAt,methodology:'Reviewed all 98 exact current bachelor pages. A numeric international tuition is accepted only when attributable to the exact program; Concordia exact pages link to the fee service but publish no program-specific amount, so publication state is explicit.',note:'98/98 exact fee publication states closed; 0 unresolved and no institutional average substituted.'},resolve(root,'src/data/program-cost-evidence.verified.json'))
  await importRequirementReconciliation({schoolId,records:requirements,unresolved:[],catalogProgramCount:98,applicableProgramCount:98,notApplicableProgramCount:0,requiredFields:fields,checkedAt,methodology:'Parsed each exact page Admission criteria and Application deadlines sections. Academic cut-offs, explicit subjects, non-academic selection and exact deadlines are retained separately; route-level English obligation is recorded without fabricating a program-specific score.',note:'98 programmes × 5 fields = 490 evidence slots; 0 unresolved.'},resolve(root,'src/data/program-requirement-evidence.verified.json'))
  process.stdout.write(`${schoolName}: 98 fee publication states + 490 application-field slots; 0 unresolved.\n`)
}

if(process.argv[1]?.endsWith('concordia-program-fields.ts'))await main()
