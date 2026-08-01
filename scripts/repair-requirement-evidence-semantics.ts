import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ProgramRequirementEvidence } from '../src/types'
import { updateJsonAtomic } from './lib/atomic-json'

type Snapshot={records:ProgramRequirementEvidence[];generatedAt:string;checkedAt:string}
const path=resolve(process.cwd(),'src/data/program-requirement-evidence.verified.json')
const nonPublicationIds=new Set([
  'requirement-skema-fe87a19141c4-application-rounds',
  'requirement-skema-fe87a19141c4-language',
  'requirement-galway-64b6ec755fd3-rounds',
  'requirement-maynooth-42544129e5c4-rounds',
  'requirement-maynooth-65f405631487-rounds',
  'requirement-maynooth-9e7dfa7b7617-rounds',
  'requirement-maynooth-2a768c1d9a4a-rounds',
  'requirement-maynooth-1b5c80ff4a0f-rounds',
  'requirement-maynooth-2fb7718619b2-rounds',
])
const notApplicableIds=new Set([
  'requirement-galway-d5b2fb63e105-rounds',
  'requirement-limerick-76e98cc8520c-rounds',
  'requirement-limerick-5a322e281047-rounds',
  'requirement-maynooth-2fb7718619b2-rounds',
])

const before=JSON.parse(await readFile(path,'utf8')) as Snapshot
const targetIds=new Set([...nonPublicationIds,...notApplicableIds])
const found=new Set(before.records.filter(record=>targetIds.has(record.id)).map(record=>record.id))
if(found.size!==targetIds.size)throw new Error(`Semantic repair target mismatch: found ${found.size}/${targetIds.size}.`)

await updateJsonAtomic<Snapshot>(path,snapshot=>{
  snapshot.records=snapshot.records.map(record=>{
    if(notApplicableIds.has(record.id))return {...record,status:'verified-not-applicable',note:`${record.note} Corrected: the published state closes this application route as unavailable/inactive, not as an application round.`}
    if(nonPublicationIds.has(record.id))return {...record,status:'official-not-published',note:`${record.note} Corrected: a route, intake label, teaching language or contact instruction without a concrete applicant threshold/date is not applicable evidence for this field.`}
    return record
  })
  snapshot.generatedAt=new Date().toISOString()
  snapshot.checkedAt='2026-07-30'
  return snapshot
})
process.stdout.write(`Corrected ${targetIds.size} legacy requirement statuses without changing their official source text.\n`)
