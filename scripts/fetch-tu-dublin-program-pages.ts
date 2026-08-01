import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { canonicalCatalogUrl, readOfficialOrEvidence } from './lib/catalog-reconciliation'
import { parseTuDublinUndergraduateDirectory } from './lib/tu-dublin-catalog-reconciliation'

const root=process.cwd();const catalogUrl='https://www.tudublin.ie/study/a-z-courses/';const evidenceDirectory='docs/catalog-evidence/tu-dublin/program-pages';const refresh=process.argv.includes('--refresh')
const concurrency=Math.max(1,Math.min(10,Number(process.argv.find(argument=>argument.startsWith('--concurrency='))?.slice(14)||8)))
const matchArg=process.argv.find(argument=>argument.startsWith('--match='))?.slice(8);const match=matchArg?new RegExp(matchArg,'i'):null
const limitArg=process.argv.find(argument=>argument.startsWith('--limit='))?.slice(8);const limit=limitArg?Math.max(1,Number(limitArg)):Number.POSITIVE_INFINITY
const evidenceName=(url:string)=>`${createHash('sha1').update(canonicalCatalogUrl(url)).digest('hex').slice(0,12)}.html`

const main=async()=>{
  const directory=await readFile(resolve(root,'docs/catalog-evidence/tu-dublin/a-z-courses.html'),'utf8')
  const rows=parseTuDublinUndergraduateDirectory(directory,catalogUrl)
  const selected=rows.filter(row=>!match||match.test(`${row.officialName} ${row.programUrl}`)).slice(0,limit)
  if(!selected.length)throw new Error('TU Dublin: no official program rows matched the requested probe.')
  const cursor={value:0};let completed=0;const failures:Array<{name:string;url:string;reason:string}>=[]
  const worker=async()=>{while(cursor.value<selected.length){const row=selected[cursor.value++];try{await readOfficialOrEvidence(row.programUrl,resolve(root,evidenceDirectory,evidenceName(row.programUrl)),refresh,{minLength:4_000,timeoutMs:60_000,maxAttempts:3})}catch(error){failures.push({name:row.officialName,url:row.programUrl,reason:String(error)})}finally{completed+=1;if(completed===selected.length||completed%10===0)process.stdout.write(`TU Dublin: cached ${completed}/${selected.length} selected pages; ${failures.length} failures.\n`)}}}
  await Promise.all(Array.from({length:Math.min(concurrency,selected.length)},()=>worker()))
  if(failures.length)throw new Error(`TU Dublin: ${failures.length}/${selected.length} pages failed: ${failures.slice(0,12).map(item=>`${item.name}: ${item.reason}`).join('; ')}`)
}

await main()
