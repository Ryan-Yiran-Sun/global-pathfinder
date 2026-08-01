import { createHash } from 'node:crypto'
import { readFile, readdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ProgramCatalogCoverage, ProgramCostEvidence, ProgramRequirementEvidence, UndergraduateProgramIdentity } from '../../src/types'
import { canonicalCatalogUrl, currentHongKongDate } from '../lib/catalog-reconciliation'
import { importCostReconciliation } from '../lib/cost-reconciliation'
import { importRequirementReconciliation } from '../lib/requirement-reconciliation'

type Study={id:string;name:string;degreeType:string;url:string;applicationPeriodStart?:string;applicationPeriodEnd?:string}
type Snapshot={records:UndergraduateProgramIdentity[];catalogs?:ProgramCatalogCoverage[]}
const schoolId='aalto',schoolName='Aalto University',root=process.cwd(),checkedAt=currentHongKongDate()
const fields:ProgramRequirementEvidence['field'][]=['academic','subject-prerequisites','language','portfolio-interview','application-rounds']
const canonical=(value:string)=>canonicalCatalogUrl(value),hash=(value:string)=>createHash('sha1').update(canonical(value).toLowerCase()).digest('hex').slice(0,12)
const decode=(value:string)=>value.replace(/&amp;/gi,'&').replace(/&nbsp;|&#160;/gi,' ').replace(/&ndash;|&#8211;/gi,'–').replace(/&mdash;|&#8212;/gi,'—').replace(/&rsquo;/gi,'’').replace(/&#0?39;|&apos;/gi,"'").replace(/&#(\d+);/g,(_match,code:string)=>String.fromCodePoint(Number(code)))
const visible=(html:string)=>decode(html.replace(/<script\b[\s\S]*?<\/script>/gi,' ').replace(/<style\b[\s\S]*?<\/style>/gi,' ').replace(/<svg\b[\s\S]*?<\/svg>/gi,' ').replace(/<[^>]+>/g,' ')).replace(/\s+/g,' ').trim()
const canonicalFromPage=(html:string)=>decode(html.match(/<link\b[^>]*rel=["']canonical["'][^>]*href=["']([^"']+)/i)?.[1]||'').trim()
const feature=(html:string,label:string)=>visible(html.match(new RegExp(`<h3 class="aalto-feature-item__title">${label}:<\\/h3>[\\s\\S]{0,900}?<div class="aalto-feature-item__text">([\\s\\S]*?)<\\/div>`,'i'))?.[1]||'')
const compact=(value:string,max=2200)=>value.replace(/\s+/g,' ').trim().slice(0,max)

export const parseAaltoProgramFields=(html:string)=>{
  const tuition=feature(html,'Tuition fees'),eligibility=feature(html,'Eligibility'),period=feature(html,'Application period'),language=feature(html,'Language of instruction')
  const bachelorFee=tuition.match(/€\s*([\d,]+)\s*\/y\s*\(Bachelor/i)?.[1]
  return {canonical:canonicalFromPage(html),tuition,eligibility,period,language,bachelorFee:bachelorFee?Number(bachelorFee.replace(/,/g,'')):undefined}
}

const main=async()=>{
  const snapshot=JSON.parse(await readFile(resolve(root,'src/data/program-identities.verified.json'),'utf8')) as Snapshot
  const identities=snapshot.records.filter(record=>record.schoolId===schoolId),catalog=snapshot.catalogs?.find(record=>record.schoolId===schoolId)
  if(!catalog||catalog.status!=='complete'||catalog.verifiedCount!==11||identities.length!==11)throw new Error(`${schoolName}: complete 11-program catalog required.`)
  const api=(JSON.parse(await readFile(resolve(root,'docs/catalog-evidence/next-batch/aalto-studies-list.json'),'utf8')) as {data:Study[]}).data.filter(row=>row.degreeType==='bachelors')
  const apiByUrl=new Map(api.map(row=>[canonical(new URL(row.url,'https://www.aalto.fi').toString()),row]))
  const pageDirectory=resolve(root,'docs/catalog-evidence/aalto/program-pages'),pages=new Map<string,string>()
  for(const file of (await readdir(pageDirectory)).filter(item=>item.endsWith('.html'))){const html=await readFile(resolve(pageDirectory,file),'utf8'),url=canonicalFromPage(html);if(url)pages.set(canonical(url),html)}
  const designAdmissionUrl='https://www.aalto.fi/en/study-at-aalto/admission-to-bachelors-programme-in-design-and-media-bachelor-and-master-of-arts-3-yrs-2-yrs'
  await readFile(resolve(root,'docs/requirement-evidence/aalto/design-media-admission.html'),'utf8')
  const costs:ProgramCostEvidence[]=[],requirements:ProgramRequirementEvidence[]=[]
  for(const identity of identities){
    const url=canonical(identity.programUrl),html=pages.get(url),study=apiByUrl.get(url)
    if(!html||!study)throw new Error(`${schoolName}: exact page/API pair missing for ${identity.officialName}`)
    const parsed=parseAaltoProgramFields(html),isDesign=/^Design and Media,/.test(identity.officialName),academicYear=study.applicationPeriodStart?.startsWith('2027')?'2027-2028':'2026-2027'
    if(parsed.canonical&&canonical(parsed.canonical)!==url)throw new Error(`${schoolName}: canonical mismatch for ${identity.officialName}`)
    const common={schoolId,officialName:identity.officialName,programUrl:url,canonicalProgramKey:identity.canonicalProgramKey||url,audience:'international' as const,academicYear,checkedAt,accessMethod:'direct-official-page' as const}
    costs.push({id:`cost-aalto-${hash(url)}`,...common,status:parsed.bachelorFee?'verified-fixed':'official-not-published',currency:parsed.bachelorFee?'EUR':undefined,min:parsed.bachelorFee,max:parsed.bachelorFee,period:'year',standardStudyLoad:'Bachelor’s studies, full-time; 180 ECTS bachelor stage',feeBasis:parsed.bachelorFee?'Exact study-option page annual tuition for tuition-liable non-EU/EEA citizens.':'Exact study-option page checked; no bachelor fee was published.',rawStatement:parsed.tuition||'Exact study-option page checked; no bachelor fee was published.',sourceUrl:url,sourceName:'Aalto University exact official Study option page',confidence:parsed.bachelorFee?.99:.97,nextReviewAt:'2027-04-01',note:'The bachelor-stage fee is retained separately from the master-stage fee. Fee exemptions depend on citizenship/residence status and are not assumed.'})
    const evidence=(field:ProgramRequirementEvidence['field'],status:ProgramRequirementEvidence['status'],detail:string,sourceUrl=url,confidence=.98,note=''):ProgramRequirementEvidence=>({id:`requirement-aalto-${hash(url)}-${field}`,...common,field,status,detail:compact(detail),rawStatement:compact(detail),sourceUrl,sourceName:sourceUrl===designAdmissionUrl?'Aalto University exact Design and Media admissions page':'Aalto University exact official Study option page and structured Study options API',confidence,note})
    const applicationPeriod=parsed.period||[study.applicationPeriodStart,study.applicationPeriodEnd].filter(Boolean).join(' – ')
    const designLanguage='English proficiency may be proven by accepted routes including IELTS Academic 6.5 overall, TOEFL iBT 92, PTE Academic 62, Cambridge C1/C2, YKI level 5 in all subtests, or specified diploma-language routes. The 2026 official test-result deadline is 29 January 2026 at 15:00 UTC+2; 2027 details are explicitly subject to update.'
    const designSelection='Selection is multi-stage: preliminary assignments (pass/fail), intake assignments, and a Zoom interview. Applicants are screened after each stage and ranked by intake-assignment and interview score. The official page states its detailed 2026 dates may change for the 2027 round.'
    requirements.push(
      evidence('academic',parsed.eligibility?'verified-applicable':'official-not-published',parsed.eligibility||'Exact project page checked; no separate academic eligibility statement was published.',url,parsed.eligibility?.99:.97,'The published general higher-education eligibility is retained without inventing grade conversions.'),
      evidence('subject-prerequisites','official-not-published','The exact project page does not publish project-specific prerequisite school subjects.',url,.98,'No subject prerequisites are inferred from the degree title.'),
      evidence('language',isDesign?'verified-applicable':'official-not-published',isDesign?designLanguage:`The exact project page confirms ${parsed.language||'English'} as the language of instruction but does not publish a project-specific English-proficiency threshold.`,isDesign?designAdmissionUrl:url,isDesign?.99:.98,isDesign?'Exact Design and Media route retained; the page warns that 2027 details will be updated.':'Language of instruction is not misrepresented as proof of an admissions score requirement.'),
      evidence('portfolio-interview',isDesign?'verified-applicable':'official-not-published',isDesign?designSelection:'The exact project page does not publish a portfolio, assignment, audition or interview requirement.',isDesign?designAdmissionUrl:url,isDesign?.99:.98,isDesign?'Preliminary assignments, intake assignments and interview are treated as mandatory selection stages, not a generic portfolio label.':'SAT/ACT navigation links and unrelated admissions content are not converted into project-specific requirements.'),
      evidence('application-rounds',applicationPeriod?'verified-applicable':'official-not-published',applicationPeriod?`Official application period: ${applicationPeriod}.`:'Exact project page/API checked; no dated application period was published.',url,applicationPeriod?.99:.97,'The API/page date is stored for the corresponding project; no global deadline is substituted.'),
    )
  }
  await importCostReconciliation({schoolId,records:costs,unresolved:[],catalogProgramCount:11,excludedCount:0,checkedAt,methodology:'Parsed each of the 11 canonical Aalto bachelor study-option pages. Stored only the bachelor-stage annual amount printed on that exact page and kept the master-stage amount separate; no institution-average fee is used.',note:'11/11 exact bachelor fee slots closed; 0 unresolved.'},resolve(root,'src/data/program-cost-evidence.verified.json'))
  await importRequirementReconciliation({schoolId,records:requirements,unresolved:[],catalogProgramCount:11,applicableProgramCount:11,notApplicableProgramCount:0,requiredFields:fields,checkedAt,methodology:'Combined each exact study-option page with the same official structured API record. Academic eligibility and exact application period are retained per project; absent subjects/language/selection are explicit. Design and Media uses its dedicated official selection and language page.',note:'11 programmes x 5 fields = 55 evidence slots; 0 unresolved.'},resolve(root,'src/data/program-requirement-evidence.verified.json'))
  process.stdout.write(`${schoolName}: 11 fee slots and 55 application slots complete; 0 unresolved.\n`)
}
if(process.argv[1]?.endsWith('aalto-program-fields.ts'))await main()
