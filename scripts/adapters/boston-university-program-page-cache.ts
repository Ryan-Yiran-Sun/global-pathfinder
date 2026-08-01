import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'

const root=process.cwd()
const schoolId='catalog-united-states-15'
const directory=resolve(root,'docs/requirement-evidence/boston-university/program-pages')
const refresh=process.argv.includes('--refresh')
const snapshot=JSON.parse(await readFile(resolve(root,'src/data/program-identities.verified.json'),'utf8')) as {records:UndergraduateProgramIdentity[]}
const identities=snapshot.records.filter(record=>record.schoolId===schoolId)
if(identities.length!==191)throw new Error(`Boston University: expected 191 exact identities, received ${identities.length}.`)
await mkdir(directory,{recursive:true})
const queue=[...identities], failures:Array<{officialName:string;programUrl:string;reason:string}>=[]
let completed=0
const worker=async()=>{while(queue.length){const identity=queue.shift()!;const hash=createHash('sha1').update(identity.canonicalProgramKey||identity.programUrl).digest('hex');const path=resolve(directory,`${hash}.html`);if(!refresh)try{const cached=await readFile(path,'utf8');if(cached.length>8_000){completed++;continue}}catch(error){if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error}try{const response=await fetch(identity.programUrl,{headers:{'User-Agent':'GlobalPathFinderCatalogMaintainer/1.0','Accept':'text/html,application/xhtml+xml'},redirect:'follow',signal:AbortSignal.timeout(90_000)}),html=await response.text();if(!response.ok||html.length<8_000)throw new Error(`HTTP ${response.status}; ${html.length} bytes`);await writeFile(path,html);completed++}catch(error){failures.push({officialName:identity.officialName,programUrl:identity.programUrl,reason:String(error)})}}}
await Promise.all(Array.from({length:10},()=>worker()))
await writeFile(resolve(directory,'index.json'),`${JSON.stringify({checkedAt:'2026-07-31',expected:identities.length,completed,unresolved:failures.length,records:identities.map(identity=>({officialName:identity.officialName,programUrl:identity.programUrl,evidenceFile:`${createHash('sha1').update(identity.canonicalProgramKey||identity.programUrl).digest('hex')}.html`})) ,failures},null,2)}\n`)
if(failures.length)throw new Error(`Boston University: ${failures.length} exact program pages unresolved.`)
process.stdout.write(`Boston University exact program pages: ${completed}/${identities.length}; 0 unresolved.\n`)
