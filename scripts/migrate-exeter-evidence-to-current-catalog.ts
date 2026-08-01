import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ProgramCostEvidence, ProgramRequirementEvidence, UndergraduateProgramIdentity } from '../src/types'
import { importCostReconciliation } from './lib/cost-reconciliation'
import { importRequirementReconciliation } from './lib/requirement-reconciliation'

const root=process.cwd(),legacyId='catalog-united-kingdom-14',schoolId='catalog-united-kingdom-12'
const identities=JSON.parse(await readFile(resolve(root,'src/data/program-identities.verified.json'),'utf8')) as {records:UndergraduateProgramIdentity[]}
const costSnapshot=JSON.parse(await readFile(resolve(root,'src/data/program-cost-evidence.verified.json'),'utf8')) as {records:ProgramCostEvidence[];coverage:Array<{schoolId:string;checkedAt:string;methodology:string;note:string}>}
const requirementSnapshot=JSON.parse(await readFile(resolve(root,'src/data/program-requirement-evidence.verified.json'),'utf8')) as {records:ProgramRequirementEvidence[];coverage:Array<{schoolId:string;checkedAt:string;methodology:string;note:string;applicableProgramCount:number;notApplicableProgramCount:number;requiredFields:ProgramRequirementEvidence['field'][]}>}
const current=identities.records.filter(record=>record.schoolId===schoolId),legacy=identities.records.filter(record=>record.schoolId===legacyId),urls=(records:UndergraduateProgramIdentity[])=>new Set(records.map(record=>record.programUrl.replace(/\/$/,'')))
const currentUrls=urls(current),legacyUrls=urls(legacy);if(current.length!==223||legacy.length!==223||[...currentUrls].some(url=>!legacyUrls.has(url)))throw new Error('Exeter current and legacy catalogue URL sets are not identical.')
const legacyCosts=costSnapshot.records.filter(record=>record.schoolId===legacyId),legacyRequirements=requirementSnapshot.records.filter(record=>record.schoolId===legacyId),costCoverage=costSnapshot.coverage.find(record=>record.schoolId===legacyId)!,requirementCoverage=requirementSnapshot.coverage.find(record=>record.schoolId===legacyId)!
const costs=legacyCosts.map(record=>({...record,id:record.id.replace('-exeter-','-exeter-current-'),schoolId}))
const requirements=legacyRequirements.map(record=>({...record,id:record.id.replace('-exeter-','-exeter-current-'),schoolId}))
await importCostReconciliation({schoolId,records:costs,unresolved:[],catalogProgramCount:223,excludedCount:0,checkedAt:costCoverage.checkedAt,methodology:`${costCoverage.methodology} Evidence migrated only after asserting the current and legacy Exeter catalogue URL sets are exactly identical.`,note:costCoverage.note},resolve(root,'src/data/program-cost-evidence.verified.json'))
await importRequirementReconciliation({schoolId,records:requirements,unresolved:[],catalogProgramCount:223,applicableProgramCount:requirementCoverage.applicableProgramCount,notApplicableProgramCount:requirementCoverage.notApplicableProgramCount,requiredFields:requirementCoverage.requiredFields,checkedAt:requirementCoverage.checkedAt,methodology:`${requirementCoverage.methodology} Evidence migrated only after asserting the current and legacy Exeter catalogue URL sets are exactly identical.`,note:requirementCoverage.note},resolve(root,'src/data/program-requirement-evidence.verified.json'))
process.stdout.write(`Exeter current catalogue: ${costs.length} fee states + ${requirements.length} requirement records migrated across an identical 223-URL identity set.\n`)
