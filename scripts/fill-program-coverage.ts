import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { allSchools } from '../src/data/schools'
import { reviewedPrograms } from '../src/data/programs'
import type { ProgramCatalogCoverage, UndergraduateProgramIdentity } from '../src/types'

type Snapshot={generatedAt:string;checkedAt:string;methodology:string;records:UndergraduateProgramIdentity[];catalogs?:ProgramCatalogCoverage[];unresolved:Array<{schoolId:string;schoolName:string;reason:string;checkedAt:string}>}
const outputPath=resolve(process.cwd(),'src/data/program-identities.verified.json')
const reportPath=resolve(process.cwd(),'docs/program-identity-verification-report.json')
const checkedAt=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Hong_Kong',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())
const browserAgent='Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36'
const multiPartPublicSuffixes=new Set(['ac.uk','co.uk','edu.au','edu.cn','edu.hk','ac.nz','ac.jp','ac.kr','edu.sg','edu.my','com.hk','org.hk'])
const normalize=(value:string)=>value.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/&/g,'and').replace(/[^a-z0-9]+/g,' ').trim()
const slug=(value:string)=>normalize(value).replace(/\s+/g,'-').slice(0,100)
const decode=(value:string)=>value.replace(/&amp;/g,'&').replace(/&#39;|&#x27;/g,"'").replace(/&quot;/g,'"').replace(/&lt;/g,'<').replace(/&gt;/g,'>')
const officialDomain=(value:string)=>{const labels=new URL(value).hostname.replace(/^www\./,'').split('.');const suffix=labels.slice(-2).join('.');return labels.slice(-(multiPartPublicSuffixes.has(suffix)?3:2)).join('.')}
const sameOfficialDomain=(candidate:string,homepage:string)=>{try{return officialDomain(candidate)===officialDomain(homepage)}catch{return false}}
const request=async(url:string,timeout=20_000,userAgent=browserAgent)=>{const response=await fetch(url,{redirect:'follow',headers:{'User-Agent':userAgent},signal:AbortSignal.timeout(timeout)});if(!response.ok)throw new Error(`HTTP ${response.status}`);return {url:response.url||url,text:await response.text()}}
const strip=(value:string)=>decode(value.replace(/<script[\s\S]*?<\/script>/gi,' ').replace(/<style[\s\S]*?<\/style>/gi,' ').replace(/<[^>]+>/g,' ').replace(/[#*_`>]/g,' ').replace(/\s+/g,' ').trim())
const titleCandidates=(text:string)=>[
  ...[...text.matchAll(/^Title:\s*(.+)$/gim)].map(match=>match[1].trim()),
  ...[...text.matchAll(/^#\s+([^#\n].+)$/gm)].map(match=>match[1].trim()),
  ...[...text.matchAll(/<h1[^>]*>([\s\S]*?)<\/h1>/gi)].map(match=>strip(match[1])),
  ...[...text.matchAll(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/gi)].map(match=>decode(match[1])),
  ...[...text.matchAll(/<title[^>]*>([\s\S]*?)<\/title>/gi)].map(match=>strip(match[1])),
].filter(Boolean)
const credential=/\b(?:Bachelor(?:'s)?(?: of| in| degree| programme| program)?|B\.?Sc\.?|B\.?A\.?|B\.?Eng\.?|BFA|BDes|BBA|BCom|BComm|LLB|BASc|BArch|undergraduate degree|first[- ]cycle degree|Bachelorstudiengang|Bachelorabschluss|Licence|Laurea(?: triennale)?|Corsi? di laurea|Bacheloropleiding|Kandidatprogram)\b/i
const study=/\b(?:curriculum|degree requirements?|programme? structure|course structure|duration|academic years?|years? full[- ]time|credits?|UCAS code|award(?:ed)?|major requirements?|Regelstudienzeit|Leistungspunkte|ECTS|CFU|durée|durata|studieduur|omfattning)\b/i
const invalid=/404|page not found|admissions?|apply|getting started|how to|student guide|course search|degree finder|undergraduate (?:courses|programs|programmes|academics|studies|study)|program(?:me)? listing|course listing|school of|faculty of|department of|certificate|scholarship|news|event|campus tour|online event|research/i
const invalidUrl=/(?:^|\/)graduate(?:\/|$)|postgraduate|master|phd|doctor|certificate|short-course|news|events?|press|aktuelles|presse|blog|blogs|article|articles|story|stories|insight|scholarship|year-abroad|study-abroad|exchange|campus-tour|meet-us|online-event|admission(?:s)?\/?$|\.pdf(?:$|\?)/i
const isCandidateUrl=(url:string)=>!invalidUrl.test(url)&&/undergraduate|bachelor|degree|course|program|major|study|studium|studiengang|formation|licence|laurea|corsi|opleiding/i.test(url)
const hasSpecificProgramPath=(url:string)=>{try{return /(?:program(?:me)?s?|courses?|degrees?|majors?|study-programmes?|undergraduate-programmes?|studiengang|studiengaenge|studienangebot|formations?|licences?|laurea|corsi|opleidingen?)\/(?:[^/?#]+\/){0,3}[^/?#]{3,}/i.test(new URL(url).pathname)}catch{return false}}
const cleanTitle=(value:string)=>decode(value).split(/\s+[|–—]\s+/)[0].replace(/\s+-\s+(?:UCL|Study at .+|.+ University)$/i,'').replace(/\s+/g,' ').trim()
const degreeType=(name:string)=>name.match(/Bachelor(?:'s)?(?: of [A-Za-z &-]+)?|B\.?Sc\.?|B\.?A\.?|B\.?Eng\.?|LLB|BBA|Licence|Laurea|Bachelorstudiengang/i)?.[0]||'Undergraduate bachelor degree'
const subjectAreas=(name:string)=>[...new Set(normalize(name).split(' ').filter(term=>term.length>3&&!['bachelor','honours','degree','with','major','programme','program'].includes(term)))].slice(0,10)

const yahooUrls=async(query:string,homepage:string)=>{
  try{
    const result=await request(`https://search.yahoo.com/search?p=${encodeURIComponent(query)}`,18_000)
    const urls=new Set<string>()
    for(const raw of [...result.text.matchAll(/href=["']([^"']+)/gi)].map(match=>decode(match[1]))){
      const encoded=raw.match(/\/RU=([^/]+)\/RK=/)?.[1]
      if(!encoded)continue
      try{const url=decodeURIComponent(encoded);if(sameOfficialDomain(url,homepage)&&isCandidateUrl(url))urls.add(url)}catch{continue}
    }
    return [...urls]
  }catch{return []}
}
const queriesFor=(schoolName:string,country:string)=>{
  if(country==='Germany')return [`${schoolName} Informatik Bachelor`,`site:${schoolName} Bachelorstudiengang`]
  if(country==='France')return [`${schoolName} Licence informatique`,`${schoolName} bachelor business`]
  if(country==='Italy')return [`${schoolName} laurea informatica`,`${schoolName} bachelor business`]
  if(country==='Nordic Europe'||['Finland','Sweden','Denmark','Norway'].includes(country))return [`${schoolName} computer science bachelor programme`,`${schoolName} business bachelor`]
  return [`${schoolName} Computer Science bachelor`,`${schoolName} Business bachelor`,`${schoolName} Psychology bachelor`,`${schoolName} Engineering bachelor`]
}
const crawlKeywords=(country:string)=>{
  if(country==='Germany')return ['bachelorstudiengang','bachelor','studiengang']
  if(country==='France')return ['licence','bachelor','formation']
  if(country==='Italy')return ['laurea','bachelor','corsi']
  if(country==='Netherlands')return ['bachelor','opleiding','programme']
  if(country==='Nordic Europe'||['Finland','Sweden','Denmark','Norway'].includes(country))return ['bachelor','programme','kandidat']
  return ['bachelor','undergraduate','degree','major']
}
const commonCrawlUrls=async(homepage:string,country:string)=>{
  const domain=officialDomain(homepage);const urls=new Set<string>()
  for(const keyword of crawlKeywords(country)){
    const endpoint=`https://index.commoncrawl.org/CC-MAIN-2026-25-index?url=${encodeURIComponent(domain)}&matchType=domain&output=json&filter=status:200&filter=url:${encodeURIComponent(keyword)}&collapse=urlkey&limit=40`
    try{
      const response=await fetch(endpoint,{signal:AbortSignal.timeout(25_000)})
      if(!response.ok)continue
      for(const line of (await response.text()).split('\n').filter(Boolean)){
        try{const row=JSON.parse(line) as {url?:string};if(row.url&&sameOfficialDomain(row.url,homepage)&&isCandidateUrl(row.url)&&hasSpecificProgramPath(row.url))urls.add(row.url)}catch{continue}
      }
    }catch{continue}
    if(urls.size>=20)break
  }
  const score=(url:string)=>Number(/bachelor|licence|laurea|undergraduate/i.test(url))*3+Number(/(?:program|programme|course|degree|major|studiengang|formation|corsi|opleiding)\/.+/i.test(url))*4-Number(invalidUrl.test(url))*10
  return [...urls].sort((a,b)=>score(b)-score(a)).slice(0,30)
}
const verify=async(schoolId:string,url:string,homepage:string):Promise<UndergraduateProgramIdentity|null>=>{
  if(!sameOfficialDomain(url,homepage)||invalidUrl.test(url))return null
  try{
    let text=''
    try{const direct=await request(url,16_000,'GlobalPathFinderProgramVerifier/1.0 (+educational data maintenance)');text=direct.text}catch{/* text rendering below */}
    if(!text||/just a moment|performing security verification|enable javascript and cookies to continue/i.test(text.slice(0,4000)))text=(await request(`https://r.jina.ai/${url}`,25_000)).text
    const body=strip(text).slice(0,80_000)
    if(!credential.test(body)||!study.test(body)||/404\s+(?:page )?not found/i.test(body.slice(0,3000)))return null
    const title=titleCandidates(text).map(cleanTitle).find(value=>value.length>=4&&value.length<=180&&!invalid.test(value)&&(credential.test(value)||(/computer|business|psychology|engineering|economics|design|media|science|law|nursing|architecture|medicine|arts?/i.test(value)&&hasSpecificProgramPath(url))))
    if(!title)return null
    return {id:`program-${schoolId}-${slug(title)}-${slug(url).slice(-24)}`,schoolId,officialName:title,degreeType:degreeType(title),subjectAreas:subjectAreas(title),programUrl:url,sourceUrl:url,sourceName:'Official university program page',checkedAt,status:'verified-identity',discoveryMethod:'official-course-page',confidence:.9,note:'Exact undergraduate program identity and official URL verified. A read-only rendering of the same official URL may be used when the official site blocks automated text access. Fees, requirements, deadlines and outcomes require separate field-level verification.'}
  }catch{return null}
}

const main=async()=>{
  const snapshot=JSON.parse(await readFile(outputPath,'utf8')) as Snapshot
  const catalogs=snapshot.catalogs||[]
  let records=snapshot.records.filter(record=>!invalidUrl.test(record.programUrl)&&!/(preparing for|global workplace|student guide|undergraduate business programs|undergraduate studies? at|undergraduate studies?)$/i.test(record.officialName))
  const covered=new Set([...records.map(record=>record.schoolId),...reviewedPrograms.map(program=>program.schoolId)])
  let unresolved=allSchools.filter(school=>!covered.has(school.id)).map(school=>snapshot.unresolved.find(item=>item.schoolId===school.id)||{schoolId:school.id,schoolName:school.name,reason:'No exact current undergraduate program identity has passed verification yet.',checkedAt})
  const only=process.argv.find(argument=>argument.startsWith('--school='))?.slice('--school='.length)
  const targets=allSchools.filter(school=>!covered.has(school.id)&&(!only||school.id===only||normalize(school.name)===normalize(only)||school.aliases.some(alias=>normalize(alias)===normalize(only))))
  let cursor=0;let completed=0;let saveChain=Promise.resolve();let lastCheckpointAt=Date.now();let lastCheckpointCompleted=0
  const checkpointInterval=Math.max(1,Number(process.argv.find(argument=>argument.startsWith('--checkpoint-every='))?.slice('--checkpoint-every='.length)||10))
  const queueCheckpoint=(checkpoint:Snapshot,force=false)=>{
    if(!force&&completed-lastCheckpointCompleted<checkpointInterval&&Date.now()-lastCheckpointAt<30_000)return saveChain
    lastCheckpointCompleted=completed;lastCheckpointAt=Date.now()
    saveChain=saveChain.then(()=>writeFile(outputPath,`${JSON.stringify(checkpoint,null,2)}\n`,'utf8'))
    return saveChain
  }
  const processSchool=async(index:number)=>{
    const school=targets[index];const homepage=school.institutionIdentity?.officialHomepage||school.source.url
    let found:UndergraduateProgramIdentity|null=null
    for(const query of queriesFor(school.name,school.country)){
      const urls=await yahooUrls(query,homepage)
      for(const url of urls.slice(0,12)){found=await verify(school.id,url,homepage);if(found)break}
      if(found)break
    }
    if(!found){
      const urls=await commonCrawlUrls(homepage,school.country)
      for(const url of urls){found=await verify(school.id,url,homepage);if(found)break}
    }
    records=records.filter(record=>record.schoolId!==school.id);unresolved=unresolved.filter(record=>record.schoolId!==school.id)
    if(found)records.push(found);else unresolved.push({schoolId:school.id,schoolName:school.name,reason:'No exact current undergraduate program page passed official-domain, credential and study-structure verification through the public search discovery path.',checkedAt})
    completed+=1;process.stdout.write(`[${completed}/${targets.length}] ${school.name}: ${found?.officialName||'unresolved'}\n`)
    const checkpoint:Snapshot={generatedAt:new Date().toISOString(),checkedAt,methodology:'Minimum exact-program coverage: official-domain search discovery followed by current official-page credential and study-structure verification. Search is discovery only and is never stored as the source.',records,catalogs,unresolved}
    await queueCheckpoint(checkpoint)
  }
  const worker=async()=>{while(true){const index=cursor++;if(index>=targets.length)return;await processSchool(index)}}
  await Promise.all(Array.from({length:5},()=>worker()))
  records=[...new Map(records.map(record=>[`${record.schoolId}::${normalize(record.officialName)}`,record])).values()].sort((a,b)=>a.schoolId.localeCompare(b.schoolId)||a.officialName.localeCompare(b.officialName))
  const finalCovered=new Set([...records.map(record=>record.schoolId),...reviewedPrograms.map(program=>program.schoolId)])
  const final:Snapshot={generatedAt:new Date().toISOString(),checkedAt,methodology:'Minimum exact-program coverage: official-domain search discovery followed by current official-page credential and study-structure verification. Search is discovery only and is never stored as the source.',records,catalogs,unresolved}
  await writeFile(outputPath,`${JSON.stringify(final,null,2)}\n`,'utf8');await writeFile(reportPath,`${JSON.stringify({summary:{institutions:allSchools.length,programIdentities:records.length,coveredInstitutions:finalCovered.size,unresolvedInstitutions:unresolved.length},...final},null,2)}\n`,'utf8')
  process.stdout.write(`Coverage ${finalCovered.size}/${allSchools.length}; unresolved ${unresolved.length}.\n`)
}
await main()
