import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { parseErasmusBachelorPage, parseRadboudBachelorPage } from '../scripts/lib/drupal-study-finder-reconciliation'

test('Erasmus official finder reconciles its published 28 bachelor results',async()=>{
  const pages=await Promise.all(Array.from({length:3},(_,index)=>readFile(resolve(process.cwd(),`docs/catalog-evidence/erasmus/bachelor-overview/page-${String(index+1).padStart(2,'0')}.html`),'utf8').then(html=>parseErasmusBachelorPage(html,'https://www.eur.nl/en/education/bachelor/overview',index))))
  assert.deepEqual(pages.map(page=>page.rows.length),[10,10,8])
  assert.ok(pages.every(page=>page.publishedTotal===28))
  const rows=pages.flatMap(page=>page.rows)
  assert.equal(new Set(rows.map(row=>row.programUrl)).size,28)
  assert.ok(rows.some(row=>row.officialName==='International Bachelor Communication and Media'&&row.teachingLanguage.includes('English')))
})

test('Radboud official finder reconciles its published 52 bachelor results',async()=>{
  const pages=await Promise.all(Array.from({length:3},(_,index)=>readFile(resolve(process.cwd(),`docs/catalog-evidence/radboud/bachelor-overview/page-${String(index+1).padStart(2,'0')}.html`),'utf8').then(html=>parseRadboudBachelorPage(html,'https://www.ru.nl/en/education/bachelors/overview',index))))
  assert.deepEqual(pages.map(page=>page.rows.length),[20,20,12])
  assert.ok(pages.every(page=>page.publishedTotal===52))
  const rows=pages.flatMap(page=>page.rows)
  assert.equal(new Set(rows.map(row=>row.programUrl)).size,52)
  assert.equal(rows.filter(row=>row.officialName==='Psychology').length,2)
  assert.ok(rows.some(row=>row.officialName==='Artificial Intelligence'&&row.teachingLanguage.includes('English')))
})
