import { resolve } from 'node:path'
import { readOfficialOrEvidence } from './lib/catalog-reconciliation'

type Candidate={schoolId:string;schoolName:string;url:string;evidencePath:string}

const candidates:Candidate[]=[
  {schoolId:'catalog-canada-21',schoolName:'Ontario Tech University',url:'https://ontariotechu.ca/programs/undergraduate/index.php',evidencePath:'docs/catalog-evidence/ontario-tech/undergraduate-index.html'},
  {schoolId:'catalog-united-kingdom-30',schoolName:'University of Stirling',url:'https://www.stir.ac.uk/courses/undergraduate-listing/',evidencePath:'docs/catalog-evidence/stirling/undergraduate-listing.html'},
  {schoolId:'catalog-canada-18',schoolName:'Memorial University of Newfoundland',url:'https://www.mun.ca/undergrad/programs/',evidencePath:'docs/catalog-evidence/memorial/undergraduate-programs.html'},
  {schoolId:'catalog-ireland-5',schoolName:'Technological University Dublin',url:'https://www.tudublin.ie/study/a-z-courses/',evidencePath:'docs/catalog-evidence/tu-dublin/a-z-courses.html'},
  {schoolId:'catalog-united-kingdom-11',schoolName:'Loughborough University',url:'https://www.lboro.ac.uk/study/undergraduate/courses/',evidencePath:'docs/catalog-evidence/loughborough/undergraduate-courses.html'},
  {schoolId:'catalog-united-kingdom-14',schoolName:'University of Exeter',url:'https://www.exeter.ac.uk/study/undergraduate/courses/',evidencePath:'docs/catalog-evidence/exeter/undergraduate-courses.html'},
]

const main=async()=>{
  const refresh=process.argv.includes('--refresh')
  const requestedIds=new Set(process.argv.filter(argument=>argument.startsWith('--institution=')).map(argument=>argument.slice(14)))
  const selected=requestedIds.size?candidates.filter(candidate=>requestedIds.has(candidate.schoolId)):candidates
  const results=await Promise.allSettled(selected.map(async candidate=>{
    const html=await readOfficialOrEvidence(candidate.url,resolve(process.cwd(),candidate.evidencePath),refresh,{minLength:8_000,timeoutMs:90_000})
    return {...candidate,bytes:html.length}
  }))
  const failures:string[]=[]
  results.forEach((result,index)=>{
    const candidate=selected[index]
    if(result.status==='fulfilled')process.stdout.write(`[cached official directory] ${candidate.schoolName}: ${result.value.bytes} bytes -> ${candidate.evidencePath}\n`)
    else{failures.push(`${candidate.schoolId}: ${result.reason instanceof Error?result.reason.message:String(result.reason)}`);process.stderr.write(`[directory fetch failed] ${candidate.schoolName}: ${result.reason instanceof Error?result.reason.message:String(result.reason)}\n`)}
  })
  if(failures.length)throw new Error(`${failures.length}/${selected.length} official directory fetches failed; successful evidence files were preserved atomically. ${failures.join('; ')}`)
}

await main()
