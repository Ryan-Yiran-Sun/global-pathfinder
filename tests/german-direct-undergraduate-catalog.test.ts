import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { parseGermanDirectDirectory, parseGermanDirectProgram } from '../scripts/lib/german-direct-undergraduate-catalog'

describe('German direct undergraduate catalog',()=>{
  it('deduplicates KIT exact bachelor links and excludes section and masters links',()=>{
    const html='<a href="bachelor-informatik.php">Informatik</a><a href="bachelor-informatik.php">Informatik</a><a href="bachelor-bereich1.php">Bereich</a><a href="master-informatik.php">Master</a>'
    assert.deepEqual(parseGermanDirectDirectory('kit',html,'https://www.sle.kit.edu/vorstudium/studiengaenge.php'),[{officialName:'Informatik',programUrl:'https://www.sle.kit.edu/vorstudium/bachelor-informatik.php',routeType:'Bachelor'}])
  })
  it('keeps single, two-subject and teacher bachelor routes separately',()=>{
    const html='<a href="/de/studium/studienangebot/bachelor/ein-fach-bachelor/chemie">Chemie</a><a href="/de/studium/studienangebot/bachelor/zwei-fach-bachelor/philosophie">Philosophie</a><a href="/de/studium/studienangebot/lehramt/bachelor/kunst">Kunst</a>'
    assert.deepEqual(parseGermanDirectDirectory('potsdam',html,'https://www.uni-potsdam.de/de/studium/studienangebot/bachelor').map(row=>row.routeType),['Single-subject bachelor','Two-subject bachelor','Bachelor of Education'])
  })
  it('retains teaching language only as context and explicit selection evidence',()=>{
    const page=parseGermanDirectProgram('<main>Bezeichnung Kunst Abschluss Bachelor of Education (B.Ed.) Regelstudienzeit 6 Semester Leistungspunkte 69 Lehrsprache Deutsch Studienbeginn Wintersemester Besondere Zugangsvoraussetzungen Eignungsprüfung Campus Golm Studiengebühren: nein BEWERBUNG & IMMATRIKULATION</main>')
    assert.equal(page.degree,'Bachelor of Education (B.Ed.)')
    assert.equal(page.teachingLanguage,'Deutsch')
    assert.equal(page.specialAccess,'Eignungsprüfung')
    assert.equal(page.tuitionStatement,'nein')
  })
})
