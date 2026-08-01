import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { catalogSlug, currentHongKongDate } from '../lib/catalog-reconciliation'

type Target={schoolId:string;slug:string;expected:number;domains:string[]}
const targets:Target[]=[
  {schoolId:'catalog-australia-4',slug:'adelaide',expected:315,domains:['adelaide.edu.au']},
  {schoolId:'catalog-united-kingdom-26',slug:'strathclyde',expected:258,domains:['strath.ac.uk']},
  {schoolId:'catalog-australia-13',slug:'swinburne',expected:243,domains:['swinburne.edu.au']},
]
const root=process.cwd(),refresh=process.argv.includes('--refresh'),limit=Math.max(4,Math.min(32,Number(process.env.GPF_PAGE_CONCURRENCY)||20))
const snapshot=JSON.parse(await readFile(resolve(root,'src/data/program-identities.verified.json'),'utf8')) as {records:UndergraduateProgramIdentity[];catalogs?:Array<{schoolId:string;status:string;verifiedCount:number}>}
const parallel=async<T,R>(items:T[],fn:(item:T,index:number)=>Promise<R>)=>{const output=Array<R>(items.length);let cursor=0;await Promise.all(Array.from({length:Math.min(limit,items.length)},async()=>{while(cursor<items.length){const index=cursor++;output[index]=await fn(items[index],index)}}));return output}
const fetchPage=async(url:string,path:string)=>{if(!refresh)try{const cached=await readFile(path,'utf8');if(cached.length>5_000)return cached}catch(error){if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error}const response=await fetch(url,{headers:{'User-Agent':'GlobalPathFinderCatalogMaintainer/1.0','Accept':'text/html,application/xhtml+xml'},redirect:'follow',signal:AbortSignal.timeout(90_000)});if(!response.ok)throw new Error(`HTTP ${response.status}`);const html=await response.text();if(html.length<5_000)throw new Error(`short response ${html.length}`);await mkdir(resolve(path,'..'),{recursive:true});await writeFile(path,html);return html}
for(const target of targets){
  const identities=snapshot.records.filter(record=>record.schoolId===target.schoolId),catalog=snapshot.catalogs?.find(record=>record.schoolId===target.schoolId)
  if(!catalog||catalog.status!=='complete'||catalog.verifiedCount!==target.expected||identities.length!==target.expected)throw new Error(`${target.slug}: complete ${target.expected}-identity catalogue required.`)
  const directory=resolve(root,`docs/requirement-evidence/${target.slug}/program-pages`),failures:string[]=[]
  const records=await parallel(identities,async(identity,index)=>{const host=new URL(identity.programUrl).hostname;if(!target.domains.some(domain=>host===domain||host.endsWith(`.${domain}`)))throw new Error(`${target.slug}: unexpected host ${host}`);const path=resolve(directory,`${String(index+1).padStart(3,'0')}-${catalogSlug(identity.officialName)}.official.html`);try{const html=await fetchPage(identity.programUrl,path);if(!html.toLowerCase().includes(identity.officialName.split(/[(/]/)[0].trim().toLowerCase().slice(0,18)))throw new Error('exact programme title marker absent');return {programUrl:identity.programUrl,canonicalProgramKey:identity.canonicalProgramKey||identity.programUrl,evidencePath:path.slice(root.length+1),bytes:Buffer.byteLength(html)}}catch(error){failures.push(`${identity.programUrl}: ${String(error)}`);return null}})
  const successful=records.filter((record):record is NonNullable<typeof record>=>Boolean(record)),manifest={generatedAt:new Date().toISOString(),checkedAt:currentHongKongDate(),schoolId:target.schoolId,catalogProgramCount:target.expected,resolvedCount:successful.length,unresolvedCount:failures.length,concurrency:limit,records:successful,failures}
  await mkdir(resolve(directory,'..'),{recursive:true});await writeFile(resolve(directory,'all-program-pages.official.json'),`${JSON.stringify(manifest,null,2)}\n`)
  process.stdout.write(`${target.slug}: ${successful.length}/${target.expected} exact pages cached; ${failures.length} unresolved.\n`)
}
