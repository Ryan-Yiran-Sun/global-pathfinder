import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { resolve } from 'node:path'
import { parseNeomaUndergraduateCards } from '../scripts/lib/neoma-catalog-reconciliation'

test('NEOMA official undergraduate page reconciles all three named program cards',async()=>{
  const html=await readFile(resolve(process.cwd(),'docs/catalog-evidence/neoma/undergraduate-programmes.html'),'utf8')
  const rows=parseNeomaUndergraduateCards(html,'https://neoma-bs.com/undergraduate-programmes')
  assert.deepEqual(rows.map(row=>row.officialName),['Global BBA','TEMA','Bachelor in Services Management'])
  assert.equal(new Set(rows.map(row=>row.programUrl)).size,3)
})
