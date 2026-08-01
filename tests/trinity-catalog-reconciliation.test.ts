import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { parseTrinityUndergraduateCatalog } from '../scripts/lib/trinity-catalog-reconciliation'

test('Trinity official undergraduate A-Z reconciles its complete 121-course denominator',async()=>{
  const html=await readFile(resolve(process.cwd(),'docs/catalog-platform-evidence/pages/032f40869b8500f9ab0accca894067d32938c41e.html'),'utf8')
  const {publishedTotal,rows}=parseTrinityUndergraduateCatalog(html,'https://www.tcd.ie/courses/undergraduate/a-z-of-ug-courses/')
  assert.equal(publishedTotal,121)
  assert.equal(rows.length,121)
  assert.equal(new Set(rows.map(row=>row.programUrl)).size,121)
  assert.deepEqual(rows.find(row=>row.officialName==='Acting'),{officialName:'Acting',programUrl:'https://www.tcd.ie/courses/undergraduate/courses/acting',duration:'3 Years Full-Time',publishedPlaces:16,details:['3 Years Full-Time','16 Places']})
  assert.ok(rows.some(row=>row.officialName==='Diploma in Acting and Theatre'&&row.duration==='1 Year Full-Time'))
  assert.ok(rows.some(row=>row.officialName==='Physical Sciences'&&row.details.includes('NFQ: Level 8')))
})
