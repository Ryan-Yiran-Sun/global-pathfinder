import assert from 'node:assert/strict'
import test from 'node:test'
import { allSchools } from '../src/data/schools'
import { institutionNameParts, institutionSearchText } from '../src/data/institutionNames'
import type { SchoolRecord } from '../src/types'

const qut = allSchools.find(school => school.id === 'qut')!

test('Chinese locales pair the localized institution name with the official English name', () => {
  assert.deepEqual(institutionNameParts(qut, 'zh-CN'), {
    primary: '昆士兰科技大学',
    secondary: 'Queensland University of Technology',
  })
  assert.deepEqual(institutionNameParts(qut, 'zh-TW'), {
    primary: '昆士蘭科技大學',
    secondary: 'Queensland University of Technology',
  })
})

test('English locale stays English-only', () => {
  assert.deepEqual(institutionNameParts(qut, 'en'), {
    primary: 'Queensland University of Technology',
    secondary: undefined,
  })
})

test('unknown institutions never receive an invented Chinese name or placeholder', () => {
  const unknown = { ...qut, id: 'unknown', name: 'Example International University', aliases: [] } as SchoolRecord
  assert.deepEqual(institutionNameParts(unknown, 'zh-CN'), {
    primary: 'Example International University',
    secondary: undefined,
  })
})

test('institution search index includes official English and both Chinese variants', () => {
  const search = institutionSearchText(qut)
  assert.match(search, /Queensland University of Technology/)
  assert.match(search, /昆士兰科技大学/)
  assert.match(search, /昆士蘭科技大學/)
})

test('catalog-only institutions resolve localized names by official English name', () => {
  const michigan = { ...qut, id: 'catalog-michigan', name: 'University of Michigan', aliases: [] } as SchoolRecord
  assert.deepEqual(institutionNameParts(michigan, 'zh-CN'), {
    primary: '密歇根大学',
    secondary: 'University of Michigan',
  })
  assert.deepEqual(institutionNameParts(michigan, 'zh-TW'), {
    primary: '密西根大學',
    secondary: 'University of Michigan',
  })
})

test('Chinese locales do not fall back to the wrong script for catalog institutions', () => {
  const cuhk = { ...qut, id: 'catalog-cuhk', name: 'The Chinese University of Hong Kong', aliases: ['香港中文大學'] } as SchoolRecord
  const berlin = { ...qut, id: 'catalog-fu-berlin', name: 'Free University of Berlin', aliases: [] } as SchoolRecord
  assert.equal(institutionNameParts(cuhk, 'zh-CN').primary, '香港中文大学')
  assert.equal(institutionNameParts(cuhk, 'zh-TW').primary, '香港中文大學')
  assert.deepEqual(institutionNameParts(berlin, 'zh-CN'), {
    primary: '柏林自由大学',
    secondary: 'Free University of Berlin',
  })
})
