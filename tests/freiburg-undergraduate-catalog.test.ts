import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import test from 'node:test'
import { classifyFreiburgStudies } from '../scripts/adapters/freiburg-undergraduate-catalog'

test('Freiburg reconciles all official Study Search API rows',async()=>{
  const payload=JSON.parse(await readFile(resolve(process.cwd(),'docs/catalog-evidence/freiburg/studies.official.json'),'utf8'))
  const {verified,exclusions}=classifyFreiburgStudies(payload)
  assert.equal(payload.data.length,348)
  assert.equal(verified.length,110)
  assert.equal(exclusions.length,238)
  assert.equal(payload.data.length,verified.length+exclusions.length)
  assert.equal(verified.some((row:{nameen:string})=>row.nameen==='Media and Cultural Studies'),true)
  assert.equal(verified.some((row:{abschlussid:number})=>row.abschlussid===13),false)
})
