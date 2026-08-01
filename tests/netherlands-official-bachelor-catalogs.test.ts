import assert from 'node:assert/strict'
import test from 'node:test'
import { buildDutchCatalog, configs, parseBredaBachelorDirectory, parseEindhovenBachelorDirectory, parseGroningenBachelorDirectory, parseHagueBachelorDirectory, parseLeidenBachelorDirectory, parseMaastrichtBachelorDirectory, parseSaxionBachelorDirectory, parseTwenteBachelorDirectory, parseWageningenBachelorDirectory } from '../scripts/adapters/netherlands-official-bachelor-catalogs'

test('Dutch bachelor parsers accept exact course rows and reject interests or non-bachelor links',()=>{
  assert.deepEqual(parseLeidenBachelorDirectory('[Bachelor**Astronomy (BSc)**](http://www.universiteitleiden.nl/en/education/study-programmes/bachelor/astronomy)\n[Area](https://x.test/interest)'),[{officialName:'Astronomy',programUrl:'https://www.universiteitleiden.nl/en/education/study-programmes/bachelor/astronomy',degreeType:'BSc'}])
  assert.equal(parseMaastrichtBachelorDirectory('*   ## [Psychology](https://www.maastrichtuniversity.nl/education/bachelor/programmes/psychology)\n## [Master](https://www.maastrichtuniversity.nl/education/master/programmes/x)').length,1)
  assert.equal(parseTwenteBachelorDirectory('[card](https://www.utwente.nl/en/education/bachelor/programmes/advanced-technology/) [minor](https://www.utwente.nl/en/education/minor/x)').length,1)
  assert.equal(parseEindhovenBachelorDirectory('[x](https://www.tue.nl/en/education/bachelor-college/bachelor-industrial-design) [m](https://www.tue.nl/en/education/degree-programs/master-programs)').length,1)
  assert.equal(parseBredaBachelorDirectory('[](https://www.buas.nl/en/programmes/creative-business)\n## Creative Business\ntext\nBachelor').length,1)
  assert.deepEqual(parseHagueBachelorDirectory('### International Business Study text](https://www.thuas.com/programmes/bachelors/international-business-4-years)\n### Master x](https://www.thuas.com/programmes/masters/x)'),[{officialName:'International Business (4 years)',programUrl:'https://www.thuas.com/programmes/bachelors/international-business-4-years',degreeType:'Bachelor'}])
  assert.equal(parseGroningenBachelorDirectory('Looking for a specific subject\n*   [Astronomy](http://www.rug.nl/bachelors/astronomy/)\n    * Profile [Track](http://www.rug.nl/bachelors/astronomy-track/)\nView this page in:').length,1)
  assert.deepEqual(parseSaxionBachelorDirectory('### [Civil Engineering Bachelor Description ![Civil](x)](http://www.saxion.edu/programmes/bachelor/civil-engineering)\n### [Minor Exchange](https://www.saxion.edu/programmes/exchange-programme/minor)'),[{officialName:'Civil Engineering',programUrl:'https://www.saxion.edu/programmes/bachelor/civil-engineering',degreeType:'Bachelor'}])
  assert.deepEqual(parseWageningenBachelorDirectory('### [Bachelor’s in Tourism (joint degree) This joint degree is taught in Wageningen and Breda. ![Image](x)](http://www.wur.nl/en/education/bachelor/bachelors-tourism-joint-degree)'),[{officialName:'Tourism (joint degree)',programUrl:'https://www.wur.nl/en/education/bachelor/bachelors-tourism-joint-degree',degreeType:'BSc'}])
})

test('Dutch staged results preserve discovered equals verified plus excluded plus unresolved',()=>{
  const fixturePages=['[Bachelor**Astronomy (BSc)**](https://www.universiteitleiden.nl/en/education/study-programmes/bachelor/astronomy)']
  const result=buildDutchCatalog(configs[1],fixturePages,'2026-07-30')
  assert.equal(result.discoveredCount,result.records.length+result.exclusions.length+result.unresolved.length)
  assert.equal(result.unresolved.length,0)
  assert.ok(result.records.every(item=>item.programUrl.startsWith('https://')&&item.sourceUrl.startsWith('https://')&&item.catalogSourceUrl?.startsWith('https://')))
})
