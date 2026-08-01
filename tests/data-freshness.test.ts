import assert from 'node:assert/strict'
import test from 'node:test'
import { dataFreshness } from '../src/services/dataFreshness'

const now=new Date('2026-07-31T12:00:00Z')

test('program evidence becomes review due after its 30-day window',()=>{
  assert.equal(dataFreshness('2026-07-02','program',now),'fresh')
  assert.equal(dataFreshness('2026-06-30','program',now),'review-due')
})

test('invalid and future evidence dates are never treated as fresh',()=>{
  assert.equal(dataFreshness('not-a-date','fee',now),'unknown')
  assert.equal(dataFreshness('2026-08-03','requirements',now),'unknown')
})

test('exchange and ranking evidence use different review windows',()=>{
  assert.equal(dataFreshness('2026-07-28','exchange',now),'review-due')
  assert.equal(dataFreshness('2026-04-15','ranking',now),'fresh')
})
