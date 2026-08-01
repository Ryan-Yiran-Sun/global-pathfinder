import assert from 'node:assert/strict'
import test from 'node:test'
import { matchRankingEntity } from '../scripts/lib/ranking-entity-match'

type School={id:string;name:string;aliases:string[];country:string}
type Row={name:string;country:string}

const match=(school:School,schools:School[],rows:Row[],publisherAliases:string[]=[])=>matchRankingEntity({
  school,schools,rows,rowName:row=>row.name,rowDestination:row=>row.country,
  sameDestination:(country,destination)=>country===destination,publisherAliases,
})

test('ranking matching rejects single-token alias collisions',()=>{
  const acadia={id:'acadia',name:'Acadia University',aliases:["Queen's College"],country:'Canada'}
  const queens={id:'queens',name:"Queen's University",aliases:[],country:'Canada'}
  assert.equal(match(acadia,[acadia,queens],[{name:"Queen's University",country:'Canada'}]),null)
})

test('ranking matching does not transfer consortium ranks to a member institution',()=>{
  const ecole={id:'ecole',name:'École Polytechnique',aliases:["l'X"],country:'France'}
  const ipParis={id:'ip-paris',name:'Institut Polytechnique de Paris',aliases:['IP Paris'],country:'France'}
  assert.equal(match(ecole,[ecole,ipParis],[{name:'Institut Polytechnique de Paris',country:'France'}]),null)
})

test('ranking matching keeps identical publisher names destination-specific',()=>{
  const uk={id:'newcastle-uk',name:'Newcastle University',aliases:[],country:'United Kingdom'}
  const au={id:'newcastle-au',name:'University of Newcastle Australia',aliases:['Newcastle University'],country:'Australia'}
  const rows=[{name:'Newcastle University',country:'United Kingdom'},{name:'Newcastle University',country:'Australia'}]
  assert.equal(match(uk,[uk,au],rows)?.row.country,'United Kingdom')
  assert.equal(match(au,[uk,au],rows,['Newcastle University'])?.row.country,'Australia')
})
