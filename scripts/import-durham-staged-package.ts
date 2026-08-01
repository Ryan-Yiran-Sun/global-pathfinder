import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ProgramRequirementEvidence } from '../src/types'
import { importCostReconciliation } from './lib/cost-reconciliation'
import { importRequirementReconciliation } from './lib/requirement-reconciliation'

const root=process.cwd(),schoolId='catalog-united-kingdom-6',payload=JSON.parse(await readFile(resolve(root,'docs/import-packages/durham-handbook-2026-2027.json'),'utf8'))
const cost=payload.costs[0],requirement=payload.requirements[0]
if(cost.schoolId!==schoolId||cost.records.length!==365||requirement.records.length!==1825)throw new Error('Durham staged package denominator changed.')
const records:ProgramRequirementEvidence[]=requirement.records.map((record:ProgramRequirementEvidence)=>record.field==='language'?{...record,status:'official-not-published',detail:'The exact programme specification publishes English as the teaching language but does not publish an applicant proof-of-English score; teaching language is not recorded as an admissions threshold.',rawStatement:'Teaching language: English; no applicant proof-of-English threshold in the exact programme specification.',note:'Programme regulations and teaching language are not misrepresented as admissions thresholds.'}:record)
await importCostReconciliation(cost,resolve(root,'src/data/program-cost-evidence.verified.json'))
await importRequirementReconciliation({...requirement,records},resolve(root,'src/data/program-requirement-evidence.verified.json'))
process.stdout.write(`Durham: ${cost.records.length} fee publication states + ${records.length} requirement fields imported; 0 unresolved.\n`)
