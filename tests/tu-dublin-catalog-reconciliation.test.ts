import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { parseTuDublinUndergraduateDirectory } from '../scripts/lib/tu-dublin-catalog-reconciliation'

test('TU Dublin official undergraduate A-Z exposes 214 unique exact course URLs',async()=>{
  const rows=parseTuDublinUndergraduateDirectory(await readFile(resolve(process.cwd(),'docs/catalog-evidence/tu-dublin/a-z-courses.html'),'utf8'),'https://www.tudublin.ie/study/a-z-courses/')
  assert.equal(rows.length,214)
  assert.equal(new Set(rows.map(row=>row.programUrl)).size,214)
  assert.ok(rows.some(row=>row.officialName==='Architecture (TU832)'))
  assert.ok(rows.some(row=>row.officialName==='Extended International Foundation (TU695)'))
})
