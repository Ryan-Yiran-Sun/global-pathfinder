import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { test } from 'node:test'

type Row=[number,string,string]
const bachelorToken=/\((BComm|BScDH|BEnvSC|BEnvST|BRMCD|BJazz|BAIS|BCSc|BEnvD|BHSc|BHSt|BKin|BMid|BMus|BFA|BEd|BPE|BRT|BSW|BSc|BN|BA)(?=[),\s])/i
test('Manitoba complete Undergraduate Coveo view closes all 148 results',async()=>{
  const snapshot=JSON.parse(await readFile(resolve(process.cwd(),'docs/catalog-evidence/umanitoba/undergraduate-program-finder.official.json'),'utf8')) as {filters:{levelOfStudy:string;loadedResults:number;totalResults:number};records:Row[]}
  const accepted=snapshot.records.filter(([,name])=>bachelorToken.test(name)||/^Bachelor of /i.test(name)||name==='University 1')
  const excluded=snapshot.records.filter(row=>!accepted.includes(row))
  assert.equal(snapshot.filters.levelOfStudy,'Undergraduate')
  assert.equal(snapshot.filters.loadedResults,148)
  assert.equal(snapshot.filters.totalResults,148)
  assert.equal(snapshot.records.length,148)
  assert.equal(new Set(snapshot.records.map(([, ,path])=>path)).size,148)
  assert.equal(accepted.length,106)
  assert.equal(excluded.length,42)
  assert.ok(accepted.some(([,name])=>name==='Medicine (BSc Med)'))
  assert.ok(excluded.some(([,name])=>name==='Medicine (MD/MSc) | Faculty of Graduate and Postdoctoral Studies'))
})
