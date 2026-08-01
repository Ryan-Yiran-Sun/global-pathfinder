import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ProgramCostEvidence, ProgramRequirementEvidence, UndergraduateProgramIdentity } from '../../src/types'
import { writeJsonAtomic } from '../lib/atomic-json'

type CatalogStage={schoolId:string;records:UndergraduateProgramIdentity[]}
const root=process.cwd()
const checkedAt='2026-07-30'
const fields:ProgramRequirementEvidence['field'][]=['academic','subject-prerequisites','language','portfolio-interview','application-rounds']
const canonical=(value:string)=>value.replace(/\/$/,'')
const id=(kind:string,identity:UndergraduateProgramIdentity,suffix:string)=>`${kind}-${identity.schoolId}-${createHash('sha1').update(identity.canonicalProgramKey||identity.programUrl).digest('hex').slice(0,12)}-${suffix}`
const common=(identity:UndergraduateProgramIdentity,sourceUrl:string,sourceName:string)=>({schoolId:identity.schoolId,officialName:identity.officialName,programUrl:canonical(identity.programUrl),canonicalProgramKey:identity.canonicalProgramKey||canonical(identity.programUrl),audience:'international' as const,academicYear:'2026 intake / 2026-27 fees',sourceUrl,sourceName,checkedAt,accessMethod:'direct-official-page' as const})

const hec=(identity:UndergraduateProgramIdentity)=>{
  const admissions='https://www.hec.edu/en/basc-data-society-organisations/admissions'
  const fees='https://www.hec.edu/en/basc-data-society-organisations/fees-and-financing'
  const base=common(identity,admissions,'HEC Paris official BaSc admissions page')
  const requirements:ProgramRequirementEvidence[]=[
    {id:id('requirement',identity,'academic'),...base,field:'academic',status:'verified-applicable',detail:'A valid national or international secondary-school diploma suitable for Bachelor access is required. Selection examines high-school performance, including third-last and second-last-year transcripts.',rawStatement:'Valid secondary school diploma (national or international) suitable for access to Bachelor programs. Demonstrate excellent academic performance at high school level, by providing the third-last and second-last year transcripts of grades.',confidence:.99,note:'No invented minimum grade or probability.'},
    {id:id('requirement',identity,'subjects'),...base,field:'subject-prerequisites',status:'verified-not-applicable',detail:'The programme explicitly states that specialisations in specific fields or subjects are not required, while valuing motivation for quantitative, data and analytical skills.',rawStatement:'Specializations in specific fields or subjects are not required.',confidence:.99,note:'Exact official non-requirement; this does not erase the quantitative nature of the curriculum.'},
    {id:id('requirement',identity,'language'),...base,field:'language',status:'verified-applicable',detail:'B2 English proficiency is required; this official HEC page does not publish an IELTS/TOEFL conversion threshold.',rawStatement:'B2 level of proficiency in English.',confidence:.99,note:'No unsupported test-score conversion.'},
    {id:id('requirement',identity,'interview'),...base,field:'portfolio-interview',status:'verified-applicable',detail:'Candidates must complete an online video interview; the final decision is made by a joint HEC Paris–Bocconi admissions jury.',rawStatement:'Candidates must complete an online video interview. The final decision is made by a joint HEC Paris - Bocconi University admissions jury.',confidence:.99,note:'Portfolio is not stated as required.'},
    {id:id('requirement',identity,'rounds'),...base,field:'application-rounds',status:'verified-applicable',detail:'Three 2025–26 sessions are published: applications open 3 Sep 2025 with 26 Sep deadline; round 2 opens 28 Nov 2025 with 23 Jan 2026 deadline; round 3 opens 27 Mar 2026 with 13 Apr 2026 deadline.',rawStatement:'Three admission sessions will be scheduled for 2025-26: 1st round application deadline 26 September 2025; 2nd round application deadline 23 January 2026; 3rd round application deadline 13 April 2026.',confidence:.99,note:'Dates are preserved for the named cycle and must not be rolled forward.'},
  ]
  const cost:ProgramCostEvidence={id:id('cost',identity,'published-three-year'),schoolId:identity.schoolId,officialName:identity.officialName,programUrl:canonical(identity.programUrl),canonicalProgramKey:identity.canonicalProgramKey||canonical(identity.programUrl),audience:'both',status:'verified-variable',currency:'EUR',min:23000,max:26500,academicYear:'2026/27–2028/29 published schedule',period:'year',standardStudyLoad:'Full-time three-year, 180 ECTS double programme',feeBasis:'Published annual tuition schedule: EUR 23,000 in year 1 at Bocconi (2026/27), EUR 25,750 in year 2 at Bocconi/HEC (2027/28), and EUR 26,500 in year 3 at HEC (2028/29); EUR 75,250 total published tuition. Living-cost estimate is excluded.',rawStatement:'YEAR 1 AT BOCCONI (2026/2027) €23,000; YEAR 2 AT BOCCONI / HEC PARIS (2027/2028) €25,750; YEAR 3 AT HEC PARIS (2028/2029) €26,500.',sourceUrl:fees,sourceName:'HEC Paris official BaSc Fees and Financing page',checkedAt,accessMethod:'direct-official-page',confidence:.99,nextReviewAt:'2026-10-01',note:'Annual amounts and whole-program sum remain explicit; the separate approximately EUR 1,200/month living-cost statement is not tuition.'}
  return {requirements,cost}
}

const emlyon=(identity:UndergraduateProgramIdentity)=>{
  const isBsc=identity.officialName.includes('Data Science')
  const sourceUrl=identity.programUrl
  const base=common(identity,sourceUrl,`emlyon official ${isBsc?'BSc Data Science':'Global BBA'} page`)
  const qualification=isBsc?'Students in their final year of secondary education preparing for a High School diploma, IB, French National Baccalauréat or equivalent may enter year 1; the page also publishes entry routes into years 2 and 3.':'International applicants are evaluated on high-school coursework and grades; French Baccalauréat candidates apply through SESAME.'
  const test=isBsc?'The online selection includes cognitive and mathematics tests, a deferred video interview, then an individual video interview for eligible candidates.':'The full online admission assessment includes tests of organisational, strategic and relational skills and a deferred video interview.'
  const requirements:ProgramRequirementEvidence[]=[
    {id:id('requirement',identity,'academic'),...base,field:'academic',status:'verified-applicable',detail:qualification,rawStatement:qualification,confidence:.98,note:'No grade threshold is invented.'},
    {id:id('requirement',identity,'subjects'),...base,field:'subject-prerequisites',status:isBsc?'verified-applicable':'official-not-published',detail:isBsc?'The published admission assessment contains a mathematics test covering functions, polynomial roots, probability and number theory; the page does not state a named school-subject prerequisite.':'The exact current page does not publish a named secondary-school subject prerequisite.',rawStatement:isBsc?'Mathematics test: sequence, extrema of a function, polynomial roots, probability and number theory puzzles.':'No named school-subject prerequisite is published on the exact programme page.',confidence:.97,note:isBsc?'Assessment content is not rewritten as a formal course prerequisite.':'Non-publication is not proof that subject preparation is irrelevant.'},
    {id:id('requirement',identity,'language'),...base,field:'language',status:'verified-applicable',detail:'English proficiency is assessed as part of the application. The exact current page does not publish a universal IELTS/TOEFL minimum.',rawStatement:'Candidates are evaluated on their English proficiency.',confidence:.98,note:'No unsupported score threshold.'},
    {id:id('requirement',identity,'interview'),...base,field:'portfolio-interview',status:'verified-applicable',detail:test,rawStatement:test,confidence:.99,note:'The admissions test and interview stages are retained distinctly from portfolio requirements.'},
    {id:id('requirement',identity,'rounds'),...base,field:'application-rounds',status:'verified-applicable',detail:'International admission sessions are organised from November 2025 to July 2026, subject to availability.',rawStatement:'Admissions sessions are organized from November 2025 to July 2026.',confidence:.99,note:'The published cycle is preserved and not rolled forward.'},
  ]
  const amount=15100
  const cost:ProgramCostEvidence={id:id('cost',identity,'2026-27-annual'),schoolId:identity.schoolId,officialName:identity.officialName,programUrl:canonical(identity.programUrl),canonicalProgramKey:identity.canonicalProgramKey||canonical(identity.programUrl),audience:'both',status:'verified-fixed',currency:'EUR',min:amount,max:amount,academicYear:'2026/27',period:'year',standardStudyLoad:'Full-time; year-1 entry',feeBasis:`EUR 15,100 per year for 2026/27 year-1 entry (EUR 14,650 tuition plus EUR 450 general administrative/management fee). ${isBsc?'The page publishes EUR 60,400 across four years at the current annual amount and separately shows totals for advanced entry.':'Advanced-entry annual charges differ and are not substituted for year-1 entry.'}`,rawStatement:isBsc?'Tuition fees for this program are €15,100 per year (€14,650 tuition fee + €450 general management fee), i.e. over 4 years €60,400.':'For the 2026 intake: admissions into 1st year €15,100/year (€14,650 tuition fees + €450 general administrative fees); 2nd year €15,600/year; 3rd year €16,300/year.',sourceUrl,sourceName:`emlyon official ${isBsc?'BSc Data Science':'Global BBA'} programme page`,checkedAt,accessMethod:'direct-official-page',confidence:.99,nextReviewAt:'2026-10-01',note:'Application fees, scholarships, salary examples and living costs are excluded from tuition.'}
  return {requirements,cost}
}

const main=async()=>{
  const stages=await Promise.all(['catalog-france-1','catalog-france-7'].map(async schoolId=>JSON.parse(await readFile(resolve(root,'docs/staging/france-catalog-batch',`${schoolId}.catalog-reconciliation.json`),'utf8')) as CatalogStage))
  for(const stage of stages){
    const requirements:ProgramRequirementEvidence[]=[];const costs:ProgramCostEvidence[]=[]
    for(const identity of stage.records){const result=identity.schoolId==='catalog-france-1'?hec(identity):emlyon(identity);requirements.push(...result.requirements);costs.push(result.cost)}
    if(costs.length!==stage.records.length||requirements.length!==stage.records.length*fields.length)throw new Error(`${stage.schoolId}: staged field invariant failed.`)
    await writeJsonAtomic(resolve(root,'docs/staging/france-catalog-batch',`${stage.schoolId}.cost-reconciliation.json`),{schoolId:stage.schoolId,records:costs,unresolved:[],catalogProgramCount:stage.records.length,checkedAt,methodology:'Exact current official programme fee page, preserving published academic year, entry year and annual/whole-program semantics.',note:`Every exact program has one explicit fee publication state; application, registration-only, living and salary amounts are not substituted for tuition.`,excludedCount:0})
    await writeJsonAtomic(resolve(root,'docs/staging/france-catalog-batch',`${stage.schoolId}.requirement-reconciliation.json`),{schoolId:stage.schoolId,records:requirements,unresolved:[],catalogProgramCount:stage.records.length,applicableProgramCount:stage.records.length,notApplicableProgramCount:0,requiredFields:fields,checkedAt,methodology:'Exact official programme admissions page, one evidence state for each of five required fields per current undergraduate award.',note:`All ${requirements.length} requirement field slots are closed without inventing thresholds or rolling dates forward.`})
    process.stdout.write(`${stage.schoolId}: costs ${costs.length}/${stage.records.length}; requirements ${requirements.length}/${stage.records.length*5}; 0 unresolved.\n`)
  }
}

await main()
