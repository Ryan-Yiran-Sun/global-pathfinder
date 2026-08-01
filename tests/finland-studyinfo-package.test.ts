import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import type { ProgramRequirementEvidence } from '../src/types'

const path='docs/import-packages/finland-studyinfo-2026-2027.json'
const fields:ProgramRequirementEvidence['field'][]=['academic','subject-prerequisites','language','portfolio-interview','application-rounds']

test('Finnish Studyinfo package closes every official denominator and field slot',async()=>{
  const value=JSON.parse(await readFile(path,'utf8')) as {catalogs:Array<{schoolId:string;discoveredCount:number;records:Array<{canonicalProgramKey?:string}>;exclusions:unknown[];unresolved:unknown[]}>;costs:Array<{schoolId:string;catalogProgramCount:number;records:Array<{canonicalProgramKey:string}>;unresolved:unknown[]}>;requirements:Array<{schoolId:string;catalogProgramCount:number;records:ProgramRequirementEvidence[];unresolved:unknown[]}>}
  assert.equal(value.catalogs.length,4)
  for(const catalog of value.catalogs){
    assert.equal(catalog.discoveredCount,catalog.records.length+catalog.exclusions.length+catalog.unresolved.length)
    assert.equal(catalog.unresolved.length,0)
    assert.equal(new Set(catalog.records.map(record=>record.canonicalProgramKey)).size,catalog.records.length)
    const cost=value.costs.find(item=>item.schoolId===catalog.schoolId)!
    assert.equal(cost.catalogProgramCount,catalog.records.length)
    assert.equal(cost.records.length,catalog.records.length)
    assert.equal(cost.unresolved.length,0)
    assert.deepEqual(new Set(cost.records.map(record=>record.canonicalProgramKey)),new Set(catalog.records.map(record=>record.canonicalProgramKey)))
    const requirement=value.requirements.find(item=>item.schoolId===catalog.schoolId)!
    assert.equal(requirement.catalogProgramCount,catalog.records.length)
    assert.equal(requirement.records.length,catalog.records.length*fields.length)
    assert.equal(requirement.unresolved.length,0)
    for(const key of catalog.records.map(record=>record.canonicalProgramKey!))assert.deepEqual([...new Set(requirement.records.filter(record=>record.canonicalProgramKey===key).map(record=>record.field))].sort(),[...fields].sort())
  }
})
