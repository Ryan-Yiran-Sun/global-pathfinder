import assert from 'node:assert/strict'
import test from 'node:test'
import { buildPaduaCatalog, buildPaduaFields, parsePaduaSitemap } from '../scripts/adapters/padua-official-programs'

const course=(id:number,type:string,typeName:string,status='Online')=>({id,status,updated:'2026-07-30',institution:{},department:{},intakes:[{start:'2025-11-02',started:true,deadlines:{'001':{territory:'001',deadlines:'2026-02-02'}},term:{year:'2026',type:'Academic year',start:'2026-10-01',finish:'2027-09-30'}}],featured:false,name:`Course ${id}`,awards:[{abbr:null,full:`${typeName} award`}],type,type_name:typeName,mode:'FT',mode_name:'full-time',duration:'3 years',credits:'180.0',language:'en',country:'IT',location:'Padua',code:`CODE-${id}`,prospect:{uri:'https://www.unipd.it/programme',overview:'Overview',structure:null,career:null},fees:{Tuition:{name:'Tuition',type:'Tuition',notes:null,amounts:{'001':{qualifier:null,currency:'EUR',amount:'2950.00',basis:'Year',info:'Official fee'}}}}})

test('Padua sitemap reconciliation separates bachelor, single-cycle and graduate routes',()=>{
  const routes=parsePaduaSitemap('<loc>https://apply.unipd.it/courses/course/1</loc><loc>https://apply.unipd.it/courses/course/2</loc><loc>https://apply.unipd.it/courses/course/3</loc>')
  const courses=[course(1,'BA',"Bachelor's degree"),course(2,'SC','Single-cycle degree'),course(3,'MA',"Master's degree")]
  const result=buildPaduaCatalog(routes,courses as never[],'2026-07-30')
  assert.equal(result.discoveredCount,3);assert.equal(result.records.length,2);assert.equal(result.exclusions.length,1);assert.equal(result.unresolved.length,0)
  const fields=buildPaduaFields(result,courses as never[],'2026-07-30')
  assert.equal(fields.costs.length,2);assert.equal(fields.costs[0].min,2950);assert.equal(fields.requirements.length,10)
  const language=fields.requirements.find(item=>item.field==='language')
  assert.equal(language?.status,'official-not-published')
  assert.match(language?.detail||'',/teaching language: English/i)
})
