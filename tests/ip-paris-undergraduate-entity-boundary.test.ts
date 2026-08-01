import assert from 'node:assert/strict'
import test from 'node:test'
import stage from '../docs/staging/france-catalog-batch/catalog-france-6.catalog-reconciliation.json' with {type:'json'}
test('IP Paris does not duplicate an École Polytechnique-delivered Bachelor',()=>{
 assert.equal(stage.discoveredCount,1)
 assert.equal(stage.records.length,0)
 assert.equal(stage.exclusions.length,1)
 assert.equal(stage.unresolved.length,0)
 assert.match(stage.exclusions[0].reason,/delivered by École Polytechnique/)
})
