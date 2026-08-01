import assert from 'node:assert/strict'
import test from 'node:test'
import { buildFranceSmallCatalog, franceSmallCatalogs } from '../scripts/adapters/france-small-undergraduate-catalogs'

test('five pending French small catalogs close their official denominators with zero unresolved',()=>{
  const results=franceSmallCatalogs.map(config=>buildFranceSmallCatalog(config,'2026-07-30'))
  assert.deepEqual(results.map(result=>[result.schoolId,result.discoveredCount,result.records.length,result.exclusions.length,result.unresolved.length]),[
    ['catalog-france-0',6,1,5,0],
    ['catalog-france-8',1,1,0,0],
    ['catalog-france-3',3,3,0,0],
    ['catalog-france-11',3,2,1,0],
    ['catalog-france-12',3,3,0,0],
  ])
  for(const result of results)assert.equal(result.discoveredCount,result.records.length+result.exclusions.length+result.unresolved.length)
})

test('tracks, certificates and non-undergraduate levels do not become duplicate Bachelor awards',()=>{
  const byId=new Map(franceSmallCatalogs.map(config=>[config.schoolId,buildFranceSmallCatalog(config,'2026-07-30')]))
  assert.deepEqual(byId.get('catalog-france-8')!.records.map(item=>item.officialName),['EDHEC International BBA'])
  assert.match(byId.get('catalog-france-11')!.exclusions[0].reason,/Certification/)
  assert.deepEqual(byId.get('catalog-france-3')!.records.map(item=>item.officialName),['Bachelor in Management (BSc)','Bachelor in Management, Science & Technology (BSc)','Bachelor in Politics, Economics & Management'])
  assert.equal(byId.get('catalog-france-0')!.records[0].officialName,'Bachelor of Science')
})
