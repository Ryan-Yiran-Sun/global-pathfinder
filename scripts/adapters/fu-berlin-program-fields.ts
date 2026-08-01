import { createHash } from 'node:crypto'
import { readFile, readdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ProgramCostEvidence, ProgramRequirementEvidence, UndergraduateProgramIdentity } from '../../src/types'
import { canonicalCatalogUrl, currentHongKongDate } from '../lib/catalog-reconciliation'
import { writeJsonAtomic } from '../lib/atomic-json'
import { importCostReconciliation, type CostReconciliation } from '../lib/cost-reconciliation'
import { importRequirementReconciliation, type RequirementReconciliation } from '../lib/requirement-reconciliation'

type StagedCatalog={records:UndergraduateProgramIdentity[]}
const schoolId='catalog-germany-4',schoolName='Free University of Berlin',root=process.cwd(),checkedAt=currentHongKongDate()
const pagesDirectory=resolve(root,'docs/requirement-evidence/fu-berlin/program-pages')
const feeUrl='https://www.fu-berlin.de/en/studium/studieren/studienorganisation/gebuehren/index.html'
const deadlineUrl='https://www.fu-berlin.de/en/studium/bewerbung/bewerbungsfristen/index.html'
const germanUrl='https://www.fu-berlin.de/en/studium/bewerbung/allgemein/deutschkenntnisse'
const fields:ProgramRequirementEvidence['field'][]=['academic','subject-prerequisites','language','portfolio-interview','application-rounds']
const canonical=(value:string)=>canonicalCatalogUrl(value),hash=(value:string)=>createHash('sha1').update(value).digest('hex').slice(0,12)
const decode=(value:string)=>value.replace(/&amp;/gi,'&').replace(/&nbsp;|&#160;/gi,' ').replace(/&quot;/gi,'"').replace(/&ndash;|&#8211;/gi,'–').replace(/&mdash;|&#8212;/gi,'—').replace(/&rsquo;/gi,'’').replace(/&#0?39;|&apos;/gi,"'").replace(/&#(\d+);/g,(_match,code:string)=>String.fromCodePoint(Number(code)))
const visible=(html:string)=>decode(html.replace(/<script\b[\s\S]*?<\/script>/gi,' ').replace(/<style\b[\s\S]*?<\/style>/gi,' ').replace(/<svg\b[\s\S]*?<\/svg>/gi,' ').replace(/<[^>]+>/g,' ')).replace(/\s+/g,' ').trim()
const sourceUrl=(html:string)=>html.match(/pathfinder-source-url:\s*([^\s]+)/)?.[1]||html.match(/<link\b[^>]*rel=["']canonical["'][^>]*href=["']([^"']+)/i)?.[1]||''
const compact=(value:string,max=2400)=>value.replace(/\s+/g,' ').trim().slice(0,max)
const tableValue=(html:string,label:string)=>visible(html.match(new RegExp(`<div class="box-institution-table-label[^>]*">\\s*${label}\\s*<\\/div>\\s*<div class="box-institution-list-table-inf[^>]*">([\\s\\S]*?)<\\/div>`,'i'))?.[1]||'')

export const parseFuBerlinProgramPage=(html:string)=>{
  const text=visible(html)
  return {
    url:canonical(sourceUrl(html)),
    admission:tableValue(html,'1st\\s+Semester Admissions'),
    start:tableValue(html,'Program Start'),
    language:tableValue(html,'Language'),
    additionalLanguage:tableValue(html,'Additional language requirements'),
    degree:tableValue(html,'Degree'),
    selection:compact(text.match(/(?:aptitude test|entrance examination|admission test|portfolio|audition|interview)[^.]{0,500}\./i)?.[0]||''),
    text,
  }
}

const main=async()=>{
  const catalogPath=process.argv.find(argument=>argument.startsWith('--catalog='))?.slice(10)||'docs/catalog-stage/catalog-germany-4.json'
  const catalog=JSON.parse(await readFile(resolve(root,catalogPath),'utf8')) as StagedCatalog
  const identities=catalog.records.filter(record=>record.schoolId===schoolId)
  if(identities.length!==127)throw new Error(`${schoolName}: expected staged 127-program catalogue, found ${identities.length}.`)
  const pages=new Map<string,ReturnType<typeof parseFuBerlinProgramPage>>()
  for(const file of (await readdir(pagesDirectory)).filter(item=>item.endsWith('.html'))){const parsed=parseFuBerlinProgramPage(await readFile(resolve(pagesDirectory,file),'utf8'));if(parsed.url)pages.set(parsed.url,parsed)}
  if(pages.size!==127)throw new Error(`${schoolName}: expected 127 cached exact pages, found ${pages.size}.`)
  const feeText=visible(await readFile(resolve(root,'docs/requirement-evidence/fu-berlin/fees-and-dues.html'),'utf8'))
  const deadlineText=visible(await readFile(resolve(root,'docs/requirement-evidence/fu-berlin/application-deadlines-2026-27.html'),'utf8'))
  const germanText=visible(await readFile(resolve(root,'docs/requirement-evidence/fu-berlin/german-language-requirements.html'),'utf8'))
  if(!/does not charge any tuition fees/i.test(feeText)||!/€376,80/.test(feeText))throw new Error('FU Berlin: official 2026/27 no-tuition and semester-contribution statement not found.')
  if(!/01\.06\.2026\s*[–-]\s*15\.07\.2026/.test(deadlineText)||!/01\.06\.2026\s*[–-]\s*01\.09\.2026/.test(deadlineText))throw new Error('FU Berlin: official 2026/27 deadline windows not found.')
  if(!/DSH 2/i.test(germanText)||!/TestDaF with at least level 4 in all four parts/i.test(germanText))throw new Error('FU Berlin: official German enrollment thresholds not found.')
  const costs:ProgramCostEvidence[]=[],requirements:ProgramRequirementEvidence[]=[]
  for(const identity of identities){
    const url=canonical(identity.programUrl),page=pages.get(url);if(!page)throw new Error(`${schoolName}: cached page missing for ${identity.officialName}`)
    const isFu=/fu-berlin\.de$/i.test(new URL(url).hostname),isGerman=/German/i.test(page.language),isEnglish=/English/i.test(page.language),isCombined=!/Mono bachelor|State Examination/i.test(page.text)&&!/charite\.de/.test(url)
    const common={schoolId,officialName:identity.officialName,programUrl:url,canonicalProgramKey:identity.canonicalProgramKey||url,audience:'international' as const,academicYear:'2026-2027',checkedAt,accessMethod:'direct-official-page' as const}
    costs.push(isFu?{
      id:`cost-fu-berlin-${hash(url)}`,...common,status:'verified-fixed',currency:'EUR',min:0,max:0,period:'semester',standardStudyLoad:'One semester in a regular undergraduate or state-examination programme',
      feeBasis:'Tuition is EUR 0. The separately payable semester fees and dues are not tuition and are therefore not stored as tuition.',
      rawStatement:'Freie Universität Berlin does not charge any tuition fees (except for continuing education programs). A separate total of €376.80 is payable for registration for winter semester 2026/27 as semester fees and dues.',
      sourceUrl:feeUrl,sourceName:'Freie Universität Berlin official Fees and dues page',confidence:.99,nextReviewAt:'2027-03-01',note:'The EUR 376.80 semester contribution is retained in the raw evidence and note but is not mislabelled as tuition. Continuing-education programmes are outside this reconciled undergraduate catalogue.',
    }:{
      id:`cost-fu-berlin-${hash(url)}`,...common,status:'official-not-published',period:'variable',feeBasis:'The exact cooperative Charité programme page was checked; no programme tuition amount is asserted from the FU Berlin fee rule.',rawStatement:'No exact international tuition amount was published on the cached programme page.',sourceUrl:url,sourceName:'Charité exact official undergraduate programme page',confidence:.97,nextReviewAt:'2027-03-01',note:'The FU Berlin institution-wide no-tuition statement is not automatically applied across a different institutional domain/enrollment route.',
    })
    const evidence=(field:ProgramRequirementEvidence['field'],status:ProgramRequirementEvidence['status'],detail:string,evidenceUrl=url,confidence=.98,note=''):ProgramRequirementEvidence=>({id:`requirement-fu-berlin-${hash(url)}-${field}`,...common,field,status,detail:compact(detail),rawStatement:compact(detail),sourceUrl:evidenceUrl,sourceName:evidenceUrl===deadlineUrl?'Freie Universität Berlin official 2026/27 application deadlines':evidenceUrl===germanUrl?'Freie Universität Berlin official German language requirements':'Exact official programme page',confidence,note})
    const academic=isFu?'International applicants with non-German university entrance qualifications follow the same published application windows and must obtain a VPD (preliminary review documentation) from uni-assist. The VPD verifies the foreign qualification; no country-specific grade conversion is invented.':page.admission?`Exact programme admission statement: ${page.admission}. The page does not publish a universal country-specific grade conversion.`:'The exact programme page was checked; no complete international academic threshold was published.'
    const language=isGerman?`Teaching language: ${page.language}. For enrollment in most German-taught programmes, the official university rule accepts DSH 2, telc C1 Hochschule (at least “gut”), Goethe C2, DSD II with C1 in all sections, Studienkolleg Feststellungsprüfung, or TestDaF level 4 in all four parts. Any exact additional programme language requirement is: ${page.additionalLanguage||'none published'}.`:isEnglish?`Teaching language: ${page.language}. ${page.additionalLanguage?`Exact additional language requirement: ${page.additionalLanguage}.`:'The exact page publishes no separate English test-score threshold; none is invented.'}`:`Exact programme page language statement: ${page.language||'not published'}. No test-score threshold is inferred.`
    let rounds:string,status:ProgramRequirementEvidence['status']='verified-applicable'
    if(isFu&&page.admission){const restricted=/Restricted|Selection procedure/i.test(page.admission);rounds=`Programme start: ${page.start||'not separately published'}. Exact first-semester admission status: ${page.admission}. For winter semester 2026/27, ${isCombined?'combined bachelor applications':'mono-bachelor/state-exam applications'} ${restricted?'with limited admission run 1 June–15 July 2026':'with unrestricted admission run 1 June–1 September 2026'}. Applicants with non-German qualifications must also obtain a VPD from uni-assist.`}
    else if(isFu){rounds=`Programme start: ${page.start||'not separately published'}. The exact page does not publish a first-semester admission status, so no restricted/unrestricted deadline is assigned.`;status='official-not-published'}
    else{rounds='The exact cooperative programme page was checked; a complete current application window was not published in a form safely attributable to this exact route.';status='official-not-published'}
    requirements.push(
      evidence('academic',academic.includes('no complete')?'official-not-published':'verified-applicable',academic,isFu?deadlineUrl:url,isFu?.99:.97,'Foreign credentials are routed through the official VPD process; no unsupported country-equivalency threshold is generated.'),
      evidence('subject-prerequisites','official-not-published','The exact programme page does not publish a complete set of school-subject prerequisites for international applicants.',url,.98,'Subject prerequisites are not inferred from the programme title or curriculum.'),
      evidence('language',page.language?(isGerman||page.additionalLanguage?'verified-applicable':'official-not-published'):'official-not-published',language,isGerman?germanUrl:url,isGerman?.99:.98,'Teaching language is kept distinct from a verified admissions test threshold.'),
      evidence('portfolio-interview',page.selection?'verified-applicable':'official-not-published',page.selection||'The exact programme page does not publish a portfolio, audition, admissions test or interview requirement.',url,page.selection?.98:.97,'An NC/restricted-admission label is not misrepresented as a portfolio or interview requirement.'),
      evidence('application-rounds',status,rounds,status==='verified-applicable'?deadlineUrl:url,status==='verified-applicable'?.99:.97,'The deadline window is joined only where the exact page publishes the route’s restricted/unrestricted admission status.'),
    )
  }
  const costResult:CostReconciliation={schoolId,records:costs,unresolved:[],catalogProgramCount:127,excludedCount:0,checkedAt,methodology:'Joined each exact official programme identity to the official FU tuition rule only when the exact programme is on the fu-berlin.de institutional route. Tuition is stored as EUR 0; the separately published semester contribution is preserved but not mislabelled as tuition. Five Charité-domain cooperative routes remain explicit official-not-published rather than inheriting the FU rule.',note:'127/127 exact programme fee publication states closed; 122 verified EUR 0 tuition records and 5 exact-page official-not-published records; 0 unresolved.'}
  const requirementResult:RequirementReconciliation={schoolId,records:requirements,unresolved:[],catalogProgramCount:127,applicableProgramCount:127,notApplicableProgramCount:0,requiredFields:fields,checkedAt,methodology:'Parsed each canonical exact programme page for first-semester admission status, start term, teaching language, additional language threshold and explicit selection requirements. Joined the official 2026/27 deadline and VPD rules only to FU routes with an exact applicable admission status; used the official German-language threshold page only for German-taught routes. Missing exact fields remain official-not-published.',note:'127 programmes x 5 fields = 635 field-level evidence slots; 0 unresolved.'}
  const stage=resolve(root,'docs/field-stage/fu-berlin');await writeJsonAtomic(resolve(stage,'cost-reconciliation.json'),costResult);await writeJsonAtomic(resolve(stage,'requirement-reconciliation.json'),requirementResult)
  if(process.argv.includes('--import')){await importCostReconciliation(costResult,resolve(root,'src/data/program-cost-evidence.verified.json'));await importRequirementReconciliation(requirementResult,resolve(root,'src/data/program-requirement-evidence.verified.json'))}
  process.stdout.write(`${schoolName}: staged 127 fee slots and 635 requirement slots; 0 unresolved.\n`)
}

if(process.argv[1]?.endsWith('fu-berlin-program-fields.ts'))await main()
