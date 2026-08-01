import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { canonicalCatalogUrl, readOfficialOrEvidence } from './lib/catalog-reconciliation'
import { ontarioTechExclusionReason, parseOntarioTechDirectorySnapshot } from './lib/ontario-tech-catalog-reconciliation'

const root=process.cwd();const evidenceDirectory='docs/catalog-evidence/ontario-tech/program-pages';const refresh=process.argv.includes('--refresh')
const concurrency=Math.max(1,Math.min(10,Number(process.argv.find(argument=>argument.startsWith('--concurrency='))?.slice(14)||8)))
const matchArgument=process.argv.find(argument=>argument.startsWith('--match='))?.slice(8);const match=matchArgument?new RegExp(matchArgument,'i'):null
const limitArgument=process.argv.find(argument=>argument.startsWith('--limit='))?.slice(8);const limit=limitArgument?Math.max(1,Number(limitArgument)):Number.POSITIVE_INFINITY
export const ontarioTechEvidenceName=(url:string)=>`${createHash('sha1').update(canonicalCatalogUrl(url)).digest('hex').slice(0,12)}.html`

const main=async()=>{
  const rows=parseOntarioTechDirectorySnapshot(await readFile(resolve(root,'docs/catalog-evidence/ontario-tech/program-directory.official.json'),'utf8')).filter(row=>!ontarioTechExclusionReason(row))
  const selected=rows.filter(row=>!match||match.test(`${row.name} ${row.url}`)).slice(0,limit)
  if(!selected.length)throw new Error('Ontario Tech: no current bachelor rows matched the requested page-cache probe.')
  const cursor={value:0};let completed=0;let cacheHits=0;let fetched=0;const failures:Array<{name:string;url:string;reason:string}>=[]
  const worker=async()=>{while(cursor.value<selected.length){const row=selected[cursor.value++];const path=resolve(root,evidenceDirectory,ontarioTechEvidenceName(row.url));try{let cached=true;try{await readFile(path,'utf8')}catch(error){if((error as NodeJS.ErrnoException).code==='ENOENT')cached=false;else throw error}await readOfficialOrEvidence(row.url,path,refresh,{minLength:5_000,timeoutMs:60_000,maxAttempts:3});if(cached&&!refresh)cacheHits+=1;else fetched+=1}catch(error){failures.push({name:row.name,url:row.url,reason:String(error)})}finally{completed+=1;if(completed===selected.length||completed%10===0)process.stdout.write(`Ontario Tech: checked ${completed}/${selected.length} selected exact pages; ${cacheHits} cache hits, ${fetched} fetched, ${failures.length} failures.\n`)}}}
  await Promise.all(Array.from({length:Math.min(concurrency,selected.length)},()=>worker()))
  if(failures.length)throw new Error(`Ontario Tech: ${failures.length}/${selected.length} exact pages failed: ${failures.slice(0,12).map(item=>`${item.name}: ${item.reason}`).join('; ')}`)
}

await main()
