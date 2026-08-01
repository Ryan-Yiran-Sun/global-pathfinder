import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { test } from 'node:test'
import type { UndergraduateProgramIdentity } from '../src/types'
import { canonicalCatalogUrl } from '../scripts/lib/catalog-reconciliation'
import { parseExeterEnglishProfile, parseExeterProgramPage } from '../scripts/lib/exeter-program-page-evidence'

type Snapshot={records:UndergraduateProgramIdentity[]}
const root=process.cwd()
const evidencePath=(url:string)=>resolve(root,'docs/catalog-evidence/exeter/program-pages',`${createHash('sha1').update(canonicalCatalogUrl(url)).digest('hex').slice(0,12)}.html`)

test('Exeter exact pages expose complete fee and eligibility classifications without averaging',async()=>{
  const snapshot=JSON.parse(await readFile(resolve(root,'src/data/program-identities.verified.json'),'utf8')) as Snapshot
  const identities=snapshot.records.filter(record=>record.schoolId==='catalog-united-kingdom-14')
  const pages=await Promise.all(identities.map(async identity=>({identity,evidence:parseExeterProgramPage(await readFile(evidencePath(identity.programUrl),'utf8'))})))
  assert.equal(pages.length,223)
  assert.equal(pages.filter(item=>item.evidence.fee.kind==='annual').length,199)
  assert.equal(pages.filter(item=>item.evidence.fee.kind==='total-program').length,1)
  assert.equal(pages.filter(item=>item.evidence.eligibility==='international-not-applicable').length,20)
  assert.equal(pages.filter(item=>item.evidence.eligibility==='zjut-restricted').length,3)
  assert.equal(pages.filter(item=>item.evidence.eligibility==='brickfields-restricted').length,1)
  assert.equal(pages.filter(item=>item.evidence.selectionPublished).length,7)
  assert.equal(pages.filter(item=>!item.evidence.academicStatement).length,0)
})

test('Exeter language profiles retain current score rows from their official profile pages',async()=>{
  for(const profile of ['b1','b2','b3','f','g']){
    const rows=parseExeterEnglishProfile(await readFile(resolve(root,`docs/requirement-evidence/exeter/shared/english-profile-${profile}.html`),'utf8'))
    assert.ok(rows.some(row=>/IELTS Academic/i.test(row.test)))
    assert.ok(rows.some(row=>/TOEFL iBT/i.test(row.test)))
    assert.ok(rows.some(row=>/Pearson Test of English/i.test(row.test)))
    assert.ok(rows.some(row=>/Duolingo English Test/i.test(row.test)))
  }
})
