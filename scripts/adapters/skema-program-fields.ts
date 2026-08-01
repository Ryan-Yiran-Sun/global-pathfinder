import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ProgramCostEvidence, ProgramRequirementEvidence, UndergraduateProgramIdentity } from '../../src/types'
import { writeJsonAtomic } from '../lib/atomic-json'

type Stage={schoolId:string;records:UndergraduateProgramIdentity[]}
const root=process.cwd(),checkedAt='2026-07-30',schoolId='catalog-france-10'
const fields:ProgramRequirementEvidence['field'][]=['academic','subject-prerequisites','language','portfolio-interview','application-rounds']
const evidenceId=(kind:string,identity:UndergraduateProgramIdentity,suffix:string)=>`${kind}-skema-${createHash('sha1').update(identity.canonicalProgramKey||identity.programUrl).digest('hex').slice(0,12)}-${suffix}`
type Detail={status:ProgramRequirementEvidence['status'];detail:string;raw:string;note?:string}
const req=(identity:UndergraduateProgramIdentity,field:ProgramRequirementEvidence['field'],value:Detail):ProgramRequirementEvidence=>({id:evidenceId('requirement',identity,field),schoolId,officialName:identity.officialName,programUrl:identity.programUrl,canonicalProgramKey:identity.canonicalProgramKey||identity.programUrl,audience:'international',field,status:value.status,academicYear:'2026 live admissions information',detail:value.detail,rawStatement:value.raw,sourceUrl:identity.programUrl,sourceName:'SKEMA official exact undergraduate programme page',checkedAt,accessMethod:'read-only-render-of-official-page',confidence:.97,note:value.note||'Only the exact current official programme statement is retained.'})
const np=(detail:string):Detail=>({status:'official-not-published',detail,raw:detail,note:'Exact-page non-publication is not rewritten as proof that the field is irrelevant.'})
const va=(detail:string,raw=detail):Detail=>({status:'verified-applicable',detail,raw})
const vna=(detail:string,raw=detail):Detail=>({status:'verified-not-applicable',detail,raw})

const fieldPolicy=(identity:UndergraduateProgramIdentity):Record<ProgramRequirementEvidence['field'],Detail>=>{
  const name=identity.officialName
  if(name==='Global BBA - Bachelor in Management'||name==='Global BBA - Bachelor in Management in Dubai')return {
    academic:va('Applicants must hold a French general baccalaureate or equivalent foreign diploma representing 12 years of primary and secondary education. The dossier includes the final two years of high-school transcripts; predicted grades are accepted.'),
    'subject-prerequisites':vna('No named secondary-school subject is stated as mandatory for first-year entry on the exact page. Advanced-entry routes require prior management study or case-by-case equivalency.'),
    language:va('An English-test certificate (TOEFL iBT, IELTS, ICIMS on request, or TOEIC) is part of the first-year file; a first-language/English-medium exemption can be approved. Exact universal first-year score is not stated. Year-2 entry requires TOEFL 70 / IELTS 6.0 / TOEIC 785; year-3 requires TOEFL 80 / IELTS 6.5 / TOEIC 885.'),
    'portfolio-interview':va('The first-year file requires at least two extracurricular portfolio items and a motivational interview. Published weighting assigns 15% to portfolio and 35–40% to interview depending on English-test exemption.'),
    'application-rounds':va('The programme has September and January intakes; the page states that the next application deadline is the 15th of the month.'),
  }
  if(name==='Bachelor in Management and Engineering Sciences')return {
    academic:va('Applicants need a French baccalaureate, International Baccalaureate or equivalent. International applicants submit school reports from the final two secondary-school years.'),
    'subject-prerequisites':va('Mathematics specialisation in the final year is compulsory; a second scientific specialisation is optional but preferred. Mathematics, sciences and foreign-language results are reviewed.'),
    language:va('The selection includes a 30-minute English communication written test with TOEFL-type questions and a 20-minute video interview conducted in English; no external IELTS/TOEFL minimum is published for first-year entry.'),
    'portfolio-interview':va('Selection includes an application/academic review and, for eligible candidates, a 20-minute English video interview with a five-minute presentation of a personal achievement.'),
    'application-rounds':va('The official page still prints the 2025 competition calendar: Parcoursup registration mid-January to mid-March, written tests 17 April 2025, interviews 5–15 May 2025. These expired dates are retained only for that named cycle and must not be rolled forward.'),
  }
  if(name==='BBA in International Business')return {
    academic:va('Applicants submit a high-school transcript, admissions essay, extracurricular record and teacher/counsellor recommendations; review is holistic and considers academic merit, goals, attributes, accomplishments and fit.'),
    'subject-prerequisites':vna('The exact programme page does not name a required high-school subject. SAT is explicitly test optional.'),
    language:va('Non-US citizens require TOEFL iBT 70 or an approved exemption.'),
    'portfolio-interview':va('Competitive files are invited to a 30-minute virtual admissions interview covering educational goals, leadership, motivation, global perspective and post-education goals. Extracurricular activities are required in the file; a creative portfolio is not stated.'),
    'application-rounds':va('Admission is available for the Fall semester. The exact page does not publish a dated application deadline; decisions are typically released within three weeks after interview.'),
  }
  if(name==='ESDHEM')return {
    academic:va('French-baccalaureate holders applying to L1 use Parcoursup. International-baccalaureate holders and applicants to L2/L3 apply through SKEMApply with an academic dossier.'),
    'subject-prerequisites':np('The exact current ESDHEM page does not publish a universal named school-subject prerequisite across its business, law and entry-level routes.'),
    language:va('The programme is taught in French. A dedicated four-year reinforced-French route is published for non-francophone international students, with 480 hours of French as a foreign language in the first two years; no universal entry test threshold is published on this page.'),
    'portfolio-interview':va('L1 selection weights the application dossier at 40% and a motivation interview at 60%. International/L2/L3 applicants have a Teams interview with the academic programme lead.'),
    'application-rounds':va('French-baccalaureate L1 applicants follow the official Parcoursup calendar; international-baccalaureate and L2/L3 applicants use SKEMApply. Exact institutional dates are not separately published on the programme page.'),
  }
  return {
    academic:va('The exact programme page states high-school graduate as the admission level for this four-year Brazilian Bachelor programme.'),
    'subject-prerequisites':np('No named secondary-school subject prerequisite is published on the exact current programme page.'),
    language:np('The programme language is Portuguese, but the exact current programme page does not publish a Portuguese-language test threshold or waiver rule.'),
    'portfolio-interview':va('An interview with programme management is described as one of the most important selection steps; failure to attend at the confirmed time results in elimination.'),
    'application-rounds':np('The exact current programme page does not publish application-round dates.'),
  }
}

const cost=(identity:UndergraduateProgramIdentity):ProgramCostEvidence=>{
  const name=identity.officialName
  const table:Record<string,{currency:'EUR'|'USD'|'BRL';amount:number;period:'year'|'variable';status:ProgramCostEvidence['status'];basis:string;raw:string}>={
    'ESDHEM':{currency:'EUR',amount:11500,period:'year',status:'verified-indicative',basis:'Indicative 2026/27 school charges for ESDHEM 1/2: EUR 11,000 tuition plus EUR 500 annual service fee. The EUR 100 application fee is excluded.',raw:'ESDHEM 1: 11 000 €; ESDHEM 2: 11 000 €. Des frais de services de 500€ par année s’ajoutent. Frais de dossier : 100 €. 2026-2027 amounts are indicative.'},
    'Global BBA - Bachelor in Management':{currency:'EUR',amount:14000,period:'year',status:'verified-fixed',basis:'The exact programme practical-information panel publishes EUR 14,000 tuition. Campus/partner route charges can differ and are not silently applied to every route.',raw:'Tuition fees: €14.000.'},
    'Global BBA - Bachelor in Management in Dubai':{currency:'EUR',amount:21000,period:'year',status:'verified-fixed',basis:'Dubai route exact-page tuition is EUR 21,000 per year.',raw:'Tuition fees: €21,000/year.'},
    'Graduação em Relações Internacionais':{currency:'BRL',amount:2900,period:'variable',status:'verified-fixed',basis:'The official page publishes BRL 2,900 per month. The original monthly billing unit is preserved because the schema has no month period; no annual multiplier is invented.',raw:'Tuition fees: R$2,900 per month.'},
    'Bachelor in Management and Engineering Sciences':{currency:'EUR',amount:14000,period:'year',status:'verified-fixed',basis:'Annual tuition is EUR 14,000. The separate EUR 60 entrance-exam registration fee is excluded from tuition.',raw:'Annual tuition fees: €14,000. Bachelor’s degree entrance exam registration fee: €60.'},
    'BBA in International Business':{currency:'USD',amount:17500,period:'year',status:'verified-fixed',basis:'Raleigh-campus tuition is USD 17,500 per academic year, half due each semester. Partner-institution fourth-year tuition is variable and remains separate.',raw:'Tuition for the SKEMA Raleigh Campus is a flat rate of $17,500 per academic year.'},
  }
  const value=table[name];if(!value)throw new Error(`Missing SKEMA fee policy for ${name}`)
  return {id:evidenceId('cost',identity,'published'),schoolId,officialName:name,programUrl:identity.programUrl,canonicalProgramKey:identity.canonicalProgramKey||identity.programUrl,audience:'both',status:value.status,currency:value.currency,min:value.amount,max:value.amount,academicYear:name==='ESDHEM'?'2026/27':'2026 live programme page',period:value.period,standardStudyLoad:'Published full programme route and billing unit',feeBasis:value.basis,rawStatement:value.raw,sourceUrl:identity.programUrl,sourceName:'SKEMA official exact undergraduate programme page',checkedAt,accessMethod:'read-only-render-of-official-page',confidence:.98,nextReviewAt:'2026-10-01',note:'Original currency, billing period and route semantics are retained; living costs, application fees and unrelated partner charges are not substituted.'}
}

const main=async()=>{
  const stage=JSON.parse(await readFile(resolve(root,'docs/staging/france-catalog-batch/catalog-france-10.catalog-reconciliation.json'),'utf8')) as Stage
  const costs=stage.records.map(cost),requirements=stage.records.flatMap(identity=>fields.map(field=>req(identity,field,fieldPolicy(identity)[field])))
  if(costs.length!==6||requirements.length!==30)throw new Error('SKEMA staged field denominator failed.')
  await writeJsonAtomic(resolve(root,'docs/staging/france-catalog-batch/catalog-france-10.cost-reconciliation.json'),{schoolId,records:costs,unresolved:[],catalogProgramCount:6,checkedAt,methodology:'One project-level publication state per exact official undergraduate card, retaining campus, currency and original billing unit.',note:'All six official undergraduate records have an explicit fee publication state.',excludedCount:0})
  await writeJsonAtomic(resolve(root,'docs/staging/france-catalog-batch/catalog-france-10.requirement-reconciliation.json'),{schoolId,records:requirements,unresolved:[],catalogProgramCount:6,applicableProgramCount:6,notApplicableProgramCount:0,requiredFields:fields,checkedAt,methodology:'Exact official programme pages, one evidence state for each of five required application fields per programme.',note:'All 30 field slots are closed; non-publication is explicit and expired dates are not rolled forward.'})
  process.stdout.write('SKEMA: fees 6/6; requirements 30/30; 0 unresolved.\n')
}
await main()
