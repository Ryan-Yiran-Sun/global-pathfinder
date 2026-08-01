import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { imperialPublishedTotal, parseEdinburghUndergraduateDirectory, parseImperialCourseDirectoryPage, parseLancasterUndergraduateDirectory } from '../scripts/lib/official-complete-course-directory'

test('Edinburgh 2027 Undergraduate A-Z closes every rendered programme row',async()=>{
  const html=await readFile(resolve(process.cwd(),'docs/catalog-evidence/next-batch/edinburgh-undergraduate-a-z.html'),'utf8')
  const rows=parseEdinburghUndergraduateDirectory(html,'https://study.ed.ac.uk/programmes/undergraduate-a-z')
  assert.equal(rows.length,349)
  assert.equal(new Set(rows.map(row=>row.programUrl)).size,349)
  assert.ok(rows.some(row=>row.officialName==='Computer Science BSc (Hons)'))
  assert.ok(rows.some(row=>row.officialName==='Accounting and Business MA (Hons)'&&row.studyLevel==='Undergraduate'))
})

test('Imperial Course Finder parser retains printed level and qualification',async()=>{
  const html=await readFile(resolve(process.cwd(),'docs/catalog-evidence/next-batch/imperial-courses.html'),'utf8')
  const rows=parseImperialCourseDirectoryPage(html,'https://www.imperial.ac.uk/study/courses/')
  assert.equal(imperialPublishedTotal(html),248)
  assert.equal(rows.length,12)
  assert.ok(rows.some(row=>row.officialName==='Aeronautical Engineering'&&row.studyLevel==='Undergraduate'&&row.degreeType==='MEng'))
  assert.ok(rows.some(row=>row.studyLevel==='Postgraduate taught'))
})

test('Lancaster embedded official directory closes the full 2027/28 undergraduate cohort',async()=>{
  const html=await readFile(resolve(process.cwd(),'docs/catalog-evidence/next-batch/lancaster-undergraduate.html'),'utf8')
  const rows=parseLancasterUndergraduateDirectory(html,'https://www.lancaster.ac.uk/study/undergraduate/courses/','27/28')
  assert.equal(rows.length,473)
  assert.equal(new Set(rows.map(row=>row.programUrl)).size,473)
  assert.equal(new Set(rows.map(row=>row.ucasCode)).size,473)
  assert.ok(rows.some(row=>row.officialName==='Advertising and Digital Marketing : BSc Hons'&&row.programUrl.endsWith('/advertising-and-digital-marketing-bsc-hons-n501/2027/')))
})
