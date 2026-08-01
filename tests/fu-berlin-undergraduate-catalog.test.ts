import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import test from 'node:test'
import { parseFuBerlinUndergraduateDirectory } from '../scripts/adapters/fu-berlin-undergraduate-catalog'

test('FU Berlin reconciles the complete official undergraduate directory',async()=>{
  const html=await readFile(resolve(process.cwd(),'docs/catalog-evidence/fu-berlin/undergraduate-directory.html'),'utf8')
  const result=parseFuBerlinUndergraduateDirectory(html)
  assert.equal(result.discovered.length,129)
  assert.equal(result.verified.length,127)
  assert.equal(result.exclusions.length,2)
  assert.equal(result.verified.some(row=>row.officialName==='Digital Media and Technology'),true)
  assert.equal(result.verified.filter(row=>/charite\.de/.test(row.url)).length,5)
  assert.equal(result.discovered.length,result.verified.length+result.exclusions.length)
})
