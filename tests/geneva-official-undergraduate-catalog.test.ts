import assert from 'node:assert/strict'
import test from 'node:test'
import { parseGenevaApi, parseGenevaPage } from '../scripts/adapters/geneva-official-undergraduate-catalog'

test('Geneva API parser selects and deduplicates category 272 Bachelor pages',()=>{
  const json=JSON.stringify([{id:1,name:'Biologie',description:'',categories:[272,154],path:'https://www.unige.ch/bachelor-master/bachelors/biologie',image:''},{id:1,name:'Biologie',description:'',categories:[272,154],path:'https://www.unige.ch/bachelor-master/bachelors/biologie',image:''},{id:2,name:'Master',description:'',categories:[273],path:'https://www.unige.ch/bachelor-master/masters/test',image:''}])
  assert.deepEqual(parseGenevaApi(json),[{id:1,officialName:'Biologie',programUrl:'https://www.unige.ch/bachelor-master/bachelors/biologie'}])
})
test('Geneva exact parser requires the official Bachelor badge',()=>{
  const html='<h1>Sciences informatiques</h1><ul class="page-card__header--values"><li><span>Bachelor</span></li></ul><div>Durée des études</div><div class="page-card__attributes--value"><p>3 ans</p></div><div>Langue d\'enseignement</div><div class="page-card__attributes--value">Français</div>'
  assert.deepEqual(parseGenevaPage(html),{heading:'Sciences informatiques',credential:'Bachelor',duration:'3 ans',teachingLanguage:'Français'})
})
