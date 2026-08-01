import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { test } from 'node:test'

type Row={name:string;degrees:string;url:string}
test('Binghamton official program finder closes every exact Undergraduate-linked row',async()=>{
  const snapshot=JSON.parse(await readFile(resolve(process.cwd(),'docs/catalog-evidence/binghamton/undergraduate-program-finder.official.json'),'utf8')) as {records:Row[]}
  const bachelor=/^(?:.*?,\s*)?(?:BA|BS|BFA|BSW|MusB)(?:,|$)/
  assert.equal(snapshot.records.length,73);assert.equal(new Set(snapshot.records.map(row=>row.url)).size,73);assert.equal(snapshot.records.filter(row=>bachelor.test(row.degrees)).length,53)
  assert.ok(snapshot.records.some(row=>row.name==='Cinema'&&row.degrees==='BA, MFA, Minor'));assert.ok(snapshot.records.some(row=>row.name==='Music'&&row.degrees==='BA, MM, Minor, MusB'));assert.ok(snapshot.records.some(row=>row.name==='Digital and Data Studies'&&row.degrees==='Minor'))
})
