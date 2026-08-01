import assert from 'node:assert/strict'
import test from 'node:test'
import { classifyFinnishOfferings } from '../scripts/adapters/finland-studyinfo-university-batch'

test('Finnish offering classifier keeps one canonical bachelor intake and explicitly excludes the duplicate',()=>{
  const base={oppilaitosOid:'school',koulutustyyppi:'yo',maksullisuustyypit:['lukuvuosimaksu']} as const
  const input=[
    {...base,koulutusOid:'education-1',toteutusOid:'offering-2027',nimi:{en:"Bachelor's Programme in Science, Autumn 2027"}},
    {...base,koulutusOid:'education-1',toteutusOid:'offering-2026',nimi:{en:"Bachelor's Programme in Science, Autumn 2026"}},
    {...base,koulutusOid:'education-2',toteutusOid:'doctoral',nimi:{en:'Doctoral Programme in Science'}},
  ]
  const result=classifyFinnishOfferings(input)
  assert.equal(result.verified.length,1)
  assert.equal(result.verified[0].toteutusOid,'offering-2026')
  assert.equal(result.excluded.length,2)
})

