import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'

const root=process.cwd(),schoolId='catalog-australia-21',directory=resolve(root,'docs/field-evidence/bond/program-pages')
const snapshot=JSON.parse(await readFile(resolve(root,'src/data/program-identities.verified.json'),'utf8')) as {records:UndergraduateProgramIdentity[]}
const identities=snapshot.records.filter(record=>record.schoolId===schoolId)
if(identities.length!==70)throw new Error(`Bond: expected 70 exact identities, found ${identities.length}.`)
const hash=(value:string)=>createHash('sha1').update(value).digest('hex').slice(0,12)
const pause=(ms:number)=>new Promise(resolvePause=>setTimeout(resolvePause,ms))
const get=async(url:string)=>{let last:unknown;for(let attempt=1;attempt<=4;attempt++){try{const response=await fetch(url,{headers:{'User-Agent':'GlobalPathFinderCatalogMaintainer/1.0 (+educational data maintenance)','Accept':'text/html,application/json'},signal:AbortSignal.timeout(60_000)});if(!response.ok)throw new Error(`${url}: HTTP ${response.status}`);const text=await response.text();if(text.length<20)throw new Error(`${url}: short response`);return text}catch(error){last=error;if(attempt<4)await pause(700*attempt)}}throw last}
await mkdir(directory,{recursive:true})
const cursor={value:0},records:Array<{programUrl:string;entryPath:string;feePath:string;entryApiPath?:string;feeApiPath?:string}>=[],failures:string[]=[]
const worker=async()=>{while(cursor.value<identities.length){const identity=identities[cursor.value++],slug=hash(identity.programUrl),entryUrl=`${identity.programUrl}/entry_requirements`,feeUrl=`${identity.programUrl}/fees`;try{const [entry,fee]=await Promise.all([get(entryUrl),get(feeUrl)]),entryPath=`docs/field-evidence/bond/program-pages/${slug}.entry.html`,feePath=`docs/field-evidence/bond/program-pages/${slug}.fees.html`;await Promise.all([writeFile(resolve(root,entryPath),entry),writeFile(resolve(root,feePath),fee)]);const entryApiRaw=entry.match(/data-international-requirement-url="([^"]+)"/i)?.[1],feeApiRaw=fee.match(/data-fees-url="([^"]+)"/i)?.[1],record:{programUrl:string;entryPath:string;feePath:string;entryApiPath?:string;feeApiPath?:string}={programUrl:identity.programUrl,entryPath,feePath};if(entryApiRaw){const json=await get(new URL(entryApiRaw,identity.programUrl).toString());JSON.parse(json);record.entryApiPath=`docs/field-evidence/bond/program-pages/${slug}.entry.json`;await writeFile(resolve(root,record.entryApiPath),json)}if(feeApiRaw){const json=await get(new URL(feeApiRaw,identity.programUrl).toString());JSON.parse(json);record.feeApiPath=`docs/field-evidence/bond/program-pages/${slug}.fees.json`;await writeFile(resolve(root,record.feeApiPath),json)}records.push(record)}catch(error){failures.push(`${identity.programUrl}: ${String(error)}`)}}}
await Promise.all(Array.from({length:5},()=>worker()))
records.sort((a,b)=>a.programUrl.localeCompare(b.programUrl));await writeFile(resolve(directory,'manifest.official.json'),`${JSON.stringify({checkedAt:new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Hong_Kong'}).format(new Date()),resolvedCount:records.length,unresolvedCount:failures.length,records,failures},null,2)}\n`)
process.stdout.write(`Bond pages/APIs: ${records.length} resolved; ${failures.length} unresolved.\n`)
if(failures.length)throw new Error(failures.join('\n'))
