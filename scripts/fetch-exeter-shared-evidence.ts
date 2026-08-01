import { resolve } from 'node:path'
import { readOfficialOrEvidence } from './lib/catalog-reconciliation'

type SharedSource={name:string;url:string;evidencePath:string;minLength?:number}

const sources:SharedSource[]=[
  ...['b1','b2','b3','f','g'].map(profile=>({name:`English language Profile ${profile.toUpperCase()}`,url:`https://www.exeter.ac.uk/study/englishlanguagerequirements/profile-${profile}/`,evidencePath:`docs/requirement-evidence/exeter/shared/english-profile-${profile}.html`,minLength:4_000})),
  {name:'Undergraduate how to apply',url:'https://www.exeter.ac.uk/undergraduate-degrees/apply/',evidencePath:'docs/requirement-evidence/exeter/shared/how-to-apply.html',minLength:6_000},
  {name:'Undergraduate application guidance',url:'https://www.exeter.ac.uk/study/undergraduate/applying/',evidencePath:'docs/requirement-evidence/exeter/shared/application-guidance.html',minLength:6_000},
]

const main=async()=>{
  const refresh=process.argv.includes('--refresh')
  const results=await Promise.allSettled(sources.map(async source=>({source,html:await readOfficialOrEvidence(source.url,resolve(process.cwd(),source.evidencePath),refresh,{minLength:source.minLength,timeoutMs:60_000,maxAttempts:3})})))
  const failures:string[]=[]
  results.forEach((result,index)=>{
    if(result.status==='fulfilled')process.stdout.write(`[cached Exeter shared evidence] ${result.value.source.name}: ${result.value.html.length} bytes -> ${result.value.source.evidencePath}\n`)
    else failures.push(`${sources[index].name}: ${result.reason instanceof Error?result.reason.message:String(result.reason)}`)
  })
  if(failures.length)throw new Error(`${failures.length}/${sources.length} Exeter shared evidence pages failed: ${failures.join('; ')}`)
}

await main()
