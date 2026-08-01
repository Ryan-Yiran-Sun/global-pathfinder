import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../src/types'
import { writeJsonAtomic } from './lib/atomic-json'

type Stage={records:UndergraduateProgramIdentity[]}
const root=process.cwd(),directory=resolve(root,'docs/requirement-evidence/paris-cite/pages'),refresh=process.argv.includes('--refresh')
const hash=(url:string)=>createHash('sha1').update(url).digest('hex').slice(0,16)
const pagePath=(url:string)=>resolve(directory,`${hash(url)}.html`)
const read=async(url:string)=>{if(!refresh)try{return await readFile(pagePath(url),'utf8')}catch(error){if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error};const response=await fetch(url,{headers:{'User-Agent':'GlobalPathFinderCatalogMaintainer/1.0'},signal:AbortSignal.timeout(60_000)});if(!response.ok)throw new Error(`${url}: HTTP ${response.status}`);const html=await response.text();if(html.length<5_000)throw new Error(`${url}: short official page`);await mkdir(directory,{recursive:true});await writeFile(pagePath(url),html);return html}
const childLinks=(html:string)=>[...html.matchAll(/<a\s+([^>]*class="[^"]*ametys-external-links-list__link[^"]*"[^>]*)>/g)].map(match=>{const href=match[1].match(/href="([^"]+)"/)?.[1];return href?new URL(href,'https://odf.u-paris.fr').toString():''}).filter(url=>url.includes('/offre-de-formation/'))
const pool=async<T,R>(items:T[],limit:number,worker:(item:T)=>Promise<R>)=>{const output:R[]=[];let cursor=0;await Promise.all(Array.from({length:Math.min(limit,items.length)},async()=>{while(cursor<items.length){const index=cursor++;output[index]=await worker(items[index])}}));return output}
const main=async()=>{const stage=JSON.parse(await readFile(resolve(root,'docs/staging/france-catalog-batch/catalog-france-14.catalog-reconciliation.json'),'utf8')) as Stage;const parents=await pool(stage.records,8,async identity=>({identity,html:await read(identity.programUrl)}));const manifest=[];for(const parent of parents){const children=[...new Set(childLinks(parent.html))];manifest.push({programUrl:parent.identity.programUrl,parentEvidencePath:pagePath(parent.identity.programUrl).replace(`${root}/`,''),childUrls:children})}const allChildren=[...new Set(manifest.flatMap(item=>item.childUrls))];await pool(allChildren,8,read);await writeJsonAtomic(resolve(root,'docs/requirement-evidence/paris-cite/manifest.json'),{checkedAt:'2026-07-30',programCount:stage.records.length,childPageCount:allChildren.length,records:manifest.map(item=>({...item,childEvidencePaths:item.childUrls.map(url=>pagePath(url).replace(`${root}/`,''))}))});console.log(`Paris Cité cached ${stage.records.length} parent pages and ${allChildren.length} exact pathway pages.`)}
await main()
