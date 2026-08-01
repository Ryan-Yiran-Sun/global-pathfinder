import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import test from 'node:test'

const require=createRequire(import.meta.url)
const {readEvidenceAsset,resolveEvidenceAsset}=require('../electron/evidence.cjs') as {
  readEvidenceAsset:(assetPath:string,evidenceRoot?:string)=>Promise<string>
  resolveEvidenceAsset:(assetPath:string,evidenceRoot?:string)=>string
}
const evidenceRoot=resolve(import.meta.dirname,'../public/data/evidence/schools')

test('desktop evidence bridge reads packaged evidence paths',async()=>{
  const json=await readEvidenceAsset('data/evidence/schools/aalto.json',evidenceRoot)
  const evidence=JSON.parse(json) as {identities:unknown[]}
  assert.equal(evidence.identities.length>0,true)
})

test('desktop evidence bridge rejects paths outside the evidence directory',()=>{
  assert.throws(()=>resolveEvidenceAsset('../package.json',evidenceRoot),/not allowed/)
  assert.throws(()=>resolveEvidenceAsset('data/evidence/schools/../../package.json',evidenceRoot),/not allowed/)
  assert.throws(()=>resolveEvidenceAsset('data/evidence/manifest.json',evidenceRoot),/not allowed/)
})
