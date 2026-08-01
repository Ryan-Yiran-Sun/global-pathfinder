import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { test } from 'node:test'

type Row={name:string;url:string;degreeType:string}
test('UCalgary complete Undergraduate / All-results view closes all 100 exact rows',async()=>{
  const snapshot=JSON.parse(await readFile(resolve(process.cwd(),'docs/catalog-evidence/ucalgary/undergraduate-program-finder.official.json'),'utf8')) as {filters:{itemsPerPage:string;undergraduateTag:string};records:Row[]}
  const accepted=snapshot.records.filter(row=>/\bBachelor\b/i.test(row.degreeType)||row.name==='Undeclared (Arts)')
  const excluded=snapshot.records.filter(row=>!/\bBachelor\b/i.test(row.degreeType)&&row.name!=='Undeclared (Arts)')
  assert.equal(snapshot.filters.itemsPerPage,'All');assert.equal(snapshot.filters.undergraduateTag,'1258');assert.equal(snapshot.records.length,100);assert.equal(new Set(snapshot.records.map(row=>row.url)).size,100);assert.equal(accepted.length,93);assert.equal(excluded.length,7)
  assert.deepEqual(excluded.map(row=>row.degreeType).sort(),['Doctor of Medicine (MD)','Doctor of Veterinary Medicine (DVM)','Juris Doctor (JD)','Master of Architecture (MArch)','Master of Environmental Design (MEDes)','Master of Landscape Architecture (MLA)','Master of Planning (MPlan)'].sort())
  assert.ok(snapshot.records.some(row=>row.name==='Communication and Media Studies'&&row.degreeType.includes('Bachelor of Communication and Media Studies')))
})
