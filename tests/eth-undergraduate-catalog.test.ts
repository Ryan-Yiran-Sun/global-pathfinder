import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { parseEthBachelorProgrammes } from '../scripts/adapters/eth-undergraduate-catalog'
import { parseEthGeneralFields } from '../scripts/adapters/eth-program-fields'

test('ETH official Bachelor directory closes all 23 programme links',async()=>{
  const html=await readFile(resolve(process.cwd(),'docs/catalog-evidence/next-batch/eth-bachelor-programmes.html'),'utf8'),rows=parseEthBachelorProgrammes(html)
  assert.equal(rows.length,23);assert.equal(new Set(rows.map(row=>row.programUrl)).size,23)
  assert.ok(rows.some(row=>row.officialName==='Computer Science'));assert.ok(rows.some(row=>row.officialName==='Human Medicine'));assert.ok(rows.some(row=>row.officialName==='Public Policy (Professional Officer)'))
})

test('ETH official common fields retain exact fee groups, German C1 and application window',async()=>{
  const dir=resolve(process.cwd(),'docs/requirement-evidence/eth'),html=await Promise.all(['tuition-fees-students.html','admission-prerequisites.html','language-requirements.html','how-to-apply.html'].map(file=>readFile(resolve(dir,file),'utf8'))),parsed=parseEthGeneralFields(...html as [string,string,string,string])
  assert.equal(parsed.simpleFee,730);assert.equal(parsed.foreignFee,2190);assert.equal(parsed.hasAdmissionRoutes,true);assert.equal(parsed.germanC1,true);assert.equal(parsed.applicationWindow,true)
})
