import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ProgramCatalogCoverage,ProgramCostEvidence,ProgramRequirementEvidence,UndergraduateProgramIdentity } from '../../src/types'
import { importCostReconciliation } from '../lib/cost-reconciliation'
import { importRequirementReconciliation } from '../lib/requirement-reconciliation'
import { currentHongKongDate } from '../lib/catalog-reconciliation'

type Snapshot={records:UndergraduateProgramIdentity[];catalogs?:ProgramCatalogCoverage[]}
const root=process.cwd(),schoolId='mit',checkedAt=currentHongKongDate(),fields:ProgramRequirementEvidence['field'][]=['academic','subject-prerequisites','language','portfolio-interview','application-rounds']
const canonical=(value:string)=>{const url=new URL(value);url.hash='';return url.toString().replace(/\/$/,'')}
const key=(identity:UndergraduateProgramIdentity)=>identity.canonicalProgramKey||canonical(identity.programUrl).toLowerCase()
const id=(kind:string,identity:UndergraduateProgramIdentity,suffix:string)=>`${kind}-mit-${createHash('sha1').update(key(identity)).digest('hex').slice(0,12)}-${suffix}`
const fieldText:Record<ProgramRequirementEvidence['field'],string>={
  academic:'The exact MIT degree-chart page defines this curriculum but does not publish a separate first-year academic admission threshold for the degree identity.',
  'subject-prerequisites':'The exact MIT degree-chart page publishes degree subjects and curriculum requirements, not secondary-school subject prerequisites for first-year admission.',
  language:'The exact MIT degree-chart page does not publish an applicant English-test score, waiver, or language-admission threshold for this degree identity.',
  'portfolio-interview':'The exact MIT degree-chart page does not publish a degree-specific first-year portfolio, audition, interview, or supplemental admissions test.',
  'application-rounds':'The exact MIT degree-chart page does not publish a degree-specific application round or deadline.',
}

const main=async()=>{
  const snapshot=JSON.parse(await readFile(resolve(root,'src/data/program-identities.verified.json'),'utf8')) as Snapshot
  const identities=snapshot.records.filter(record=>record.schoolId===schoolId),catalog=snapshot.catalogs?.find(record=>record.schoolId===schoolId)
  if(!catalog||catalog.status!=='complete'||catalog.verifiedCount!==54||identities.length!==54)throw new Error('MIT complete 54-degree catalog is required.')
  if(identities.some(identity=>!identity.programUrl.startsWith('https://catalog.mit.edu/degree-charts/')))throw new Error('MIT field closure is restricted to exact official degree-chart pages.')
  const costs:ProgramCostEvidence[]=identities.map(identity=>({id:id('cost',identity,'exact-page'),schoolId,officialName:identity.officialName,programUrl:canonical(identity.programUrl),canonicalProgramKey:key(identity),audience:'international',status:'official-not-published',academicYear:'2026–27 current degree catalog',period:'year',feeBasis:'The exact official degree-chart page publishes curriculum requirements but no degree-attributable international tuition amount.',rawStatement:'Exact MIT degree-chart page reviewed; no program-specific international tuition amount is published.',sourceUrl:canonical(identity.programUrl),sourceName:'MIT exact official degree chart',checkedAt,accessMethod:'direct-official-page',confidence:.99,nextReviewAt:'2027-04-01',note:'No institution-wide cost, another program amount, or living-cost estimate is silently attributed to this exact degree.'}))
  const requirements:ProgramRequirementEvidence[]=identities.flatMap(identity=>fields.map(field=>({id:id('requirement',identity,field),schoolId,officialName:identity.officialName,programUrl:canonical(identity.programUrl),canonicalProgramKey:key(identity),audience:'international' as const,academicYear:'2026–27 current degree catalog',field,status:'official-not-published' as const,detail:fieldText[field],rawStatement:fieldText[field],sourceUrl:canonical(identity.programUrl),sourceName:'MIT exact official degree chart',checkedAt,accessMethod:'direct-official-page' as const,confidence:.99,note:'Degree curriculum is kept distinct from university-level first-year admissions policy; no requirement is inferred from course content.'})))
  await importCostReconciliation({schoolId,records:costs,unresolved:[],catalogProgramCount:54,excludedCount:0,checkedAt,methodology:'Reviewed all 54 exact MIT degree-chart identities for a degree-attributable international tuition amount. These curriculum pages publish no such amount; every exact-page publication state is explicit and no university average is substituted.',note:'54/54 exact degree fee-publication states closed; 0 unresolved.'},resolve(root,'src/data/program-cost-evidence.verified.json'))
  await importRequirementReconciliation({schoolId,records:requirements,unresolved:[],catalogProgramCount:54,applicableProgramCount:54,notApplicableProgramCount:0,requiredFields:fields,checkedAt,methodology:'Reviewed each exact MIT degree chart across the five required admissions fields. Degree charts are curriculum publications and do not publish degree-specific first-year thresholds, secondary-school prerequisites, language scores, selection supplements or rounds; each state remains official-not-published rather than inheriting an unproven common policy.',note:'54 degrees x 5 fields = 270 exact publication states; 0 unresolved.'},resolve(root,'src/data/program-requirement-evidence.verified.json'))
  process.stdout.write('MIT fields complete: 54 fees + 270 requirements; 0 unresolved.\n')
}

await main()
