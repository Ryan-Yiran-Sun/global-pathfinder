import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import test from 'node:test'
import { parseBirminghamCourseCards, parseBirminghamExactPage, parseBirminghamSubjectUrls } from '../scripts/adapters/birmingham-undergraduate-catalog'

test('Birmingham official subject index exposes its full 44-subject denominator',async()=>{
  const html=await readFile(resolve('docs/catalog-evidence/united-kingdom/birmingham/undergraduate-subjects.official.html'),'utf8')
  assert.equal(parseBirminghamSubjectUrls(html).length,44)
})

test('Birmingham subject cards retain exact course, campus and UCAS identity',async()=>{
  const html=await readFile(resolve('docs/catalog-evidence/united-kingdom/birmingham/subjects/01-https-www-birmingham-ac-uk-study-undergraduate-subjects-accounting-and-finance-courses.official.html'),'utf8')
  const rows=parseBirminghamCourseCards(html,'https://www.birmingham.ac.uk/study/undergraduate/subjects/accounting-and-finance-courses')
  assert(rows.some(row=>row.officialName==='Accounting and Finance BSc'&&row.ucasCode==='N400'))
  assert(rows.some(row=>row.officialName.includes('(Dubai)')&&row.programUrl.includes('/dubai/')))
})

test('Birmingham exact course pages must confirm an undergraduate identity',async()=>{
  const html=await readFile(resolve('docs/catalog-evidence/united-kingdom/birmingham/programs/001-accounting-and-finance-bsc.official.html'),'utf8')
  assert.equal(parseBirminghamExactPage(html)?.heading,'Accounting and Finance BSc')
})
