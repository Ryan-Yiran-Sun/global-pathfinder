import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'

type Staged={records:UndergraduateProgramIdentity[]}
const root=process.cwd(),schoolId='catalog-germany-6',directory=resolve(root,'docs/requirement-evidence/freiburg/program-pages'),concurrency=12
const main=async()=>{
  const catalog=JSON.parse(await readFile(resolve(root,'docs/catalog-stage/catalog-germany-6.json'),'utf8')) as Staged,records=catalog.records.filter(row=>row.schoolId===schoolId)
  if(records.length!==110)throw new Error(`Expected 110 Freiburg routes, found ${records.length}`);await mkdir(directory,{recursive:true});let cursor=0,completed=0;const failures:string[]=[]
  await Promise.all(Array.from({length:concurrency},async()=>{while(true){const index=cursor++;if(index>=records.length)return;const record=records[index],path=resolve(directory,`${String(index+1).padStart(3,'0')}.html`);try{if(!process.argv.includes('--refresh')){try{if((await readFile(path,'utf8')).length>10_000){completed++;continue}}catch{void 0}}let html='',error:unknown;for(let attempt=1;attempt<=3;attempt+=1){try{const response=await fetch(record.programUrl,{headers:{'User-Agent':'GlobalPathFinderCatalogMaintainer/1.0 (+educational data maintenance)'},signal:AbortSignal.timeout(60_000)});if(!response.ok)throw new Error(`HTTP ${response.status}`);html=await response.text();if(html.length<10_000)throw new Error(`short ${html.length}`);break}catch(caught){error=caught;if(attempt<3)await new Promise(r=>setTimeout(r,500*2**attempt))}}if(!html)throw error;const temporary=`${path}.${process.pid}.${Date.now()}.tmp`;await writeFile(temporary,`<!-- pathfinder-source-url: ${record.programUrl} -->\n${html}`);await rename(temporary,path);completed++;if(completed%20===0)process.stdout.write(`${completed}/${records.length}\n`)}catch(error){failures.push(`${record.officialName}: ${error instanceof Error?error.message:String(error)}`)}}}))
  if(failures.length)throw new Error(`${failures.length} failures: ${failures.slice(0,10).join('; ')}`);process.stdout.write(`Cached ${completed}/${records.length} Freiburg pages.\n`)
}
if(process.argv[1]?.endsWith('freiburg-course-page-cache.ts'))await main()
