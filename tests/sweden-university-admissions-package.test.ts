import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { resolve } from 'node:path'
import type { ProgramCostEvidence, ProgramRequirementEvidence } from '../src/types'
import type { CatalogReconciliation } from '../scripts/lib/catalog-reconciliation'
import type { CostReconciliation } from '../scripts/lib/cost-reconciliation'
import type { RequirementReconciliation } from '../scripts/lib/requirement-reconciliation'
import { assertOfficialCatalogDomains } from '../scripts/lib/catalog-reconciliation'

const packagePath=resolve(process.cwd(),'docs/import-packages/sweden-university-admissions-2026-2027.json')
type Package={catalogs:CatalogReconciliation[];costs:CostReconciliation[];requirements:RequirementReconciliation[]}
type PageAudit={unresolvedCount:number;resolvedCount:number;records:Array<{identityConfirmed:boolean}>}

test('Swedish six-school package closes catalog, fee and five-field invariants',async()=>{
  const payload=JSON.parse(await readFile(packagePath,'utf8')) as Package
  assert.equal(payload.catalogs.length,6)
  assert.equal(payload.catalogs.reduce((sum,item)=>sum+item.records.length,0),411)
  for(const catalog of payload.catalogs){
    assert.doesNotThrow(()=>assertOfficialCatalogDomains(catalog))
    assert.equal(catalog.unresolved.length,0)
    assert.equal(catalog.discoveredCount,catalog.records.length+catalog.exclusions.length)
    assert.ok(catalog.records.length>0)
  }
  for(const cost of payload.costs){
    assert.equal(cost.unresolved.length,0)
    assert.equal(cost.catalogProgramCount,cost.records.length)
    assert.ok(cost.records.every((item:ProgramCostEvidence)=>item.currency==='SEK'||item.status==='not-applicable'))
  }
  for(const requirement of payload.requirements){
    assert.equal(requirement.unresolved.length,0)
    assert.equal(requirement.records.length,requirement.catalogProgramCount*5)
    const slots=new Set(requirement.records.map((item:ProgramRequirementEvidence)=>`${item.canonicalProgramKey}::${item.field}`))
    assert.equal(slots.size,requirement.records.length)
  }
})

test('every retained Swedish identity has an exact-page audit record',async()=>{
  const payload=JSON.parse(await readFile(packagePath,'utf8')) as Package
  for(const catalog of payload.catalogs){
    const publisher=new URL(catalog.records[0].canonicalProgramKey).pathname.split('/').filter(Boolean)[1]
    const audit=JSON.parse(await readFile(resolve(process.cwd(),`docs/requirement-evidence/sweden-university-admissions/${publisher}/exact-page-audit.json`),'utf8')) as PageAudit
    assert.equal(audit.unresolvedCount,0)
    assert.equal(audit.resolvedCount,catalog.records.length)
    assert.ok(audit.records.every(item=>item.identityConfirmed))
  }
})
