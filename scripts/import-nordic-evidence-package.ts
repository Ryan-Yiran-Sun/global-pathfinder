import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ProgramRequirementEvidence } from '../src/types'
import { importCatalogReconciliations, type CatalogReconciliation } from './lib/catalog-reconciliation'
import { importCostReconciliation, type CostReconciliation } from './lib/cost-reconciliation'
import { importRequirementReconciliation, type RequirementReconciliation } from './lib/requirement-reconciliation'

type Package={
  catalogs:CatalogReconciliation[]
  costs:CostReconciliation[]
  requirements:Array<Omit<RequirementReconciliation,'requiredFields'> & {requiredFields:ProgramRequirementEvidence['field'][]}>
}

const main=async()=>{
  const input=process.argv.find(argument=>argument.startsWith('--input='))?.slice('--input='.length)
  if(!input)throw new Error('Usage: tsx scripts/import-nordic-evidence-package.ts --input=docs/import-packages/package.json')
  const payload=JSON.parse(await readFile(resolve(process.cwd(),input),'utf8')) as Package
  await importCatalogReconciliations(payload.catalogs)
  for(const result of payload.costs)await importCostReconciliation(result,resolve(process.cwd(),'src/data/program-cost-evidence.verified.json'))
  for(const result of payload.requirements)await importRequirementReconciliation(result,resolve(process.cwd(),'src/data/program-requirement-evidence.verified.json'))
  process.stdout.write(`Imported ${payload.catalogs.length} institution catalogs, ${payload.costs.reduce((sum,item)=>sum+item.records.length,0)} fee records and ${payload.requirements.reduce((sum,item)=>sum+item.records.length,0)} requirement records.\n`)
}

await main()
