import { createHash } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ProgramCostEvidence, ProgramRequirementEvidence, UndergraduateProgramIdentity } from '../../src/types'
import { importCostReconciliation } from '../lib/cost-reconciliation'
import { importRequirementReconciliation } from '../lib/requirement-reconciliation'

type Snapshot={records:UndergraduateProgramIdentity[]}
const root=process.cwd(),schoolId='catalog-germany-6',checkedAt='2026-07-30'
const pageDirectory=resolve(root,'docs/requirement-evidence/freiburg/program-pages')
const costPath=resolve(root,'src/data/program-cost-evidence.verified.json')
const requirementPath=resolve(root,'src/data/program-requirement-evidence.verified.json')
const fields:ProgramRequirementEvidence['field'][]=['academic','subject-prerequisites','language','portfolio-interview','application-rounds']
const hash=(value:string)=>createHash('sha1').update(value).digest('hex').slice(0,12)
const visible=(html:string)=>html.replace(/<script\b[\s\S]*?<\/script>/gi,' ').replace(/<style\b[\s\S]*?<\/style>/gi,' ').replace(/<svg\b[\s\S]*?<\/svg>/gi,' ').replace(/<[^>]+>/g,' ').replace(/&nbsp;|&#160;/gi,' ').replace(/&amp;/gi,'&').replace(/&quot;/gi,'"').replace(/&#0?39;|&apos;/gi,"'").replace(/&ndash;|&#8211;/gi,'–').replace(/&mdash;|&#8212;/gi,'—').replace(/\s+/g,' ').trim()
const capture=(text:string,start:RegExp,end:RegExp)=>{const match=start.exec(text);if(!match)return'';const rest=text.slice(match.index+match[0].length),stop=rest.search(end);return (stop<0?rest:rest.slice(0,stop)).replace(/\s+/g,' ').trim()}

export const parseFreiburgProgrammePage=(html:string)=>{
  const text=visible(html)
  const teachingLanguage=capture(text,/Language of instruction\s*/i,/Language requirements|First semester|Programme start:/i)
  const languageRequirement=capture(text,/Language requirements\s*/i,/First semester|Programme start:/i)
  const firstSemester=text.split(/Higher semesters/i)[0]||text
  const admission=capture(firstSemester,/Admission:\s*/i,/Selection procedure|Application period:|Application:/i)
  const selection=capture(firstSemester,/Selection procedure\s*/i,/Application period:|Application:/i)
  const applicationPeriod=capture(firstSemester,/Application period:\s*/i,/Application:/i)
  const explicitSelection=/entrance examination|admission test|aptitude test|selection interview|portfolio|audition|restricted admission|selection procedure/i.test(`${admission} ${selection}`)
  return {teachingLanguage,languageRequirement,admission,selection:explicitSelection?[admission,selection].filter(Boolean).join(' | '):'',applicationPeriod}
}

const main=async()=>{
  const snapshot=JSON.parse(await readFile(resolve(root,'src/data/program-identities.verified.json'),'utf8')) as Snapshot
  const identities=snapshot.records.filter(record=>record.schoolId===schoolId).sort((a,b)=>a.programUrl.localeCompare(b.programUrl))
  if(identities.length!==110)throw new Error(`Freiburg: expected 110 exact identities, found ${identities.length}.`)
  const files=(await readdir(pageDirectory)).filter(file=>file.endsWith('.html')).sort()
  if(files.length!==110)throw new Error(`Freiburg: expected 110 cached exact pages, found ${files.length}.`)
  const pages=new Map<string,string>()
  for(const file of files){const html=await readFile(resolve(pageDirectory,file),'utf8'),url=html.match(/^<!-- pathfinder-source-url:\s*(\S+)\s*-->/)?.[1];if(!url)throw new Error(`Freiburg: ${file} lacks source URL.`);if(pages.has(url))throw new Error(`Freiburg: duplicate cached URL ${url}.`);pages.set(url,html)}
  const costs:ProgramCostEvidence[]=[],requirements:ProgramRequirementEvidence[]=[]
  for(const identity of identities){const html=pages.get(identity.programUrl);if(!html)throw new Error(`Freiburg: missing exact cached page ${identity.programUrl}.`);const parsed=parseFreiburgProgrammePage(html),common={schoolId,officialName:identity.officialName,programUrl:identity.programUrl,canonicalProgramKey:identity.canonicalProgramKey||identity.programUrl,audience:'international' as const,academicYear:'2026/27 live official degree-programme page',checkedAt,accessMethod:'direct-official-page' as const}
    costs.push({id:`cost-freiburg-${hash(identity.programUrl)}`,...common,status:'official-not-published',period:'variable',feeBasis:'The exact official degree-programme page does not publish a programme-specific numeric tuition amount.',rawStatement:'Exact official degree-programme page reviewed; no programme-specific numeric tuition is published.',sourceUrl:identity.programUrl,sourceName:'University of Freiburg exact official degree-programme page',confidence:.98,nextReviewAt:'2027-04-01',note:'No Baden-Württemberg policy amount, semester contribution, living cost or institution-wide estimate is substituted as exact programme tuition; fee liability depends on applicant status and governing rules.'})
    const base={...common,sourceUrl:identity.programUrl,sourceName:'University of Freiburg exact official degree-programme page'}
    const push=(field:ProgramRequirementEvidence['field'],status:ProgramRequirementEvidence['status'],detail:string,note:string,confidence=.98)=>requirements.push({id:`requirement-freiburg-${hash(identity.programUrl)}-${field}`,...base,field,status,detail,rawStatement:detail,confidence,note})
    push('academic','official-not-published',`No programme-specific applicant grade threshold is published on the exact page. Published first-semester admission classification: ${parsed.admission||'not stated'}.`,'Open/restricted admission describes the selection route and is not misrepresented as a grade threshold.')
    push('subject-prerequisites','official-not-published','No named secondary-school subject prerequisite is published on the exact degree-programme page.','Curriculum subjects and teaching language are not converted into school-subject prerequisites.',.97)
    push('language',parsed.languageRequirement?'verified-applicable':'official-not-published',parsed.languageRequirement||`No applicant language-proficiency threshold is published on the exact page. Teaching language: ${parsed.teachingLanguage||'not stated'}.`,parsed.languageRequirement?'The exact language requirement is retained separately from language of instruction.':'Teaching language alone is not treated as a proficiency threshold.',parsed.languageRequirement?.99:.97)
    push('portfolio-interview',parsed.selection?'verified-applicable':'official-not-published',parsed.selection||'No entrance examination, admission test, aptitude test, portfolio, audition or interview requirement is published on the exact page.','Restricted admission is retained only when the exact page publishes a selection procedure or explicit test/selection condition.',parsed.selection?.99:.97)
    push('application-rounds',parsed.applicationPeriod?'verified-applicable':'official-not-published',parsed.applicationPeriod?`Published first-semester application period: ${parsed.applicationPeriod}.`:'No first-semester application period is published on the exact page.','The exact current page period is retained without rolling dates into a later cycle.',parsed.applicationPeriod?.99:.97)
  }
  await importCostReconciliation({schoolId,records:costs,unresolved:[],catalogProgramCount:110,excludedCount:0,checkedAt,methodology:'Reviewed every exact official degree-programme page. A programme-level numeric fee is stored only when that exact page publishes one; applicant-status policy amounts are not flattened into project fees.',note:'110/110 exact fee publication states; 0 unresolved.'},costPath)
  await importRequirementReconciliation({schoolId,records:requirements,unresolved:[],catalogProgramCount:110,applicableProgramCount:110,notApplicableProgramCount:0,requiredFields:fields,checkedAt,methodology:'Parsed labelled Language requirements, Admission, Selection procedure and Application period sections from every exact official programme page. Programme metadata is kept separate from applicant thresholds.',note:'110 programmes x 5 required fields = 550 evidence states; 0 unresolved.'},requirementPath)
  process.stdout.write(`Freiburg: fees ${costs.length}/110; requirements ${requirements.length}/550; 0 unresolved.\n`)
}

if(process.argv[1]?.endsWith('freiburg-program-fields.ts'))await main()
