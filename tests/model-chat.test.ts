import test from 'node:test'
import assert from 'node:assert/strict'
import { applyValidatedModelIntent, modelEndpointFor, validatedModelEvidence } from '../src/services/modelChat'
import { questions } from '../src/data/questions'
import { createProfile } from '../src/services/profile'

test('model endpoint accepts a base URL or a complete chat-completions URL',()=>{
  assert.equal(modelEndpointFor('https://api.openai.com/v1'),'https://api.openai.com/v1/chat/completions')
  assert.equal(modelEndpointFor('https://example.com/v1/'),'https://example.com/v1/chat/completions')
  assert.equal(modelEndpointFor('https://example.com/v1/chat/completions'),'https://example.com/v1/chat/completions')
})

test('model endpoint rejects a missing address',()=>{
  assert.throws(()=>modelEndpointFor('   '),/Missing endpoint/)
})

test('a model-resolved relative entry year becomes concrete validated evidence',()=>{
  const question=questions.find(item=>item.field==='entryYear')!
  const nextYear=new Date().getFullYear()+1
  assert.equal(validatedModelEvidence({normalizedEvidence:'明年开始本科',reply:'明白。',answerOnly:false,updates:[{field:'entryYear',value:nextYear,confidence:.98}]},question),String(nextYear))
})

test('unsafe or unrelated model updates cannot bypass deterministic evidence parsing',()=>{
  const question=questions.find(item=>item.field==='entryYear')!
  assert.equal(validatedModelEvidence({normalizedEvidence:'明年开始本科',reply:'明白。',answerOnly:false,updates:[{field:'budget',value:400000,confidence:.99}]},question),'明年开始本科')
  assert.equal(validatedModelEvidence({normalizedEvidence:'很久以后',reply:'明白。',answerOnly:false,updates:[{field:'entryYear',value:2099,confidence:.99}]},question),'很久以后')
})

test('a high-confidence exact model intent becomes a real profile input instead of cosmetic chat text',()=>{
  const next=applyValidatedModelIntent(createProfile(),{
    normalizedEvidence:'帮我看看牙医强的学校有哪些',reply:'明白。',answerOnly:false,
    updates:[{field:'majorInterests',value:['lifescience'],confidence:.94},{field:'proposedMajors',value:['Dentistry / Dental Surgery'],confidence:.98}],
  })
  assert.deepEqual(next.proposedMajors.value,['Dentistry / Dental Surgery'])
  assert.deepEqual(next.majorInterests.value,['lifescience'])
  assert.equal(next.proposedMajors.rawEvidence,'帮我看看牙医强的学校有哪些')
})
