import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { classifyCoursedogProgram, parseCoursedogBootstrap } from '../scripts/lib/coursedog-catalog-reconciliation'

test('Stevens Coursedog bootstrap retains the active catalog and institution-maintained search filter',async()=>{
  const html=await readFile(resolve(process.cwd(),'docs/catalog-evidence/stevens/programs-index.html'),'utf8')
  const bootstrap=parseCoursedogBootstrap(html)
  assert.equal(bootstrap.school,'stevens_workday')
  assert.equal(bootstrap.schoolDisplayName,'Stevens Institute of Technology')
  assert.equal(bootstrap.catalogDisplayName,'2026-2027 Academic Catalog')
  assert.equal(bootstrap.effectiveDatesRange,'2026-09-01')
  assert.ok(Array.isArray(bootstrap.programsFilters.filters))
  assert.ok((bootstrap.programsFilters.filters as unknown[]).length>10)
})

test('Coursedog classification keeps explicit bachelor degrees and excludes graduate engineer routes',()=>{
  assert.equal(classifyCoursedogProgram({programGroupId:'a',catalogDisplayName:'Bachelor of Science in Computer Science',degreeDesignation:'Bachelor of Science',level:'Undergraduate',type:'Major'}).kind,'bachelor')
  assert.deepEqual(classifyCoursedogProgram({programGroupId:'q',catalogDisplayName:'Bachelor of Science - Business in Quantitative Finance',degreeDesignation:'3-17',level:'Undergraduate',type:'Major'}),{kind:'bachelor',officialName:'Bachelor of Science - Business in Quantitative Finance',degreeType:'Bachelor of Science'})
  assert.equal(classifyCoursedogProgram({programGroupId:'b',catalogDisplayName:'Degree of Engineer in Computer Science',degreeDesignation:'Engineer Degree',level:'Graduate',type:'Degree'}).kind,'exclude')
  assert.equal(classifyCoursedogProgram({programGroupId:'c',catalogDisplayName:'Cybersecurity Minor',degreeDesignation:'Minor',level:'Undergraduate',type:'Minor'}).kind,'exclude')
})

test('Stevens official filtered search denominator is fully accounted for',async()=>{
  const search=JSON.parse(await readFile(resolve(process.cwd(),'docs/catalog-evidence/stevens/programs-search.json'),'utf8')) as {listLength:number;data:Array<{programGroupId:string}>}
  const audit=JSON.parse(await readFile(resolve(process.cwd(),'docs/stevens-undergraduate-catalog-audit.json'),'utf8')) as {status:string;discoveredCount:number;verifiedCount:number;excludedCount:number;unresolvedCount:number}
  assert.equal(search.listLength,search.data.length)
  assert.equal(new Set(search.data.map(row=>row.programGroupId)).size,search.listLength)
  assert.equal(audit.discoveredCount,audit.verifiedCount+audit.excludedCount+audit.unresolvedCount)
  assert.equal(audit.unresolvedCount,0)
  assert.equal(audit.status,'complete')
})
