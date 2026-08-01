import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ProgramRequirementEvidence } from '../src/types'
import { importCatalogReconciliations, type CatalogReconciliation } from './lib/catalog-reconciliation'
import { importCostReconciliation } from './lib/cost-reconciliation'
import { importRequirementReconciliation } from './lib/requirement-reconciliation'

type FieldStage={
  schoolId:string
  checkedAt:string
  catalogProgramCount:number
  costs:Parameters<typeof importCostReconciliation>[0]['records']
  requirements:Parameters<typeof importRequirementReconciliation>[0]['records']
  costUnresolved:Parameters<typeof importCostReconciliation>[0]['unresolved']
  requirementUnresolved:Parameters<typeof importRequirementReconciliation>[0]['unresolved']
  requiredFields:ProgramRequirementEvidence['field'][]
  methodology:string
  note:string
}

const root=process.cwd()
const catalogPath=process.argv.find(argument=>argument.startsWith('--catalog='))?.slice('--catalog='.length)
const fieldsPath=process.argv.find(argument=>argument.startsWith('--fields='))?.slice('--fields='.length)
if(!catalogPath||!fieldsPath)throw new Error('Usage: tsx scripts/import-staged-institution-evidence.ts --catalog=<catalog.json> --fields=<fields.json>')

const catalog=JSON.parse(await readFile(resolve(root,catalogPath),'utf8')) as CatalogReconciliation
const fields=JSON.parse(await readFile(resolve(root,fieldsPath),'utf8')) as FieldStage
if(catalog.schoolId!==fields.schoolId)throw new Error(`Staging school mismatch: ${catalog.schoolId} != ${fields.schoolId}`)
if(catalog.records.length!==fields.catalogProgramCount)throw new Error(`${catalog.schoolId}: staged field denominator differs from catalog.`)

await importCatalogReconciliations([catalog])
await importCostReconciliation({schoolId:fields.schoolId,records:fields.costs,unresolved:fields.costUnresolved,catalogProgramCount:fields.catalogProgramCount,checkedAt:fields.checkedAt,methodology:fields.methodology,note:fields.note,excludedCount:0},resolve(root,'src/data/program-cost-evidence.verified.json'))
await importRequirementReconciliation({schoolId:fields.schoolId,records:fields.requirements,unresolved:fields.requirementUnresolved,catalogProgramCount:fields.catalogProgramCount,applicableProgramCount:fields.catalogProgramCount,notApplicableProgramCount:0,requiredFields:fields.requiredFields,checkedAt:fields.checkedAt,methodology:fields.methodology,note:fields.note},resolve(root,'src/data/program-requirement-evidence.verified.json'))

process.stdout.write(`Imported ${catalog.schoolId}: ${catalog.records.length} exact identities, ${fields.costs.length} fee states and ${fields.requirements.length} requirement states.\n`)
