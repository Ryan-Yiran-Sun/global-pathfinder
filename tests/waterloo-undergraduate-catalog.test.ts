import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { classifyWaterlooDirectory, parseWaterlooDirectory } from '../scripts/lib/waterloo-catalog-reconciliation'
import { waterlooInternationalTuition } from '../scripts/adapters/waterloo-program-fields'

test('Waterloo official Programs A-Z closes every published display row',async()=>{
  const html=await readFile(resolve(process.cwd(),'docs/catalog-evidence/next-batch/waterloo-undergraduate.html'),'utf8'),rows=parseWaterlooDirectory(html,'https://uwaterloo.ca/future-students/programs'),result=classifyWaterlooDirectory(rows)
  assert.equal(rows.length,113);assert.equal(new Set(rows.map(row=>row.programUrl)).size,112);assert.equal(result.verified.length,101);assert.equal(result.excluded.length,12)
  assert.ok(result.verified.some(row=>row.officialName==='Honours Arts'&&row.annotation==='(28 majors available)'));assert.ok(result.verified.some(row=>row.officialName==='Communication Studies'&&row.annotation==='(two majors available)'));assert.ok(result.excluded.some(row=>row.officialName==='Business programs'));assert.ok(result.excluded.some(row=>row.officialName==='Bachelor of Arts'));assert.ok(result.excluded.some(row=>row.officialName==='Optometry'));assert.ok(result.excluded.some(row=>row.officialName==='Teaching'))
})

test('Waterloo international fees use exact official table groups rather than an institution average',()=>{
  assert.equal(waterlooInternationalTuition('Computer Science','Faculty of Mathematics').amount,73_000)
  assert.equal(waterlooInternationalTuition('Communication Studies','Faculty of Arts').amount,58_000)
  assert.equal(waterlooInternationalTuition('Computer Engineering','Faculty of Engineering').amount,75_000)
  assert.equal(waterlooInternationalTuition('Human Rights and Law (LLB)','').amount,undefined)
})
