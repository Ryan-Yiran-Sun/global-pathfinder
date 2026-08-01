import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { canonicalCatalogUrl } from '../lib/catalog-reconciliation'

type StagedCatalog={records:UndergraduateProgramIdentity[]}
const schoolId='catalog-germany-4',root=process.cwd(),directory=resolve(root,'docs/requirement-evidence/fu-berlin/program-pages')
const concurrency=12
const fileName=(index:number)=>`${String(index+1).padStart(3,'0')}.html`
const fetchPage=async(record:UndergraduateProgramIdentity,index:number,refresh:boolean)=>{
  const path=resolve(directory,fileName(index))
  if(!refresh){try{const cached=await readFile(path,'utf8');if(cached.length>1_500)return}catch(error){if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error}}
  let lastError:unknown
  for(let attempt=1;attempt<=3;attempt+=1){
    try{
      const response=await fetch(record.programUrl,{redirect:'follow',headers:{'User-Agent':'GlobalPathFinderCatalogMaintainer/1.0 (+educational data maintenance)','Accept':'text/html,application/xhtml+xml'},signal:AbortSignal.timeout(60_000)})
      if(!response.ok)throw new Error(`HTTP ${response.status}`)
      const html=await response.text();if(html.length<1_500)throw new Error(`short response ${html.length}`)
      const temporary=`${path}.${process.pid}.${Date.now()}.tmp`;await writeFile(temporary,`<!-- pathfinder-source-url: ${canonicalCatalogUrl(record.programUrl)} -->\n${html}`,'utf8');await rename(temporary,path);return
    }catch(error){lastError=error;if(attempt<3)await new Promise(resolveDelay=>setTimeout(resolveDelay,500*2**attempt))}
  }
  throw new Error(`${record.officialName}: ${lastError instanceof Error?lastError.message:String(lastError)}`)
}

const main=async()=>{
  const input=process.argv.find(argument=>argument.startsWith('--catalog='))?.slice(10)||'docs/catalog-stage/catalog-germany-4.json'
  const staged=JSON.parse(await readFile(resolve(root,input),'utf8')) as StagedCatalog
  const records=staged.records.filter(record=>record.schoolId===schoolId)
  if(records.length!==127)throw new Error(`Expected staged 127-program FU Berlin catalogue; found ${records.length}.`)
  await mkdir(directory,{recursive:true})
  let cursor=0,completed=0
  const failures:Array<{name:string;reason:string}>=[]
  await Promise.all(Array.from({length:concurrency},async()=>{while(true){const index=cursor++;if(index>=records.length)return;try{await fetchPage(records[index],index,process.argv.includes('--refresh'));completed+=1;if(completed%20===0)process.stdout.write(`${completed}/${records.length}\n`)}catch(error){failures.push({name:records[index].officialName,reason:error instanceof Error?error.message:String(error)})}}}))
  if(failures.length)throw new Error(`${failures.length} programme pages failed: ${JSON.stringify(failures.slice(0,10))}`)
  process.stdout.write(`Cached ${completed}/${records.length} FU Berlin exact programme pages with concurrency ${concurrency}.\n`)
}

if(process.argv[1]?.endsWith('fu-berlin-course-page-cache.ts'))await main()
