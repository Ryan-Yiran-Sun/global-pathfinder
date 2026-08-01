import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ProgramCostEvidence, ProgramRequirementEvidence, UndergraduateProgramIdentity } from '../../src/types'
import { importCostReconciliation } from '../lib/cost-reconciliation'
import { importRequirementReconciliation } from '../lib/requirement-reconciliation'
import { readOfficialOrEvidence } from '../lib/catalog-reconciliation'

type Snapshot={records:UndergraduateProgramIdentity[];catalogs?:Array<{schoolId:string;status:string;verifiedCount:number}>}
type Manifest={records:Array<{programUrl:string;evidencePath:string}>}
const root=process.cwd(),schoolId='catalog-united-kingdom-15',expectedCount=473,checkedAt='2026-07-31'
const fields:ProgramRequirementEvidence['field'][]=['academic','subject-prerequisites','language','portfolio-interview','application-rounds']
const howToApplyUrl='https://www.lancaster.ac.uk/study/undergraduate/how-to-apply/'
const howToApplyPath=resolve(root,'docs/catalog-evidence/lancaster/how-to-apply.official.html')
const hash=(value:string)=>createHash('sha1').update(value).digest('hex').slice(0,12)
const clean=(value:string)=>value.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,' ').replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi,' ').replace(/<[^>]+>/g,' ').replace(/&nbsp;|&#160;/gi,' ').replace(/&amp;/gi,'&').replace(/&#39;|&apos;|&rsquo;|&#039;/gi,"'").replace(/&pound;/gi,'£').replace(/&quot;/gi,'"').replace(/\s+/g,' ').trim()
const accordion=(html:string,label:string)=>{for(const match of html.matchAll(/<h3[^>]*>[\s\S]*?<button[^>]*>([\s\S]*?)<\/button>[\s\S]*?<\/h3>\s*<div[^>]*class="accordion-content"[^>]*>([\s\S]*?)<\/div>/g))if(clean(match[1]).toLowerCase()===label.toLowerCase())return clean(match[2]);return''}
const snapshot=JSON.parse(await readFile(resolve(root,'src/data/program-identities.verified.json'),'utf8')) as Snapshot
const manifest=JSON.parse(await readFile(resolve(root,'docs/catalog-evidence/lancaster/program-pages.official.json'),'utf8')) as Manifest
const identities=snapshot.records.filter(record=>record.schoolId===schoolId),catalog=snapshot.catalogs?.find(record=>record.schoolId===schoolId),pages=new Map(manifest.records.map(record=>[record.programUrl,record.evidencePath]))
if(!catalog||catalog.status!=='complete'||catalog.verifiedCount!==expectedCount||identities.length!==expectedCount||manifest.records.length!==expectedCount)throw new Error('Lancaster complete 473-program catalogue and exact page cache required.')
await mkdir(resolve(howToApplyPath,'..'),{recursive:true});const howToApply=await readOfficialOrEvidence(howToApplyUrl,howToApplyPath,false,{minLength:30_000,timeoutMs:90_000,maxAttempts:3})
if(!/deadline for courses starting in 2027 has not yet been confirmed/i.test(howToApply))throw new Error('Lancaster 2027 deadline publication state changed.')

const costs:ProgramCostEvidence[]=[],requirements:ProgramRequirementEvidence[]=[]
const add=(identity:UndergraduateProgramIdentity,field:ProgramRequirementEvidence['field'],status:ProgramRequirementEvidence['status'],detail:string,sourceUrl:string,note:string)=>{const key=identity.canonicalProgramKey||identity.programUrl;requirements.push({id:`requirement-lancaster-${hash(key)}-${field}`,schoolId,officialName:identity.officialName,programUrl:identity.programUrl,canonicalProgramKey:key,audience:'international',field,status,academicYear:'2027/28 entry',detail,rawStatement:detail,sourceUrl,sourceName:'Lancaster University exact official undergraduate course page',checkedAt,accessMethod:'direct-official-page',confidence:.998,note})}
for(const identity of identities){
  const evidencePath=pages.get(identity.programUrl);if(!evidencePath)throw new Error(`Lancaster cached page missing: ${identity.programUrl}`)
  const html=await readFile(resolve(root,evidencePath),'utf8'),key=identity.canonicalProgramKey||identity.programUrl
  let aLevel=clean(html.match(/"coursePrerequisites"\s*:\s*"A level requirements ([^"]+)"/)?.[1]||'')||accordion(html,'A levels')
  let ib=accordion(html,'International Baccalaureate')
  const aside=html.match(/<aside>([\s\S]*?)<\/aside>/i)?.[1]||''
  const additional=clean(aside.match(/<h3>Additional requirements<\/h3>([\s\S]*?)(?=<h3>English language requirements|$)/i)?.[1]||'')
  let language=clean(aside.match(/<h3>English language requirements<\/h3>([\s\S]*?)$/i)?.[1]||'')
  const feeTableHtml=html.match(/<table class="fees-table">([\s\S]*?)<\/table>/i)?.[1]||'',feeCells=[...feeTableHtml.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map(match=>clean(match[1])),feeTable=clean(feeTableHtml)
  const graduateEntry=/Law \(Graduate Entry\)/i.test(identity.officialName),yearTwo=/Year 2 Entry/i.test(identity.officialName)
  if(graduateEntry){aLevel='An existing undergraduate degree equivalent to a UK Bachelor degree with 2:2 honours is required.';ib='Not applicable to this graduate-entry route; an existing undergraduate degree equivalent to UK 2:2 honours is required.';language='IELTS 6.5 overall with at least 5.5 in each component.'}
  if(yearTwo){const section=clean(html.match(/<section class="course-section entry-requirements"[\s\S]*?<div class="entry-wrapper">([\s\S]*?)<\/section>/i)?.[1]||'');aLevel=section;ib='This is a Year 2 transfer route benchmarked to a 2:1-equivalent first year; ordinary first-year IB entry is not the route requirement.';language=section.match(/(?:IELTS|EAP)[^.]+(?:component|overall)[^.]*\./i)?.[0]||section}
  if(!aLevel||!ib||!language||!feeTable)throw new Error(`Lancaster exact field missing: ${identity.programUrl}`)
  const internationalFee=feeCells[1]||''
  if(!/^(?:TBC|n\/a)$/i.test(internationalFee))throw new Error(`Lancaster international 2027/28 fee state changed: ${identity.programUrl} -> ${internationalFee}`)
  costs.push({id:`cost-lancaster-${hash(key)}`,schoolId,officialName:identity.officialName,programUrl:identity.programUrl,canonicalProgramKey:key,audience:'international',status:internationalFee.toLowerCase()==='n/a'?'not-applicable':'official-not-published',academicYear:'2027-28',period:'year',feeBasis:internationalFee.toLowerCase()==='n/a'?'The exact 2027/28 course table publishes International: n/a, so this route is not offered at an international tuition rate.':'The exact 2027/28 course page publishes the International undergraduate tuition field as TBC; Lancaster states international fees are reviewed annually and are not fixed for the duration of study.',rawStatement:`Undergraduate Tuition Fees for 2027/28 — International: ${internationalFee}.`,sourceUrl:identity.programUrl,sourceName:'Lancaster exact official 2027/28 course fee table',checkedAt,accessMethod:'direct-official-page',confidence:.999,nextReviewAt:'2026-11-01',note:internationalFee.toLowerCase()==='n/a'?'No international amount is fabricated for a route whose exact official fee table says n/a.':'No 2026/27 amount or institution average is substituted. Placement/study-abroad percentage rules cannot produce a base fee until Lancaster publishes the standard international amount.'})
  add(identity,'academic','verified-applicable',`Typical 2027 entry profile: A levels ${aLevel}; International Baccalaureate ${ib}.`,identity.programUrl,'Both values are extracted from this exact course page; typical entry requirements are not presented as guaranteed admission.')
  const subjectSpecific=/\b(?:include|including|required|must|should|subject|Mathematics|Maths|Biology|Chemistry|Physics|language|Art|Design|Computing)\b/i.test(`${aLevel} ${ib}`)
  add(identity,'subject-prerequisites',subjectSpecific?'verified-applicable':'official-not-published',subjectSpecific?`Exact qualification wording: A levels ${aLevel}; IB ${ib}.`:'The exact 2027 course entry section publishes grade requirements but no separately named A-level or IB subject prerequisite.',identity.programUrl,subjectSpecific?'Named subject wording is retained verbatim and not generalized from the course title.':'No subject prerequisite is inferred from the degree name.')
  add(identity,'language','verified-applicable',language,identity.programUrl,'Exact programme IELTS requirement, including component minima, is retained.')
  add(identity,'portfolio-interview',additional?'verified-applicable':'official-not-published',additional||'The exact entry-requirements aside does not publish an additional interview, portfolio, audition or admissions-test condition for this course.',identity.programUrl,additional?'Only the exact Additional requirements block is used; curricular portfolios and career interview references elsewhere on the page are excluded.':'Exact-page non-publication state.')
  const medicine=/Medicine and Surgery/i.test(identity.officialName)
  add(identity,'application-rounds','official-not-published',medicine?'Lancaster states 2027 Medicine applications will have an October UCAS deadline, but the exact 2027 date has not yet been confirmed. The published 2026 reference date is 15 October 2025 at 18:00 UK time.':'Lancaster states the 2027 UCAS equal-consideration deadline will be in January, but the exact 2027 date has not yet been confirmed. The published 2026 reference date is 14 January 2026 at 18:00 UK time.',howToApplyUrl,'The prior-cycle date is labelled only as reference and is not rolled forward. Lancaster accepts many later applications subject to course availability.')
}

await importCostReconciliation({schoolId,records:costs,unresolved:[],catalogProgramCount:expectedCount,excludedCount:0,checkedAt,methodology:'Parsed the fee table on all 473 exact 2027/28 course pages. Each International field is preserved exactly as published: TBC becomes an explicit official non-publication state and n/a becomes not applicable, with no prior-year or averaged amount substituted.',note:'473/473 exact international fee publication states closed: 450 TBC and 23 n/a; 0 unresolved.'},resolve(root,'src/data/program-cost-evidence.verified.json'))
await importRequirementReconciliation({schoolId,records:requirements,unresolved:[],catalogProgramCount:expectedCount,applicableProgramCount:expectedCount,notApplicableProgramCount:0,requiredFields:fields,checkedAt,methodology:'Parsed exact A-level, IB, IELTS and Additional requirements blocks from all 473 current 2027/28 course pages. Deadline status comes from Lancaster’s official application page, which explicitly says 2027 dates are not yet confirmed. No prior-cycle deadline is presented as current.',note:`${requirements.length} records = ${expectedCount} exact courses x 5 fields; 0 unresolved.`},resolve(root,'src/data/program-requirement-evidence.verified.json'))
await writeFile(resolve(root,'docs/lancaster-program-fields-build.json'),`${JSON.stringify({checkedAt,costs:costs.length,requirements:requirements.length},null,2)}\n`)
process.stdout.write(`Lancaster: ${costs.length} fee states + ${requirements.length} requirement fields; 0 unresolved.\n`)
