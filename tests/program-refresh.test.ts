import assert from 'node:assert/strict'
import test from 'node:test'
import { isRefreshableProgramUrl, refreshProgramsForReport } from '../src/services/programRefresh'

test('runtime refresh skips missing and non-HTTPS program URLs before invoking the desktop bridge',async()=>{
  assert.equal(isRefreshableProgramUrl('https://example.edu/program'),true)
  assert.equal(isRefreshableProgramUrl(''),false)
  assert.equal(isRefreshableProgramUrl('not-a-url'),false)
  assert.equal(isRefreshableProgramUrl('http://example.edu/program'),false)
  const results=await refreshProgramsForReport([
    {id:'missing',officialName:'Missing URL',programUrl:''},
    {id:'invalid',officialName:'Invalid URL',programUrl:'not-a-url'},
  ],'en')
  assert.deepEqual(results,[])
})
