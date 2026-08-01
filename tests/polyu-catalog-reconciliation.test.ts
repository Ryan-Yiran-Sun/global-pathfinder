import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { parsePolyUProgrammePage, reconcilePolyUAudienceRows, type PolyUAudience } from '../scripts/lib/polyu-catalog-reconciliation'

const audiences:Array<{id:PolyUAudience;query:string;counts:number[]}>=[
  {id:'jupas',query:'prog_detail_jps',counts:[15,15,15,1]},
  {id:'non-jupas',query:'prog_detail_nj',counts:[15,15,15,1]},
  {id:'non-jupas-ad-hd',query:'prog_detail_njh',counts:[15,15,15,12]},
  {id:'international',query:'prog_detail_international',counts:[15,15,15,1]},
]

test('PolyU reconciles every official applicant-route page without duplicating mirrored programmes',async()=>{
  const rows=[]
  for(const audience of audiences){
    for(let page=0;page<audience.counts.length;page+=1){
      const url=`https://www.polyu.edu.hk/study/ug/programmes/programme-z?ug_programmes_label_target_id_verf=${audience.query}&page=${page}`
      const html=await readFile(resolve(process.cwd(),`docs/catalog-evidence/polyu/${audience.query}-page-${page}.html`),'utf8')
      const parsed=parsePolyUProgrammePage(html,url,audience.id)
      assert.equal(parsed.rows.length,audience.counts[page])
      assert.equal(Boolean(parsed.nextUrl),page<audience.counts.length-1)
      rows.push(...parsed.rows)
    }
  }
  const result=reconcilePolyUAudienceRows(rows)
  assert.equal(rows.length,195)
  assert.equal(result.accepted.length,103)
  assert.equal(result.excluded.length,92)
  assert.equal(result.accepted.filter(row=>row.audience==='international').length,46)
  assert.equal(result.accepted.filter(row=>row.audience==='non-jupas-ad-hd').length,57)
  assert.ok(result.accepted.some(row=>row.programmeCode==='JS3050'&&row.officialName.includes('Fashion Design')))
  assert.ok(result.accepted.some(row=>row.programmeCode==='21453-SYA'&&row.studyModeAndDuration==='Full-time, 2 years'))
})
