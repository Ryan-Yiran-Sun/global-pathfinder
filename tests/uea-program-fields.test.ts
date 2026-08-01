import assert from 'node:assert/strict'
import test from 'node:test'
import { buildUeaProgramFields } from '../scripts/adapters/uea-program-fields'

test('UEA exact pages close every fee and five-field admissions slot', async()=>{const result=await buildUeaProgramFields();assert.equal(result.costs.length,374);assert.equal(result.requirements.length,1870);assert.equal(new Set(result.costs.map(x=>x.canonicalProgramKey)).size,374);assert.equal(new Set(result.requirements.map(x=>`${x.canonicalProgramKey}::${x.field}`)).size,1870);const economics=result.requirements.filter(x=>x.officialName==='BSc (Hons) Economics — L100');assert.equal(economics.length,5);assert.ok(economics.some(x=>x.field==='academic'&&/ABB|Typical Offer/i.test(x.detail)));assert.ok(result.requirements.some(x=>x.field==='language'&&/IELTS/i.test(x.detail)));assert.ok(result.requirements.some(x=>x.field==='portfolio-interview'&&x.status==='verified-applicable'))})
