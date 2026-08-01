import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { parseConcordiaFields } from '../scripts/adapters/concordia-program-fields'

test('Concordia exact pages separate academic, subject, selection and deadline evidence',async()=>{
  const root=resolve(process.cwd(),'docs/catalog-evidence/canada/concordia/programs')
  const anthropology=parseConcordiaFields(await readFile(resolve(root,'anthropology.official.html'),'utf8'))
  assert.match(anthropology.academic,/High School:\s*B-/i)
  assert.equal(anthropology.selection,'')
  assert.match(anthropology.rounds,/March 1/i)
  assert.match(anthropology.rounds,/February 1/i)
  const biophysics=parseConcordiaFields(await readFile(resolve(root,'biophysics.official.html'),'utf8'))
  assert.match(biophysics.subjects,/math/i)
  const acting=parseConcordiaFields(await readFile(resolve(root,'acting-theatre.official.html'),'utf8'))
  assert.match(acting.selection,/interview|audition|video assignment/i)
})
