import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { parseParisCiteFacetPages, parseParisCiteStateDiplomaPages } from '../scripts/lib/paris-cite-ametys-catalog-reconciliation'

const evidence=(name:string,page:number)=>readFile(resolve(process.cwd(),`docs/catalog-evidence/paris-cite/${name}-${page}.html`),'utf8')
test('Paris Cité official undergraduate facets close their complete denominators',async()=>{
  const specs=[['Licence','licence',4,32],['Double licence','double-licence',2,16],['Licence Bidisciplinaire','licence-bidisciplinaire',1,6],['Bachelor Universitaire de Technologie','bachelor-universitaire-de-technologie',1,7],['PASS / LAS','pass-las',1,2],['Diplôme de formation générale santé','diplome-de-formation-generale-sante',1,1]] as const
  for(const [facet,slug,pages,total] of specs)assert.equal(parseParisCiteFacetPages(facet,await Promise.all(Array.from({length:pages},(_,i)=>evidence(slug,i+1)))).length,total)
  assert.equal(parseParisCiteStateDiplomaPages(await Promise.all([1,2].map(page=>evidence('diplome-etat',page)))).length,13)
})
