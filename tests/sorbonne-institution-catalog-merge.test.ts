import assert from 'node:assert/strict'
import test from 'node:test'
import merged from '../docs/staging/france-catalog-batch/catalog-france-4.catalog-reconciliation.json' with {type:'json'}
test('Sorbonne institution merge closes all faculty route rows without double-counting pathways',()=>{
  assert.equal(merged.discoveredCount,151)
  assert.equal(merged.records.length,128)
  assert.equal(merged.exclusions.length,23)
  assert.equal(merged.unresolved.length,0)
  assert.equal(merged.records.length+merged.exclusions.length+merged.unresolved.length,merged.discoveredCount)
  assert.equal(new Set(merged.records.map(row=>row.canonicalProgramKey||row.programUrl)).size,merged.records.length)
})
