import assert from 'node:assert/strict'
import test from 'node:test'
import { buildUtrecht, buildVu, parseUtrechtBachelorDirectory, reconcileVuRows } from '../scripts/adapters/netherlands-dynamic-official-bachelor-catalogs'

test('Utrecht parser retains exact Bachelor award pages from the full Dutch directory',()=>{
  assert.deepEqual(parseUtrechtBachelorDirectory('<a href="/bachelors/aardwetenschappen" class="list-item__title">Aardwetenschappen</a><a href="/en/news/x" class="list-item__title">News</a>'),[{officialName:'Aardwetenschappen',programUrl:'https://www.uu.nl/bachelors/aardwetenschappen'}])
})

test('VU reconciliation excludes named tracks but retains parent Bachelor awards',()=>{
  const result=reconcileVuRows([{Title:'Communication and Information Studies',Url:'/en/education/bachelor/communication-and-information-studies'},{Title:'Applied Linguistics',Url:'/en/education/bachelor/communication-and-information-studies/track/applied-linguistics'}])
  assert.equal(result.accepted.length,1);assert.equal(result.exclusions.length,1);assert.match(result.exclusions[0].reason,/track/i)
})

test('dynamic catalog builders enforce official denominators and closed reconciliation',()=>{
  const uu=Array.from({length:59},(_,index)=>`<a href="/bachelors/program-${index}" class="list-item__title">Program ${index}</a>`).join('')
  const uuResult=buildUtrecht(uu,'2026-07-30');assert.equal(uuResult.discoveredCount,uuResult.records.length+uuResult.exclusions.length+uuResult.unresolved.length)
  const vuRows=Array.from({length:29},(_,index)=>({Title:`Program ${index}`,Url:index<4?`/en/education/bachelor/parent/track/track-${index}`:`/en/education/bachelor/program-${index}`,Details:['Bachelor']}))
  const vuResult=buildVu(JSON.stringify({'@odata.count':29,value:vuRows}),'2026-07-30');assert.equal(vuResult.records.length,25);assert.equal(vuResult.exclusions.length,4);assert.equal(vuResult.unresolved.length,0)
  assert.ok([...uuResult.records,...vuResult.records].every(item=>item.programUrl.startsWith('https://')))
})
