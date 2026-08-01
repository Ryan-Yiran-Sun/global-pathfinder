import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { ontarioTechDegreeType, ontarioTechExclusionReason, parseOntarioTechDirectorySnapshot } from '../scripts/lib/ontario-tech-catalog-reconciliation'

const snapshotPath=resolve(process.cwd(),'docs/catalog-evidence/ontario-tech/program-directory.official.json')
test('Ontario Tech official program finder closes all 147 rows without guessing from navigation',async()=>{
  const rows=parseOntarioTechDirectorySnapshot(await readFile(snapshotPath,'utf8'));const exclusions=rows.filter(ontarioTechExclusionReason);const accepted=rows.filter(row=>!ontarioTechExclusionReason(row))
  assert.equal(rows.length,147);assert.equal(accepted.length,142);assert.equal(exclusions.length,5);assert.equal(rows.filter(row=>row.type==='1').length,113);assert.equal(rows.filter(row=>row.type==='1,3').length,34);assert.ok(accepted.every(row=>Boolean(ontarioTechDegreeType(row))))
  assert.deepEqual(exclusions.map(row=>row.name).sort(),['Artificial Intelligence Engineering*','Business Analytics and Artificial Intelligence*','Facilitating Adult Learning with Technology - Undergraduate Diploma','Pre-Engineering','Public Policy - Undergraduate Diploma'].sort())
})
test('Ontario Tech keeps exact media and transfer degree routes as distinct program identities',async()=>{
  const rows=parseOntarioTechDirectorySnapshot(await readFile(snapshotPath,'utf8'))
  assert.ok(rows.some(row=>row.name==='Communication and Digital Media Studies'&&row.type==='1'));assert.ok(rows.some(row=>row.name==='Communication and Digital Media Studies - Advanced Entry'&&row.type==='1,3'));assert.ok(rows.some(row=>row.name==='Strategic Communication, Social Media and Society'&&ontarioTechDegreeType(row)==='Bachelor of Arts (Honours)'))
})
