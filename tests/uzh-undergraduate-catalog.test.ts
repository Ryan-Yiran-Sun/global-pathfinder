import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { parseUzhBachelorDirectory } from '../scripts/adapters/uzh-undergraduate-catalog'

test('UZH official Bachelor directory separates degree-forming programmes from minor-only routes',async()=>{
  const rows=parseUzhBachelorDirectory(await readFile(resolve(process.cwd(),'docs/catalog-evidence/next-batch/uzh-bachelor.html'),'utf8')),verified=rows.filter(row=>row.types.includes('Mono')||row.types.includes('Major')),excluded=rows.filter(row=>!row.types.includes('Mono')&&!row.types.includes('Major'))
  assert.equal(rows.length,92);assert.equal(new Set(rows.map(row=>row.programUrl)).size,92);assert.equal(verified.length,62);assert.equal(excluded.length,30)
  assert.ok(verified.some(row=>row.officialName==='Kommunikationswissenschaft und Medienforschung'));assert.ok(excluded.some(row=>row.officialName==='Artificial Intelligence'))
})
