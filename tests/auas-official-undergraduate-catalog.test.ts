import assert from 'node:assert/strict'
import test from 'node:test'
import { buildAuasCatalog } from '../scripts/adapters/auas-official-undergraduate-catalog'
const variant=(identifier:string)=>({identifier,name:identifier,slug:identifier.toLowerCase(),language:'en',mode:'full-time',duration:'P4Y',credits:240})
test('AUAS API denominator retains bachelor variants and excludes other levels',()=>{const c=buildAuasCatalog([{identifier:'B',name:'Bachelor',level:'bachelor',variants:[variant('B1'),variant('B2')]},{identifier:'M',name:'Master',level:'master',variants:[variant('M1')]}],'2026-07-30');assert.equal(c.discoveredCount,3);assert.equal(c.records.length,2);assert.equal(c.exclusions.length,1);assert.equal(c.unresolved.length,0);assert.equal(c.records[0].teachingLanguage?.[0],'English')})
