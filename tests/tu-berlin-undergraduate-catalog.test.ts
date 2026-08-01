import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseTuBerlinRows } from '../scripts/adapters/tu-berlin-undergraduate-catalog'

test('TU Berlin parser retains only cards with explicit Bachelor credentials',()=>{
  const html='<a href="/studieren/studienangebot/gesamtes-studienangebot/studiengang/informatik-b-sc">Informatik (B.Sc.) Abschluss Bachelor of Science Studienbeginn Wintersemester Lehrsprache Deutsch</a><a href="/studiengang/foo-m-sc">Foo Abschluss Master of Science</a>'
  assert.deepEqual(parseTuBerlinRows(html,'https://www.tu.berlin/studieren/studienangebot/gesamtes-studienangebot'),[{officialName:'Informatik (B.Sc.)',programUrl:'https://www.tu.berlin/studieren/studienangebot/gesamtes-studienangebot/studiengang/informatik-b-sc',degreeType:'Bachelor of Science',teachingLanguage:'Deutsch'}])
})
