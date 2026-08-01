import assert from 'node:assert/strict'
import test from 'node:test'
import { parseLuissSitemaps, parsePolimiUndergraduateDirectory, parsePolitoUndergraduateDirectory, parseSapienzaDegreeDirectory } from '../scripts/adapters/italy-official-undergraduate-catalogs'

test('Polimi parser requires and reconciles all 29 publisher-counted Laurea rows', () => {
  const rows = Array.from({ length: 29 }, (_, index) => `<li class="list-group-item"><a href="/formazione/corsi-di-laurea/dettaglio-corso/course-${index}"><p class="strong">Course ${index}</p><span class="campusName">Milano</span><li class="info-label info-label--internet"><span>${index ? 'ITA' : 'ENG'}</span></li></a></li>`).join('')
  const result = parsePolimiUndergraduateDirectory(`<span class="counter_number">29</span> Corsi di laurea disponibili ${rows}`, '2026-07-30')
  assert.equal(result.records.length, 29)
  assert.equal(result.records[0].teachingLanguage?.[0], 'English')
  assert.equal(result.discoveredCount, result.records.length + result.exclusions.length + result.unresolved.length)
})

test('Polito parser reconciles 24 exact bachelor programme cards', () => {
  const rows = Array.from({ length: 24 }, (_, index) => `<article class="pol-courses--list-item" data-course-languages="${index ? 'IT' : 'IT EN'}"><h3><a href="https://www.polito.it/en/education/bachelor-s-degree-programmes/course-${index}" data-course-searcheable>Course ${index}</a></h3><div class="pol-course-data--site"><dd>Engineering Campus</dd></div></article>`).join('')
  const result = parsePolitoUndergraduateDirectory(rows, '2026-07-30')
  assert.equal(result.records.length, 24)
  assert.deepEqual(result.records[0].teachingLanguage, ['Italian', 'English'])
  assert.equal(result.unresolved.length, 0)
})

test('Sapienza parser distinguishes first-cycle, single-cycle, professional and second-cycle routes', () => {
  const classes = ['L-8', 'LM-41', 'L-P01', ...Array.from({ length: 316 }, () => 'LM-18')]
  const uniqueRows = classes.map((degreeClass, index) => `<li class="corso-card"><h5><a href="/en/course/${33000 + index}">Course ${index}</a></h5><div class="corso--codice"><span>Programme code</span> ${33000 + index}</div><div class="corso--tipologia"><span></span> ${degreeClass}</div><div class="corso--languages"><span>Language</span> ENG</div><div><span>Admission procedure</span> Admission test</div></li>`)
  const rows = [...uniqueRows, ...uniqueRows.slice(0, 31)].join('')
  const result = parseSapienzaDegreeDirectory(rows, '2026-07-30')
  assert.equal(result.discoveredCount, 319)
  assert.equal(result.records.length, 3)
  assert.equal(result.exclusions.length, 316)
  assert.equal(result.unresolved.length, 0)
  assert.match(result.records.find((record) => record.officialName.includes('33001'))?.degreeType || '', /single-cycle/)
})

test('Sapienza keeps an exact coded route when the official English card title is blank', () => {
  const uniqueRows = Array.from({ length: 319 }, (_, index) => `<li class="corso-card"><a href="/en/course/${33000 + index}"><img alt="${index ? `Course ${index}` : 'Neuro and Psychomotor Therapy'}"></a><h5><a href="/en/course/${33000 + index}">${index ? `Course ${index}` : ''}</a></h5><div class="corso--codice"><span>Programme code</span> ${33000 + index}</div><div class="corso--tipologia"><span></span> ${index ? 'LM-18' : 'L/SNT2'}</div></li>`)
  const result = parseSapienzaDegreeDirectory([...uniqueRows, ...uniqueRows.slice(0, 31)].join(''), '2026-07-30')
  assert.equal(result.records[0].officialName, 'Neuro and Psychomotor Therapy — 33000')
})

test('LUISS parser accepts exactly the seven current 2026/27 bachelor quality records', () => {
  const slugs = ['business-administration', 'economics-and-business', 'economics-and-management', 'global-law', 'management-and-artificial-intelligence', 'political-science', 'politics-philosophy-and-economics']
  const xml = slugs.map((slug) => `<loc>https://www.luiss.it/en/university/about-us/quality-assurance/teaching/educational-offerings/academic-year-2026-2027/bachelors-degree-program-${slug}</loc>`).join('')
  const result = parseLuissSitemaps(xml, '2026-07-30')
  assert.equal(result.records.length, 7)
  assert.equal(new Set(result.records.map((record) => record.id)).size, 7)
  assert.equal(result.unresolved.length, 0)
})
