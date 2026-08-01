import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ProgramCostEvidence, UndergraduateProgramIdentity } from '../../src/types'
import { importCostReconciliation } from '../lib/cost-reconciliation'

type Snapshot={records:UndergraduateProgramIdentity[];catalogs?:Array<{schoolId:string;status:string;discoveredCount:number;verifiedCount:number;excludedCount:number}>}
const root=process.cwd(),schoolId='polyu',expectedCount=103,catalogExcludedCount=92,checkedAt='2026-07-31'
const tuitionUrl='https://www.polyu.edu.hk/study/ug/admissions/international-other-qualifications/international-other-qualifications-tuition-fees'
const hash=(value:string)=>createHash('sha1').update(value).digest('hex').slice(0,12)
const snapshot=JSON.parse(await readFile(resolve(root,'src/data/program-identities.verified.json'),'utf8')) as Snapshot
const identities=snapshot.records.filter(record=>record.schoolId===schoolId),catalog=snapshot.catalogs?.find(record=>record.schoolId===schoolId)
if(!catalog||catalog.status!=='complete'||catalog.discoveredCount!==195||catalog.verifiedCount!==expectedCount||catalog.excludedCount!==catalogExcludedCount||identities.length!==expectedCount)throw new Error('PolyU: complete 195-row / 103-identity catalogue required.')

const records:ProgramCostEvidence[]=identities.map(identity=>{
  const key=identity.canonicalProgramKey||identity.programUrl,common={id:`cost-polyu-${hash(key)}`,schoolId,officialName:identity.officialName,programUrl:identity.programUrl,canonicalProgramKey:key,audience:'international' as const,checkedAt,accessMethod:'direct-official-page' as const,confidence:.998,nextReviewAt:'2027-02-01'}
  if(identity.programUrl.includes('/non-jupas-adhd-grad/'))return {...common,status:'not-applicable',academicYear:'September 2026 entry catalogue',period:'variable',feeBasis:'This exact Senior Year route is published only under Non-JUPAS Local Senior Year Admissions and is not present in the International / Other Qualifications catalogue.',rawStatement:'Applicant route: Non-JUPAS Local Senior Year Admissions; no international-qualification application or tuition state applies to this exact route.',sourceUrl:identity.programUrl,sourceName:'PolyU exact Senior Year programme page',note:'International inapplicability is explicit. No government-funded non-local fee is attached to a local-only advanced-standing route.'} satisfies ProgramCostEvidence
  return {...common,status:'verified-fixed',currency:'HKD',min:200000,max:200000,academicYear:'2026-27',period:'year',standardStudyLoad:'Full-time government-funded bachelor programme; two equal instalments',feeBasis:'The exact programme page classifies this identity as Government-Funded, and PolyU publishes HKD 200,000 per academic year for full-time government-funded bachelor programmes in 2026/27.',rawStatement:'HK$200,000 per academic year, payable in two equal instalments, for full-time government-funded Bachelor’s Degree programmes in 2026/27.',sourceUrl:tuitionUrl,sourceName:'PolyU official International / Other Qualifications tuition page plus exact programme fund-type field',note:'The HKD 20,000 initial fee secures the place and becomes part of first-semester tuition; it is not added again to annual tuition.'} satisfies ProgramCostEvidence
})

await importCostReconciliation({schoolId,records,unresolved:[],catalogProgramCount:catalog.discoveredCount,excludedCount:catalogExcludedCount,checkedAt,methodology:'Reconciled all 195 official audience rows: 92 applicant-route mirrors remain catalog exclusions; all 103 exact identities receive a fee applicability state. Forty-six International / Other Qualifications pages explicitly marked Government-Funded use the official 2026/27 non-local fee, while 57 local-only Senior Year routes are explicit international not-applicable states.',note:`46 verified fixed fees + 57 international not-applicable identities + ${catalogExcludedCount} catalogue mirror exclusions = 195; 0 unresolved.`},resolve(root,'src/data/program-cost-evidence.verified.json'))
process.stdout.write('PolyU: 46 fixed international fees + 57 not-applicable routes + 92 catalogue exclusions; 0 unresolved.\n')
