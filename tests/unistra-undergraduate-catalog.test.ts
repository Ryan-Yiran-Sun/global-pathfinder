import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { parseUnistraLicencePages } from '../scripts/lib/unistra-ametys-catalog-reconciliation'
test('Unistra official Licence facet reconciles all 41 unique results',async()=>{
 const pages=await Promise.all([0,2].map(page=>readFile(`docs/catalog-evidence/unistra/licence-results-${page}.html`,'utf8'))),rows=parseUnistraLicencePages(pages)
 assert.equal(rows.length,41);assert.equal(new Set(rows.map(row=>row.programUrl)).size,41);assert.ok(rows.some(row=>row.officialName==='Licence Informatique'))
})
