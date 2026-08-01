import { spawn } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ProgramCostCoverage, ProgramRequirementCoverage } from '../src/types'

type CostSnapshot={coverage:ProgramCostCoverage[]}
type RequirementSnapshot={coverage:ProgramRequirementCoverage[]}
type Definition={schoolId:string;institution:string;commands:string[][];providesCost:boolean;providesRequirements:boolean}

const root=process.cwd()
const node=process.execPath
const script=(path:string,...args:string[])=>[node,'--import','tsx',path,...args]
const registry:Definition[]=[
  {schoolId:'catalog-australia-0',institution:'anu',commands:[script('scripts/adapters/anu-program-fields.ts')],providesCost:false,providesRequirements:true},
  {schoolId:'catalog-australia-2',institution:'uq',commands:[script('scripts/adapters/uq-program-costs.ts'),script('scripts/adapters/uq-program-fields.ts')],providesCost:true,providesRequirements:true},
  {schoolId:'qut',institution:'qut',commands:[script('scripts/adapters/qut-program-costs.ts'),script('scripts/adapters/qut-program-fields.ts')],providesCost:true,providesRequirements:true},
  {schoolId:'catalog-hong-kong-3',institution:'eduhk',commands:[script('scripts/adapters/eduhk-program-fields.ts')],providesCost:true,providesRequirements:true},
  {schoolId:'cityu-hk',institution:'cityu',commands:[script('scripts/adapters/cityu-program-fields.ts')],providesCost:true,providesRequirements:true},
  {schoolId:'catalog-united-states-28',institution:'uci',commands:[script('scripts/adapters/uci-program-fields.ts')],providesCost:true,providesRequirements:true},
  {schoolId:'catalog-united-states-15',institution:'boston-university',commands:[script('scripts/adapters/boston-university-program-fields.ts')],providesCost:true,providesRequirements:true},
  {schoolId:'catalog-united-states-31',institution:'brandeis',commands:[script('scripts/adapters/brandeis-program-fields.ts')],providesCost:true,providesRequirements:true},
  {schoolId:'mit',institution:'mit',commands:[script('scripts/adapters/mit-program-fields.ts')],providesCost:true,providesRequirements:true},
  {schoolId:'catalog-united-states-39',institution:'wpi',commands:[script('scripts/adapters/wpi-program-fields.ts')],providesCost:true,providesRequirements:true},
  {schoolId:'catalog-france-13',institution:'audencia',commands:[script('scripts/adapters/audencia-program-fields.ts')],providesCost:true,providesRequirements:true},
  {schoolId:'catalog-united-kingdom-14',institution:'exeter',commands:[script('scripts/adapters/exeter-program-fields.ts')],providesCost:true,providesRequirements:true},
  {schoolId:'catalog-united-kingdom-3',institution:'edinburgh',commands:[script('scripts/adapters/uk-program-fields.ts','--institution=edinburgh')],providesCost:true,providesRequirements:true},
  {schoolId:'imperial',institution:'imperial',commands:[script('scripts/adapters/uk-program-fields.ts','--institution=imperial')],providesCost:true,providesRequirements:true},
  {schoolId:'catalog-canada-11',institution:'tmu',commands:[script('scripts/adapters/tmu-program-fields.ts')],providesCost:true,providesRequirements:true},
  {schoolId:'catalog-netherlands-0',institution:'uva',commands:[script('scripts/adapters/uva-program-fields.ts')],providesCost:true,providesRequirements:true},
  {schoolId:'catalog-netherlands-12',institution:'fontys',commands:[script('scripts/adapters/fontys-program-fields.ts')],providesCost:true,providesRequirements:true},
  {schoolId:'catalog-united-kingdom-25',institution:'uea',commands:[script('scripts/adapters/uea-program-fields.ts')],providesCost:true,providesRequirements:true},
  {schoolId:'catalog-united-kingdom-1',institution:'lse',commands:[script('scripts/adapters/lse-program-fields.ts')],providesCost:true,providesRequirements:true},
  {schoolId:'catalog-united-kingdom-10',institution:'bath',commands:[script('scripts/adapters/bath-program-fields.ts')],providesCost:true,providesRequirements:true},
]

const run=(command:string[])=>new Promise<void>((resolveRun,rejectRun)=>{
  const child=spawn(command[0],command.slice(1),{cwd:root,stdio:'inherit'})
  child.on('exit',code=>code===0?resolveRun():rejectRun(new Error(`${command.join(' ')} exited ${code}`)))
  child.on('error',rejectRun)
})

const main=async()=>{
  const selected=process.argv.find(argument=>argument.startsWith('--institutions='))?.slice('--institutions='.length).split(',').map(value=>value.trim()).filter(Boolean)
  const concurrency=Math.max(1,Math.min(4,Number(process.argv.find(argument=>argument.startsWith('--concurrency='))?.slice('--concurrency='.length)||3)))
  const force=process.argv.includes('--force')
  const [costSnapshot,requirementSnapshot]=await Promise.all([
    readFile(resolve(root,'src/data/program-cost-evidence.verified.json'),'utf8').then(value=>JSON.parse(value) as CostSnapshot),
    readFile(resolve(root,'src/data/program-requirement-evidence.verified.json'),'utf8').then(value=>JSON.parse(value) as RequirementSnapshot),
  ])
  const costComplete=new Set(costSnapshot.coverage.filter(record=>record.status==='complete').map(record=>record.schoolId))
  const requirementComplete=new Set(requirementSnapshot.coverage.filter(record=>record.status==='complete').map(record=>record.schoolId))
  const queue=registry.filter(definition=>{
    if(selected&&!selected.includes(definition.institution))return false
    const complete=(!definition.providesCost||costComplete.has(definition.schoolId))&&(!definition.providesRequirements||requirementComplete.has(definition.schoolId))
    if(complete&&!force){process.stdout.write(`[skip field-complete] ${definition.institution}\n`);return false}
    return true
  })
  const cursor={value:0};const failures:Array<{institution:string;reason:string}>=[]
  const worker=async()=>{while(cursor.value<queue.length){const definition=queue[cursor.value++];try{for(const command of definition.commands)await run(command)}catch(error){failures.push({institution:definition.institution,reason:String(error)})}}}
  await Promise.all(Array.from({length:Math.min(concurrency,Math.max(1,queue.length))},()=>worker()))
  if(failures.length)throw new Error(`${failures.length} program-field batch job(s) failed: ${failures.map(failure=>`${failure.institution}: ${failure.reason}`).join('; ')}`)
  process.stdout.write(`Completed ${queue.length} cache-first program-field job(s) with ${concurrency} institution workers.\n`)
}

await main()
