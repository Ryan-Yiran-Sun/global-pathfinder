import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ProgramCatalogCoverage, ProgramCostEvidence, ProgramRequirementEvidence, UndergraduateProgramIdentity } from '../../src/types'
import { importCostReconciliation } from '../lib/cost-reconciliation'
import { importRequirementReconciliation } from '../lib/requirement-reconciliation'

type IdentitySnapshot={records:UndergraduateProgramIdentity[];catalogs?:ProgramCatalogCoverage[]}
type FeeProgram={sourceUrl:string;currency:'EUR';annualTuition:number;mandatoryServiceFeeTotal:number;programYears:number;firstYearSchoolCharges:number;laterYearSchoolCharges:number;totalPublishedSchoolCharges:number;rawStatement:string;note:string}
type FeeEvidence={checkedAt:string;academicYear:string;sourceName:string;programs:Record<string,FeeProgram>;methodology:string}
type Statement={detail:string;rawStatement:string}
type RouteProgram={sourceUrl:string;statements:{academic:Statement;subjects:Statement;language:Statement;interview:Statement;rounds:Statement}}
type RouteEvidence={checkedAt:string;academicYear:string;sourceName:string;programs:Record<string,RouteProgram>;methodology:string}

const schoolId='catalog-france-13'
const schoolName='Audencia Business School'
const root=process.cwd()
const identityPath=resolve(root,'src/data/program-identities.verified.json')
const costPath=resolve(root,'src/data/program-cost-evidence.verified.json')
const requirementPath=resolve(root,'src/data/program-requirement-evidence.verified.json')
const feePath=resolve(root,'docs/fee-evidence/audencia/current-undergraduate-program-fees.json')
const routePath=resolve(root,'docs/requirement-evidence/audencia/current-international-undergraduate-routes.json')
const fields:ProgramRequirementEvidence['field'][]=['academic','subject-prerequisites','language','portfolio-interview','application-rounds']
const canonical=(value:string)=>{const url=new URL(value);url.hash='';return url.toString().replace(/\/$/,'')}
const identityKey=(identity:UndergraduateProgramIdentity)=>identity.canonicalProgramKey||canonical(identity.programUrl).toLowerCase()
const evidenceId=(kind:string,identity:UndergraduateProgramIdentity,suffix:string)=>`${kind}-audencia-${createHash('sha1').update(identityKey(identity)).digest('hex').slice(0,12)}-${suffix}`

const main=async()=>{
  const snapshot=JSON.parse(await readFile(identityPath,'utf8')) as IdentitySnapshot
  const identities=snapshot.records.filter(record=>record.schoolId===schoolId)
  const catalog=snapshot.catalogs?.find(record=>record.schoolId===schoolId)
  if(!catalog||catalog.status!=='complete'||catalog.verifiedCount!==2||identities.length!==2)throw new Error('Audencia complete two-program undergraduate catalog is required before field import.')
  if(new Set(identities.map(identity=>identityKey(identity))).size!==identities.length)throw new Error('Audencia canonical program keys must be unique.')

  const fee=JSON.parse(await readFile(feePath,'utf8')) as FeeEvidence
  if(Object.keys(fee.programs).length!==identities.length)throw new Error('Audencia fee evidence must cover the complete catalog exactly once.')
  const costs:ProgramCostEvidence[]=identities.map(identity=>{
    const policy=fee.programs[identity.officialName]
    if(!policy)throw new Error(`Audencia fee evidence missing ${identity.officialName}.`)
    if(policy.annualTuition*policy.programYears+policy.mandatoryServiceFeeTotal!==policy.totalPublishedSchoolCharges)throw new Error(`${identity.officialName}: total school-charge calculation mismatch.`)
    if(policy.annualTuition+policy.mandatoryServiceFeeTotal!==policy.firstYearSchoolCharges||policy.annualTuition!==policy.laterYearSchoolCharges)throw new Error(`${identity.officialName}: first/later-year cash-charge calculation mismatch.`)
    return {id:evidenceId('cost',identity,'published-school-charges'),schoolId,officialName:identity.officialName,programUrl:canonical(identity.programUrl),canonicalProgramKey:identityKey(identity),audience:'international',status:'verified-variable',currency:policy.currency,min:policy.laterYearSchoolCharges,max:policy.firstYearSchoolCharges,academicYear:fee.academicYear,period:'year',standardStudyLoad:`Full-time ${policy.programYears}-year undergraduate program`,feeBasis:`EUR ${policy.annualTuition.toLocaleString()} tuition each year. The entire EUR ${policy.mandatoryServiceFeeTotal.toLocaleString()} mandatory service fee is due upon entry, producing EUR ${policy.firstYearSchoolCharges.toLocaleString()} first-year school charges and EUR ${policy.laterYearSchoolCharges.toLocaleString()} in a later year before exemptions or aid. Published whole-program school charges: EUR ${policy.totalPublishedSchoolCharges.toLocaleString()}.`,rawStatement:policy.rawStatement,sourceUrl:policy.sourceUrl,sourceName:fee.sourceName,checkedAt:fee.checkedAt,accessMethod:'read-only-render-of-official-page',confidence:.99,nextReviewAt:'2026-10-01',note:policy.note}
  })
  await importCostReconciliation({schoolId,records:costs,unresolved:[],catalogProgramCount:identities.length,checkedAt:fee.checkedAt,methodology:fee.methodology,note:'Both current undergraduate programs have exact official tuition and mandatory service-fee evidence. First-year cash timing, later-year tuition and whole-program institutional charges remain separate; no living-cost estimate is substituted.',excludedCount:0},costPath)

  const route=JSON.parse(await readFile(routePath,'utf8')) as RouteEvidence
  if(Object.keys(route.programs).length!==identities.length)throw new Error('Audencia route evidence must cover the complete catalog exactly once.')
  const requirements:ProgramRequirementEvidence[]=[]
  for(const identity of identities){
    const policy=route.programs[identity.officialName]
    if(!policy)throw new Error(`Audencia admission evidence missing ${identity.officialName}.`)
    const common={schoolId,officialName:identity.officialName,programUrl:canonical(identity.programUrl),canonicalProgramKey:identityKey(identity),audience:'international' as const,academicYear:route.academicYear,sourceUrl:policy.sourceUrl,sourceName:route.sourceName,checkedAt:route.checkedAt,accessMethod:'read-only-render-of-official-page' as const}
    requirements.push({id:evidenceId('requirement',identity,'academic'),...common,field:'academic',status:'verified-applicable',detail:policy.statements.academic.detail,rawStatement:policy.statements.academic.rawStatement,confidence:.99,note:'The official diploma route is preserved without inventing a grade threshold or admission probability.'})
    requirements.push({id:evidenceId('requirement',identity,'subjects'),...common,field:'subject-prerequisites',status:'official-not-published',detail:policy.statements.subjects.detail,rawStatement:policy.statements.subjects.rawStatement,confidence:.98,note:'Exact-page non-publication is not rewritten as proof that school preparation is irrelevant.'})
    requirements.push({id:evidenceId('requirement',identity,'language'),...common,field:'language',status:'verified-applicable',detail:policy.statements.language.detail,rawStatement:policy.statements.language.rawStatement,confidence:.99,note:'Only thresholds and waiver routes printed on the exact current program page are retained.'})
    requirements.push({id:evidenceId('requirement',identity,'interview'),...common,field:'portfolio-interview',status:'verified-applicable',detail:policy.statements.interview.detail,rawStatement:policy.statements.interview.rawStatement,confidence:.99,note:'The selected-applicant interview is not misrepresented as a universal or optional-only step.'})
    requirements.push({id:evidenceId('requirement',identity,'rounds'),...common,field:'application-rounds',status:'official-not-published',detail:policy.statements.rounds.detail,rawStatement:policy.statements.rounds.rawStatement,confidence:.99,note:'The page evidence is retained, but already-past 2026 dates are blocked from the next application cycle.'})
  }
  await importRequirementReconciliation({schoolId,records:requirements,unresolved:[],catalogProgramCount:identities.length,applicableProgramCount:identities.length,notApplicableProgramCount:0,requiredFields:fields,checkedAt:route.checkedAt,methodology:route.methodology,note:`All ${identities.length*fields.length} application-field slots are closed across both exact undergraduate programs. The next-cycle deadline remains officially unpublished rather than copied from the expired 2026 window.`},requirementPath)
  process.stdout.write(`${schoolName}: fees ${costs.length}/${identities.length}; requirements ${requirements.length}/${identities.length*fields.length}; 0 unresolved.\n`)
}

await main()
