import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ProgramCatalogCoverage, ProgramCostEvidence, ProgramRequirementEvidence, UndergraduateProgramIdentity } from '../../src/types'
import { importCostReconciliation } from '../lib/cost-reconciliation'
import { importRequirementReconciliation } from '../lib/requirement-reconciliation'

type IdentitySnapshot={records:UndergraduateProgramIdentity[];catalogs?:ProgramCatalogCoverage[]}
type FeePolicy={sourceUrl:string;sourceName:string;checkedAt:string;academicYear:string;currency:'HKD';standardAnnualTuition:number;bvmAnnualTuition:number;rawStandardStatement:string;rawBvmStatement:string;scopeStatement:string}
type RoutePolicy={checkedAt:string;academicYear:string;sourceUrl:string;sourceName:string;academicStatements:Array<{curriculum:string;detail:string;rawStatement:string}>;languageStatement:{detail:string;rawStatement:string};roundsStatement:{detail:string;rawStatement:string}}
type PageAudit={checkedAt:string;academicYear:string;methodology:string;records:Array<{programUrl:string;officialName:string;international:boolean;year:string;code:string;requirementText:string}>}

const schoolId='cityu-hk'
const root=process.cwd()
const identitiesPath=resolve(root,'src/data/program-identities.verified.json')
const costsPath=resolve(root,'src/data/program-cost-evidence.verified.json')
const requirementsPath=resolve(root,'src/data/program-requirement-evidence.verified.json')
const canonical=(value:string)=>{const url=new URL(value);url.hash='';url.search='';return url.toString().replace(/\/$/,'')}
const key=(value:string)=>canonical(value).toLowerCase()
const id=(kind:string,url:string,suffix:string)=>`${kind}-cityu-${createHash('sha1').update(key(url)).digest('hex').slice(0,10)}-${suffix}`
const commonOnly=(text:string)=>/^(?:Direct\/\s*Non-JUPAS Applicants Entrance Requirements|Entrance Requirements for Direct\/Non-JUPAS Applicants)?\s*To be considered for admission, you must satisfy the General Entrance Requirements\.?$/i.test(text.trim())
const firstYearSubjectEvidence=(text:string)=>{
  if(commonOnly(text))return false
  return /proficient in Chinese|science or engineering background|engineering-related (?:or a )?science-related|engineering-related discipline|science-related subject|subject related to (?:Mathematics|Chemistry)|course in Mathematics|strong mathematical background|studied Mathematics and subjects related to|Good grades in Mathematics, Physics and Chemistry|level 3 or above in HKDSE Mathematics|grade C or above in GCE A Level Mathematics|IB Mathematics subject group|Excellent grades in English, Mathematics, Biology and Chemistry/i.test(text)
}
const programmeLanguageEvidence=(text:string)=>/proficient in Chinese|English proficiency|English Language below|IELTS|TOEFL|IB English|GCSE English|IGCSE English/i.test(text)
const selectionEvidence=(name:string,text:string)=>{
  if(['BA Creative Media','BAS New Media','BSc Creative Media','Bachelor of Veterinary Medicine','BSocSc Social Work'].includes(name))return true
  return /admission interview is required|selection tests and interviews|admission and interview requirements/i.test(text)
}
const concise=(text:string,max=2200)=>text.replace(/\s+/g,' ').trim().slice(0,max)

const main=async()=>{
  const snapshot=JSON.parse(await readFile(identitiesPath,'utf8')) as IdentitySnapshot
  const identities=snapshot.records.filter(record=>record.schoolId===schoolId)
  const catalog=snapshot.catalogs?.find(record=>record.schoolId===schoolId)
  if(!catalog||catalog.status!=='complete'||catalog.verifiedCount!==57||identities.length!==57)throw new Error('CityUHK complete 57-award catalog is required before field import.')
  const fee=JSON.parse(await readFile(resolve(root,'docs/fee-evidence/hong-kong/cityu/2026-27-non-local-undergraduate-fees.json'),'utf8')) as FeePolicy
  const route=JSON.parse(await readFile(resolve(root,'docs/requirement-evidence/hong-kong/cityu/2026-27-international-route.json'),'utf8')) as RoutePolicy
  const pageAudit=JSON.parse(await readFile(resolve(root,'docs/requirement-evidence/hong-kong/cityu/2026-27-exact-program-page-audit.json'),'utf8')) as PageAudit
  const audited=new Map(pageAudit.records.map(record=>[key(record.programUrl),record]))
  if(audited.size!==identities.length)throw new Error(`CityUHK exact-page audit covers ${audited.size}/${identities.length} awards.`)
  for(const identity of identities){
    const audit=audited.get(key(identity.programUrl))
    if(!audit||audit.officialName!==identity.officialName||!audit.international)throw new Error(`CityUHK international-route audit failed: ${identity.officialName}`)
  }

  const costs:ProgramCostEvidence[]=identities.map(identity=>{
    const bvm=identity.officialName==='Bachelor of Veterinary Medicine'
    const amount=bvm?fee.bvmAnnualTuition:fee.standardAnnualTuition
    return {id:id('cost',identity.programUrl,'intl'),schoolId,officialName:identity.officialName,programUrl:canonical(identity.programUrl),canonicalProgramKey:identity.canonicalProgramKey||key(identity.programUrl),audience:'international',status:'verified-fixed',currency:fee.currency,min:amount,max:amount,academicYear:fee.academicYear,period:'year',standardStudyLoad:'Full-time government-funded bachelor programme; per-academic-year tuition',feeBasis:bvm?'Official 2026 non-local BVM annual tuition exception.':'Official 2026/27 non-local annual tuition for government-funded bachelor programmes.',rawStatement:bvm?fee.rawBvmStatement:fee.rawStandardStatement,sourceUrl:fee.sourceUrl,sourceName:fee.sourceName,checkedAt:fee.checkedAt,accessMethod:'read-only-render-of-official-page',confidence:.99,nextReviewAt:'2027-01-15',note:`Exact programme identity and international route were checked before joining the official fee rule. ${fee.scopeStatement}`}
  })
  await importCostReconciliation({schoolId,records:costs,unresolved:[],catalogProgramCount:identities.length,checkedAt:fee.checkedAt,methodology:'Every retained exact CityUHK bachelor award was checked for an International Admission route, then joined to the official 2026/27 non-local government-funded bachelor fee. BVM receives the separately published exception; no institution-average estimate is used.',note:`All ${identities.length} exact awards carry official non-local annual tuition: ${identities.length-1} at HKD ${fee.standardAnnualTuition.toLocaleString()} and BVM at HKD ${fee.bvmAnnualTuition.toLocaleString()}.`,excludedCount:0},costsPath)

  const fields:ProgramRequirementEvidence['field'][]=['academic','subject-prerequisites','language','portfolio-interview','application-rounds']
  const records:ProgramRequirementEvidence[]=[]
  for(const identity of identities){
    const audit=audited.get(key(identity.programUrl))!
    const exact=concise(audit.requirementText,5000)
    for(const statement of route.academicStatements)records.push({id:id('requirement',identity.programUrl,`academic-${statement.curriculum.replace(/[^a-z0-9]+/gi,'-').toLowerCase()}`),schoolId,officialName:identity.officialName,programUrl:canonical(identity.programUrl),canonicalProgramKey:identity.canonicalProgramKey||key(identity.programUrl),audience:'international',curriculum:statement.curriculum,field:'academic',status:'verified-applicable',academicYear:route.academicYear,detail:statement.detail,rawStatement:statement.rawStatement,sourceUrl:route.sourceUrl,sourceName:route.sourceName,checkedAt:route.checkedAt,accessMethod:'read-only-render-of-official-page',confidence:.99,note:'The exact programme page exposes International Admission; the official common qualification route therefore applies. Programme-specific prerequisites remain a separate field.'})

    const hasSubject=firstYearSubjectEvidence(exact)
    records.push({id:id('requirement',identity.programUrl,'subject-prerequisites'),schoolId,officialName:identity.officialName,programUrl:canonical(identity.programUrl),canonicalProgramKey:identity.canonicalProgramKey||key(identity.programUrl),audience:'international',field:'subject-prerequisites',status:hasSubject?'verified-applicable':'official-not-published',academicYear:pageAudit.academicYear,detail:hasSubject?exact:'The exact current programme page does not publish an additional first-year subject prerequisite beyond CityUHK general entrance requirements.',rawStatement:hasSubject?exact:'Exact programme entrance-requirements panel checked; no additional first-year subject prerequisite was published.',sourceUrl:canonical(identity.programUrl),sourceName:'CityUHK exact official programme page',checkedAt:pageAudit.checkedAt,accessMethod:'read-only-render-of-official-page',confidence:hasSubject?.99:.97,note:hasSubject?'Programme-specific first-year evidence; senior-year-only conditions are not promoted to first-year requirements.':'Evidence-backed non-publication for this intake, not a promise that future intakes cannot add prerequisites.'})

    const hasLanguage=programmeLanguageEvidence(exact)
    records.push({id:id('requirement',identity.programUrl,'language'),schoolId,officialName:identity.officialName,programUrl:canonical(identity.programUrl),canonicalProgramKey:identity.canonicalProgramKey||key(identity.programUrl),audience:'international',field:'language',status:'verified-applicable',academicYear:route.academicYear,detail:hasLanguage?exact:route.languageStatement.detail,rawStatement:hasLanguage?exact:route.languageStatement.rawStatement,sourceUrl:hasLanguage?canonical(identity.programUrl):route.sourceUrl,sourceName:hasLanguage?'CityUHK exact official programme page':route.sourceName,checkedAt:route.checkedAt,accessMethod:'read-only-render-of-official-page',confidence:.99,note:hasLanguage?'The exact programme publishes additional language evidence; applicants must use the programme-specific threshold where it is higher than the general route.':'General international-route language evidence applies because the exact programme exposes International Admission.'})

    const hasSelection=selectionEvidence(identity.officialName,exact)
    records.push({id:id('requirement',identity.programUrl,'portfolio-interview'),schoolId,officialName:identity.officialName,programUrl:canonical(identity.programUrl),canonicalProgramKey:identity.canonicalProgramKey||key(identity.programUrl),audience:'international',field:'portfolio-interview',status:hasSelection?'verified-applicable':'official-not-published',academicYear:pageAudit.academicYear,detail:hasSelection?exact:'The exact current programme entrance-requirements panel does not publish a programme-specific portfolio, audition, admissions test or interview condition.',rawStatement:hasSelection?exact:'Exact programme entrance-requirements panel checked; no programme-specific portfolio, audition, admissions test or interview condition was published.',sourceUrl:canonical(identity.programUrl),sourceName:'CityUHK exact official programme page',checkedAt:pageAudit.checkedAt,accessMethod:'read-only-render-of-official-page',confidence:hasSelection?.99:.97,note:hasSelection?'Exact programme selection evidence; wording distinguishes required, encouraged and possible selection steps.':'Evidence-backed non-publication for the current page, not a guarantee that the university cannot request further assessment.'})

    records.push({id:id('requirement',identity.programUrl,'rounds'),schoolId,officialName:identity.officialName,programUrl:canonical(identity.programUrl),canonicalProgramKey:identity.canonicalProgramKey||key(identity.programUrl),audience:'international',field:'application-rounds',status:'verified-applicable',academicYear:route.academicYear,detail:route.roundsStatement.detail,rawStatement:route.roundsStatement.rawStatement,sourceUrl:route.sourceUrl,sourceName:route.sourceName,checkedAt:route.checkedAt,accessMethod:'read-only-render-of-official-page',confidence:.99,note:'The exact programme exposes International Admission; official route-level dates apply. Applicants should still monitor the exact page for late changes.'})
  }
  await importRequirementReconciliation({schoolId,records,unresolved:[],catalogProgramCount:identities.length,applicableProgramCount:identities.length,notApplicableProgramCount:0,requiredFields:fields,checkedAt:route.checkedAt,methodology:`Every exact programme page was rendered and its International Admission link and entrance-requirements panel checked. General academic, language and dates evidence is joined only to those 57 confirmed programmes. Exact programme text overrides general language evidence and closes subject-prerequisite and portfolio/interview fields as either published or evidence-backed non-publication. ${pageAudit.methodology}`,note:`All five application-field slots are closed for all ${identities.length} current exact bachelor awards; programme-specific distinctions remain attached to their official page. Senior-year-only thresholds are not presented as first-year requirements.`},requirementsPath)
  process.stdout.write(`CityUHK fees complete: ${costs.length}/${identities.length}. Requirements complete: ${records.length} evidence records across ${identities.length*fields.length} field slots; 0 unresolved.\n`)
}

await main()
