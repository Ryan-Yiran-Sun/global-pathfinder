import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { parseAcadiaFields } from '../scripts/adapters/acadia-program-fields'

test('Acadia parser selects only the exact program international requirement block and fee class',async()=>{
  const root=resolve(process.cwd(),'docs/catalog-evidence/canada/acadia/programs')
  const computer=parseAcadiaFields(await readFile(resolve(root,'computer-science.official.html'),'utf8'))
  assert.equal(computer.key,'comp')
  assert.match(computer.subjects,/Precalculus Mathematics/i)
  assert.doesNotMatch(computer.subjects,/Chemistry/i)
  assert.equal(computer.regularFee,28466.86)
  assert.equal(computer.educationFee,29484.68)
  const music=parseAcadiaFields(await readFile(resolve(root,'music.official.html'),'utf8'))
  assert.match(music.selection,/music recommendations/i)
})
