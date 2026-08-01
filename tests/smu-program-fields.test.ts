import assert from 'node:assert/strict'
import test from 'node:test'
import { buildSmuCatalog } from '../scripts/adapters/smu-undergraduate-catalog'
import { buildSmuProgramEvidence, smuFeeForProgram } from '../scripts/adapters/smu-program-fields'

test('SMU fee rows and five application fields close every exact programme without flattening Law or Mathematics exceptions', () => {
  const identities = buildSmuCatalog('2026-07-30').records
  const { costs, requirements } = buildSmuProgramEvidence(identities)
  assert.equal(costs.length, 11)
  assert.equal(requirements.length, 55)
  assert.deepEqual(smuFeeForProgram({ officialName: 'Bachelor of Laws' }), { subsidisedAsean: 27_750, subsidisedOtherInternational: 30_450, nonSubsidised: 56_150 })
  assert.deepEqual(smuFeeForProgram({ officialName: 'Bachelor of Science (Economics)' }), { subsidisedAsean: 25_150, subsidisedOtherInternational: 26_200, nonSubsidised: 47_700 })
  const law = requirements.filter((record) => record.officialName === 'Bachelor of Laws')
  assert.match(law.find((record) => record.field === 'language')!.detail, /IELTS 7\.5/)
  assert.match(law.find((record) => record.field === 'portfolio-interview')!.detail, /writing test/)
  const mathPrograms = requirements.filter((record) => record.field === 'subject-prerequisites' && record.status === 'verified-applicable').map((record) => record.officialName).sort()
  assert.deepEqual(mathPrograms, ['Bachelor of Science (Computer Science)', 'Bachelor of Science (Economics)'])
  assert.ok(requirements.filter((record) => record.field === 'application-rounds').every((record) => /19 March 2026/.test(record.detail)))
})
