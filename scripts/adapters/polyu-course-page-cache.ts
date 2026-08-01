import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ProgramCatalogCoverage, UndergraduateProgramIdentity } from '../../src/types'
import { currentHongKongDate, readOfficialOrEvidence } from '../lib/catalog-reconciliation'

type Snapshot={records:UndergraduateProgramIdentity[];catalogs?:ProgramCatalogCoverage[]}
const root=process.cwd(),schoolId='polyu',expectedCount=103
const pageDirectory=resolve(root,'docs/catalog-evidence/hong-kong/polyu/programs')
const manifestPath=resolve(root,'docs/catalog-evidence/hong-kong/polyu/program-pages.official.json')
const safe=(value:string)=>value.replace(/[^a-zA-Z0-9._-]+/g,'-').slice(0,180)
const compact=(value:string)=>value.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,' ').replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi,' ').replace(/<[^>]+>/g,' ').replace(/&nbsp;|&#160;/gi,' ').replace(/&amp;/gi,'&').replace(/&#39;|&apos;|&rsquo;/gi,"'").replace(/&quot;/gi,'"').replace(/\s+/g,' ').trim()
const parallel=async<T,R>(items:T[],concurrency:number,fn:(item:T)=>Promise<R>)=>{const output=new Array<R>(items.length);let cursor=0;await Promise.all(Array.from({length:concurrency},async()=>{while(true){const index=cursor++;if(index>=items.length)return;output[index]=await fn(items[index])}}));return output}

const snapshot=JSON.parse(await readFile(resolve(root,'src/data/program-identities.verified.json'),'utf8')) as Snapshot
const identities=snapshot.records.filter(record=>record.schoolId===schoolId),catalog=snapshot.catalogs?.find(record=>record.schoolId===schoolId)
if(!catalog||catalog.status!=='complete'||catalog.verifiedCount!==expectedCount||identities.length!==expectedCount)throw new Error('PolyU complete 103-program catalogue required.')
await mkdir(pageDirectory,{recursive:true})
const refresh=process.argv.includes('--refresh')
const records=await parallel(identities,14,async identity=>{
  const path=resolve(pageDirectory,`${safe(identity.id)}.html`)
  const html=await readOfficialOrEvidence(identity.programUrl,path,refresh,{minLength:30_000,timeoutMs:90_000,maxAttempts:3,headers:{'Accept-Language':'en-HK,en;q=0.9'}})
  const title=compact(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]||'')
  if(!title||/\b404\b|page not found|access denied/i.test(title))throw new Error(`PolyU exact programme unavailable: ${identity.programUrl}`)
  return {id:identity.id,officialName:identity.officialName,programUrl:identity.programUrl,evidencePath:path.replace(`${root}/`,''),title,htmlLength:html.length}
})
await writeFile(manifestPath,`${JSON.stringify({checkedAt:currentHongKongDate(),catalogCount:expectedCount,resolvedCount:records.length,unresolvedCount:0,records},null,2)}\n`,'utf8')
process.stdout.write(`PolyU exact programme pages: ${records.length}/${expectedCount}; 0 unresolved.\n`)
