import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { assertCompleteWordPressEnvelope, assertCompleteWordPressEnvelopes, decodeWordPressTitle, wordPressTotal, type WordPressEnvelope } from '../scripts/lib/wordpress-program-catalog'

const verify=async(evidencePath:string,auditPath:string,expectedTotal:number,expectedBachelor:number)=>{
  const envelope=JSON.parse(await readFile(resolve(process.cwd(),evidencePath),'utf8')) as WordPressEnvelope
  const audit=JSON.parse(await readFile(resolve(process.cwd(),auditPath),'utf8')) as {status:string;discoveredCount:number;verifiedCount:number;excludedCount:number;unresolvedCount:number}
  assert.doesNotThrow(()=>assertCompleteWordPressEnvelope(envelope))
  assert.equal(wordPressTotal(envelope),expectedTotal)
  assert.equal(audit.discoveredCount,expectedTotal)
  assert.equal(audit.verifiedCount,expectedBachelor)
  assert.equal(audit.discoveredCount,audit.verifiedCount+audit.excludedCount+audit.unresolvedCount)
  assert.equal(audit.status,'complete')
}

test('LASALLE official programme collection closes all BA, diploma and postgraduate posts',()=>verify('docs/catalog-evidence/lasalle/programmes-envelope.json','docs/lasalle-undergraduate-catalog-audit.json',36,16))
test('Colorado School of Mines official Academics collection closes every major and minor post',()=>verify('docs/catalog-evidence/colorado-mines/programs-envelope.json','docs/colorado-mines-undergraduate-catalog-audit.json',64,21))
test('Carleton official admissions collection closes all paginated program posts',()=>verifyPaginatedCarleton())
test('WordPress titles preserve human-readable ampersands',()=>assert.equal(decodeWordPressTitle('Applied Mathematics &amp; Statistics Major'),'Applied Mathematics & Statistics Major'))

async function verifyPaginatedCarleton(){
  const pages=await Promise.all(['docs/catalog-evidence/carleton/programs-envelope.json','docs/catalog-evidence/carleton/programs-envelope-page-2.json'].map(async path=>JSON.parse(await readFile(resolve(process.cwd(),path),'utf8')) as WordPressEnvelope))
  const rows=assertCompleteWordPressEnvelopes(pages)
  const audit=JSON.parse(await readFile(resolve(process.cwd(),'docs/carleton-undergraduate-catalog-audit.json'),'utf8')) as {status:string;discoveredCount:number;verifiedCount:number;excludedCount:number;unresolvedCount:number}
  assert.equal(rows.length,132)
  assert.equal(audit.discoveredCount,132)
  assert.equal(audit.discoveredCount,audit.verifiedCount+audit.excludedCount+audit.unresolvedCount)
  assert.equal(audit.unresolvedCount,0)
  assert.equal(audit.status,'complete')
}

test('Mines Quantum Systems Engineering bachelor identity has exact official credential evidence',async()=>{
  const html=await readFile(resolve(process.cwd(),'docs/catalog-evidence/colorado-mines/quantum-systems-engineering.html'),'utf8')
  assert.match(html,/Bachelor of Science in Quantum Systems Engineering/i)
  assert.match(html,/Bachelor(?:&#8217;|&rsquo;|'|’)s Degree in Quantum Systems Engineering/i)
})

test('WordPress paginated validation rejects duplicate post IDs across pages',()=>{
  const headers={'X-WP-Total':2,'X-WP-TotalPages':2}
  const row={id:1,slug:'one',type:'program',link:'https://example.edu/one',title:{rendered:'One'}}
  assert.throws(()=>assertCompleteWordPressEnvelopes([{status:200,headers,body:[row]},{status:200,headers,body:[row]}]),/duplicate post IDs/)
})
