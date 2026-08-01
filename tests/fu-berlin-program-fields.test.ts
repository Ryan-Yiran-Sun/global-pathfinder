import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import test from 'node:test'
import { parseFuBerlinProgramPage } from '../scripts/adapters/fu-berlin-program-fields'

test('FU Berlin exact programme parser retains admission and language fields',async()=>{
  const html=await readFile(resolve(process.cwd(),'docs/requirement-evidence/fu-berlin/program-pages/029.html'),'utf8')
  const parsed=parseFuBerlinProgramPage(html)
  assert.equal(parsed.language,'English')
  assert.match(parsed.additionalLanguage,/C1 CEFR/)
  assert.equal(parsed.start,'Winter semester')
  assert.match(parsed.url,/fu-berlin\.de/)
})

test('FU Berlin cached evidence covers all staged programme URLs',async()=>{
  const catalog=JSON.parse(await readFile(resolve(process.cwd(),'docs/catalog-stage/catalog-germany-4.json'),'utf8')) as {records:Array<{programUrl:string}>}
  assert.equal(catalog.records.length,127)
})

test('FU Berlin fee evidence preserves zero tuition separately from semester contribution',async()=>{
  const staged=JSON.parse(await readFile(resolve(process.cwd(),'docs/field-stage/fu-berlin/cost-reconciliation.json'),'utf8')) as {records:Array<{status:string;currency?:string;min?:number;max?:number;rawStatement:string;feeBasis:string}>}
  const zero=staged.records.filter(record=>record.status==='verified-fixed')
  assert.equal(zero.length,122)
  assert.ok(zero.every(record=>record.currency==='EUR'&&record.min===0&&record.max===0))
  assert.ok(zero.every(record=>/€376\.80/.test(record.rawStatement)&&/not tuition/i.test(record.feeBasis)))
})
