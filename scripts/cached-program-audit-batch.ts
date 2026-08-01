import { readFile } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { resolve } from 'node:path'
import type { ProgramCatalogCoverage } from '../src/types'

type IdentitySnapshot={catalogs?:ProgramCatalogCoverage[]}
type AuditDefinition={schoolId:string;institution:string;script:string}

const root=process.cwd()
const node=process.execPath
const registry:AuditDefinition[]=[
  {schoolId:'catalog-united-states-28',institution:'uci',script:'scripts/adapters/courseleaf-exact-program-page-audit.ts'},
  {schoolId:'catalog-united-states-45',institution:'colorado',script:'scripts/adapters/courseleaf-exact-program-page-audit.ts'},
  {schoolId:'catalog-united-states-33',institution:'miami',script:'scripts/adapters/courseleaf-exact-program-page-audit.ts'},
  {schoolId:'catalog-united-states-18',institution:'rice',script:'scripts/adapters/courseleaf-exact-program-page-audit.ts'},
  {schoolId:'catalog-united-states-12',institution:'ut-austin',script:'scripts/adapters/courseleaf-exact-program-page-audit.ts'},
  {schoolId:'catalog-australia-21',institution:'bond',script:'scripts/adapters/exact-program-page-evidence-audit.ts'},
  {schoolId:'catalog-united-kingdom-14',institution:'exeter',script:'scripts/adapters/exact-program-page-evidence-audit.ts'},
  {schoolId:'catalog-canada-21',institution:'ontario-tech',script:'scripts/adapters/exact-program-page-evidence-audit.ts'},
]
const run=(definition:AuditDefinition,concurrency:number,refresh:boolean)=>new Promise<void>((resolveRun,rejectRun)=>{
  const args=['--import','tsx',definition.script,`--institution=${definition.institution}`,`--concurrency=${concurrency}`]
  if(refresh)args.push('--refresh')
  const child=spawn(node,args,{cwd:root,stdio:'inherit'})
  child.on('exit',code=>code===0?resolveRun():rejectRun(new Error(`${definition.institution} audit exited ${code}`)))
  child.on('error',rejectRun)
})

const main=async()=>{
  const selected=process.argv.find(argument=>argument.startsWith('--institutions='))?.slice('--institutions='.length).split(',').map(value=>value.trim()).filter(Boolean)
  const refresh=process.argv.includes('--refresh')
  const workers=Math.max(1,Math.min(4,Number(process.argv.find(argument=>argument.startsWith('--workers='))?.slice('--workers='.length)||3)))
  const requestConcurrency=Math.max(1,Math.min(8,Number(process.argv.find(argument=>argument.startsWith('--request-concurrency='))?.slice('--request-concurrency='.length)||4)))
  const snapshot=JSON.parse(await readFile(resolve(root,'src/data/program-identities.verified.json'),'utf8')) as IdentitySnapshot
  const complete=new Set((snapshot.catalogs||[]).filter(catalog=>catalog.status==='complete').map(catalog=>catalog.schoolId))
  const queue=registry.filter(definition=>complete.has(definition.schoolId)&&(!selected||selected.includes(definition.institution)))
  const cursor={value:0};const failures:Array<{institution:string;reason:string}>=[]
  const worker=async()=>{while(cursor.value<queue.length){const definition=queue[cursor.value++];try{await run(definition,requestConcurrency,refresh)}catch(error){failures.push({institution:definition.institution,reason:String(error)})}}}
  await Promise.all(Array.from({length:Math.min(workers,Math.max(1,queue.length))},()=>worker()))
  if(failures.length)throw new Error(`${failures.length} exact-page audit(s) failed: ${failures.map(failure=>`${failure.institution}: ${failure.reason}`).join('; ')}`)
  process.stdout.write(`Completed ${queue.length} cache-first exact-page audit(s) with ${workers} institution workers and ${requestConcurrency} requests per active institution.\n`)
}

await main()
