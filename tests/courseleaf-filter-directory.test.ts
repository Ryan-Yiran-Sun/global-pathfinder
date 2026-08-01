import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { parseCourseLeafFilterDirectory, resolveCourseLeafFilterRule } from '../scripts/lib/courseleaf-filter-directory'

const cases=[
  {name:'Case Western',path:'docs/catalog-evidence/courseleaf-filter-batch/case-western/programs.html',origin:'https://bulletin.case.edu/academic-programs/',groups:[['Undergraduate'],['Bachelors']],minimum:50},
  {name:'Tulane',path:'docs/catalog-evidence/courseleaf-filter-batch/tulane/programs.html',origin:'https://catalog.tulane.edu/programs/',groups:[['Undergraduate – Newcomb-Tulane College','Undergraduate – School of Professional Advancement'],['Major']],minimum:70},
  {name:'NYU',path:'docs/catalog-evidence/courseleaf-filter-batch/nyu/programs.html',origin:'https://bulletins.nyu.edu/programs/',groups:[['Undergraduate'],['Bachelors']],minimum:200},
]

for(const candidate of cases)test(`${candidate.name} CourseLeaf filter directory closes its complete denominator`,async()=>{
  const html=await readFile(resolve(process.cwd(),candidate.path),'utf8')
  const rows=parseCourseLeafFilterDirectory(html,candidate.origin,resolveCourseLeafFilterRule(html,candidate.groups))
  const accepted=rows.filter(row=>row.classification==='accepted-bachelor')
  assert.ok(accepted.length>candidate.minimum)
  assert.ok(rows.length>accepted.length)
  assert.equal(new Set(rows.map(row=>row.url)).size,rows.length)
  assert.ok(rows.some(row=>row.classification==='excluded-non-bachelor'))
})

test('filter label resolution fails closed when the official denominator changes',()=>{
  assert.throws(()=>resolveCourseLeafFilterRule('<input id="filter_1"><label for="filter_1">Undergraduate</label>', [['Undergraduate'],['Bachelors']]),/missing required filter label group/)
})
