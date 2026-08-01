import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const directory=resolve(import.meta.dirname,'../public/data/evidence/schools')
const records=new Map<string,Record<string,unknown>>()
for(const file of readdirSync(directory).filter(file=>file.endsWith('.json'))){
  const match=file.match(/^(.*?)(?:\.(identities|costs|requirements|rankings))?\.json$/);if(!match)continue
  const schoolId=decodeURIComponent(match[1]);const current=records.get(schoolId)||{};Object.assign(current,JSON.parse(readFileSync(resolve(directory,file),'utf8')));records.set(schoolId,current)
}
;(globalThis as typeof globalThis&{__PATHFINDER_EVIDENCE__?:Map<string,unknown>}).__PATHFINDER_EVIDENCE__=records
