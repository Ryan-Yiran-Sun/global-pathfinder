import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { parseParisSaclayLicenceDirectory } from '../scripts/lib/paris-saclay-catalog-reconciliation'
test('Paris-Saclay official Licence directory reconciles all 19 cards',async()=>{
 const rows=parseParisSaclayLicenceDirectory(await readFile('docs/catalog-evidence/paris-saclay/licence.html','utf8'))
 assert.equal(rows.length,19);assert.equal(new Set(rows.map(row=>row.programUrl)).size,19)
 assert.ok(rows.some(row=>row.officialName==='Informatique'));assert.ok(rows.some(row=>row.officialName==='Sciences de la Vie'))
})
