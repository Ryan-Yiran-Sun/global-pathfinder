import { access, mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ProgramCatalogCoverage, UndergraduateProgramIdentity } from '../../src/types'
import { currentHongKongDate, readOfficialOrEvidence } from '../lib/catalog-reconciliation'

type Snapshot={records:UndergraduateProgramIdentity[];catalogs?:ProgramCatalogCoverage[]}
const root=process.cwd(),schoolId='catalog-united-kingdom-28',expectedCount=397
const directory=resolve(root,'docs/catalog-evidence/aberdeen/programs'),manifestPath=resolve(root,'docs/catalog-evidence/aberdeen/program-pages.official.json')
const safe=(value:string)=>value.replace(/[^a-zA-Z0-9._-]+/g,'-').slice(0,180)
const compact=(value:string)=>value.replace(/<[^>]+>/g,' ').replace(/&nbsp;|&#160;/gi,' ').replace(/&amp;/gi,'&').replace(/&#39;|&apos;|&rsquo;/gi,"'").replace(/\s+/g,' ').trim()
const parallel=async<T,R>(items:T[],concurrency:number,fn:(item:T)=>Promise<R>)=>{const output=new Array<R>(items.length);let cursor=0;await Promise.all(Array.from({length:Math.min(concurrency,items.length)},async()=>{while(true){const index=cursor++;if(index>=items.length)return;output[index]=await fn(items[index])}}));return output}
const sleep=(milliseconds:number)=>new Promise(resolveDelay=>setTimeout(resolveDelay,milliseconds))
const snapshot=JSON.parse(await readFile(resolve(root,'src/data/program-identities.verified.json'),'utf8')) as Snapshot
const identities=snapshot.records.filter(record=>record.schoolId===schoolId),catalog=snapshot.catalogs?.find(record=>record.schoolId===schoolId)
if(!catalog||catalog.status!=='complete'||catalog.verifiedCount!==expectedCount||identities.length!==expectedCount)throw new Error('Aberdeen complete 397-program catalogue required.')
await mkdir(directory,{recursive:true});const refresh=process.argv.includes('--refresh'),concurrency=Number(process.argv.find(value=>value.startsWith('--concurrency='))?.split('=')[1]||4),intervalMs=Number(process.argv.find(value=>value.startsWith('--interval-ms='))?.split('=')[1]||1_250)
let nextRequestAt=Date.now(),rateQueue=Promise.resolve()
const awaitRequestSlot=()=>{const slot=rateQueue.then(async()=>{const wait=Math.max(0,nextRequestAt-Date.now());if(wait)await sleep(wait);nextRequestAt=Date.now()+intervalMs});rateQueue=slot.catch(()=>{});return slot}
const records=await parallel(identities,concurrency,async identity=>{const path=resolve(directory,`${safe(identity.id)}.html`);let cached=false;try{await access(path);cached=!refresh}catch(error){if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error}if(!cached)await awaitRequestSlot();const html=await readOfficialOrEvidence(identity.programUrl,path,refresh,{minLength:60_000,timeoutMs:120_000,maxAttempts:5,headers:{'Accept-Language':'en-GB,en;q=0.9'}}),title=compact(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]||''),ordinary=/<section id="entry_requirements"/i.test(html),online=/on\.abdn\.ac\.uk\/degrees\/theology|<div id="entry"/i.test(html);if(!title||/\b404\b|page not found|access denied/i.test(title)||(!ordinary&&!online))throw new Error(`Aberdeen exact course unavailable: ${identity.programUrl}`);return{id:identity.id,officialName:identity.officialName,programUrl:identity.programUrl,evidencePath:path.replace(`${root}/`,''),title,htmlLength:html.length,template:online?'online-degree':'standard-degree'}})
await writeFile(manifestPath,`${JSON.stringify({checkedAt:currentHongKongDate(),catalogCount:expectedCount,resolvedCount:records.length,unresolvedCount:0,records},null,2)}\n`,'utf8')
process.stdout.write(`Aberdeen exact course pages: ${records.length}/${expectedCount}; 0 unresolved.\n`)
