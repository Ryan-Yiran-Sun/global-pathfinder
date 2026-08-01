import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { classifyAaltoStudies } from '../scripts/adapters/aalto-undergraduate-catalog'
import { parseAaltoProgramFields } from '../scripts/adapters/aalto-program-fields'

test('Aalto official Study options API closes all structured degree levels',async()=>{
  const payload=JSON.parse(await readFile(resolve(process.cwd(),'docs/catalog-evidence/next-batch/aalto-studies-list.json'),'utf8')),result=classifyAaltoStudies(payload)
  assert.equal(payload.data.length,113);assert.equal(result.verified.length,11);assert.equal(result.excluded.length,102)
  assert.ok(result.verified.some(row=>row.name.startsWith('Design and Media')));assert.ok(result.verified.some(row=>row.name.startsWith('Technology, Business and Design')))
  assert.ok(result.excluded.every(row=>row.degreeType!=='bachelors'))
})

test('Aalto exact pages retain bachelor-stage tuition separately from master fees',async()=>{
  const technology=await readFile(resolve(process.cwd(),'docs/catalog-evidence/aalto/program-pages/003-data-science-bachelor-of-science-and-master-of-science-technology.html'),'utf8')
  const design=await readFile(resolve(process.cwd(),'docs/catalog-evidence/aalto/program-pages/008-design-and-media-bachelor-of-arts-and-master-of-arts-art-and-design.html'),'utf8')
  assert.equal(parseAaltoProgramFields(technology).bachelorFee,12_000)
  assert.equal(parseAaltoProgramFields(design).bachelorFee,15_000)
  assert.match(parseAaltoProgramFields(design).period,/7 Jan 2026/)
})
