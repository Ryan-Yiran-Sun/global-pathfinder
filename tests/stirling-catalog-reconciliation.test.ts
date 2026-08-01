import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { parseStirlingUndergraduateListing } from '../scripts/lib/stirling-catalog-reconciliation'

test('Stirling active undergraduate listing exposes 63 exact course cards with delivery metadata',async()=>{
  const html=await readFile(resolve(process.cwd(),'docs/catalog-evidence/stirling/undergraduate-listing.html'),'utf8')
  const rows=parseStirlingUndergraduateListing(html,'https://www.stir.ac.uk/courses/undergraduate-listing/')
  assert.equal(rows.length,63)
  assert.equal(new Set(rows.map(row=>row.programUrl)).size,63)
  assert.ok(rows.some(row=>row.officialName==='BAcc (Hons) Accountancy'&&row.startDates.includes('September 2026')&&row.deliveryModes.includes('on campus')))
  assert.ok(rows.some(row=>row.officialName==='BSc Professional Practice'&&row.studyModes.includes('part time')&&row.deliveryModes.includes('online')))
  assert.ok(!rows.some(row=>/^Withdrawn/i.test(row.officialName)))
})
