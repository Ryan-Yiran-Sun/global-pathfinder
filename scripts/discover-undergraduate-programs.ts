import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { allSchools } from '../src/data/schools'
import { reviewedPrograms } from '../src/data/programs'
import type { ProgramCatalogCoverage, UndergraduateProgramIdentity } from '../src/types'

type Snapshot={
  generatedAt:string
  checkedAt:string
  methodology:string
  records:UndergraduateProgramIdentity[]
  catalogs?:ProgramCatalogCoverage[]
  unresolved:Array<{schoolId:string;schoolName:string;reason:string;checkedAt:string}>
}

const officialCatalogSeeds=new Map<string,string[]>(Object.entries({
  mit:['https://catalog.mit.edu/degree-charts/'],
  oxford:['https://www.ox.ac.uk/admissions/undergraduate/courses/course-listing/mathematics','https://www.ox.ac.uk/admissions/undergraduate/courses/course-listing'],
  ucl:['https://www.ucl.ac.uk/prospective-students/undergraduate/degrees'],
  purdue:['https://admissions.purdue.edu/majors/'],
  ubc:['https://you.ubc.ca/programs/'],
  waterloo:['https://uwaterloo.ca/future-students/programs'],
  alberta:['https://www.ualberta.ca/en/undergraduate-programs/index.html'],
  hku:['https://admissions.hku.hk/programmes/'],
  nus:['https://nus.edu.sg/oam/academic-programmes/'],
  'smu-sg':['https://admissions.smu.edu.sg/programmes'],
  'cityu-hk':['https://www.cityu.edu.hk/admo/programmes'],
  'catalog-australia-0':['https://programsandcourses.anu.edu.au/'],
  unsw:['https://www.handbook.unsw.edu.au/undergraduate'],
  monash:['https://www.monash.edu/study/courses/find-a-course'],
  'catalog-australia-2':['https://study.uq.edu.au/study-options/programs'],
  'catalog-australia-9':['https://www.griffith.edu.au/study/degrees'],
  'catalog-australia-10':['https://www.uow.edu.au/study/courses/'],
  'catalog-australia-11':['https://www.curtin.edu.au/study/undergraduate/'],
  'catalog-australia-12':['https://www.latrobe.edu.au/courses'],
}))

const projectRoot=process.cwd()
const outputPath=resolve(projectRoot,'src/data/program-identities.verified.json')
const reportPath=resolve(projectRoot,'docs/program-identity-verification-report.json')
const normalize=(value:string)=>value.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/&/g,'and').replace(/[^a-z0-9]+/g,' ').trim()
const slug=(value:string)=>normalize(value).replace(/\s+/g,'-').slice(0,100)
const decode=(value:string)=>value.replace(/&amp;/g,'&').replace(/&#39;/g,"'").replace(/&quot;/g,'"').replace(/&lt;/g,'<').replace(/&gt;/g,'>')
const stripHtml=(value:string)=>decode(value.replace(/<script[\s\S]*?<\/script>/gi,' ').replace(/<style[\s\S]*?<\/style>/gi,' ').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim())
const multiPartPublicSuffixes=new Set(['ac.uk','co.uk','edu.au','edu.cn','edu.hk','ac.nz','ac.jp','ac.kr','edu.sg','edu.my','com.hk','org.hk'])
const officialDomain=(value:string)=>{
  const labels=new URL(value).hostname.replace(/^www\./,'').split('.')
  const suffix=labels.slice(-2).join('.')
  return labels.slice(-(multiPartPublicSuffixes.has(suffix)?3:2)).join('.')
}
const sameOfficialDomain=(candidate:string,base:string)=>{
  try{
    return officialDomain(candidate)===officialDomain(base)
  }catch{return false}
}
const isOfficialForSchool=(candidate:string,homepage:string,seeds:string[]=[])=>(sameOfficialDomain(candidate,homepage)||seeds.some(seed=>sameOfficialDomain(candidate,seed)))
const isLikelyProgramUrl=(url:string)=>{
  const value=url.toLowerCase()
  if(/(?:^|\/)graduate(?:\/|$)|postgraduate|masters?|phd|doctor(?:al|ate)?|research-degree|short-course|professional-development|prize|award|scholarship|news|event|events?|alumni|student-administration|program-administration|policy|regulation|handbook\/archive|year-abroad|study-abroad|exchange|centers?-and-institutes|certificates?(?:\/|$)|modules?(?:\/|$)|course-units?|campus-tour|meet-us|online-events?|recommendations?-admission|curriculum(?:\/|$)/.test(value)) return false
  const dated=value.match(/(?:^|\/)(20\d{2})(?:\/|$)/)?.[1]
  if(dated&&Number(dated)<new Date().getUTCFullYear()-1) return false
  return /undergraduate|bachelor|course|program|programme|degree|study|major|academics|studium|studiengang|studienangebot|formation|formations|licence|laurea|corsi|opleiding/.test(value)
}
const request=async(url:string,attempts=3,timeout=25_000,userAgent='GlobalPathFinderProgramVerifier/1.0 (+educational data maintenance)')=>{
  let last:unknown
  for(let attempt=1;attempt<=attempts;attempt+=1){
    try{
      const response=await fetch(url,{redirect:'follow',headers:{'User-Agent':userAgent},signal:AbortSignal.timeout(timeout)})
      if(!response.ok) throw new Error(`HTTP ${response.status}`)
      return {url:response.url||url,text:await response.text(),contentType:response.headers.get('content-type')||''}
    }catch(error){last=error;await new Promise(resolveDelay=>setTimeout(resolveDelay,300*attempt))}
  }
  throw last
}
const xmlUrls=(xml:string)=>[...xml.matchAll(/<loc>([\s\S]*?)<\/loc>/gi)].map(match=>decode(match[1].trim()))
const sitemapSeeds=(homepage:string)=>{
  const origin=new URL(homepage).origin
  return [`${origin}/sitemap.xml`,`${origin}/sitemap_index.xml`,`${origin}/sitemap-index.xml`]
}
const robotsSitemaps=async(homepage:string)=>{
  try{
    const robots=await request(`${new URL(homepage).origin}/robots.txt`,1)
    return [...robots.text.matchAll(/^sitemap:\s*(.+)$/gim)].map(match=>match[1].trim())
  }catch{return []}
}
const discoverSitemapUrls=async(homepage:string)=>{
  const queue=[...await robotsSitemaps(homepage),...sitemapSeeds(homepage)]
  const visited=new Set<string>();const candidates=new Set<string>()
  while(queue.length&&visited.size<30&&candidates.size<2500){
    const sitemap=queue.shift()!
    if(visited.has(sitemap)||!sameOfficialDomain(sitemap,homepage)) continue
    visited.add(sitemap)
    try{
      const result=await request(sitemap,1)
      const urls=xmlUrls(result.text)
      for(const url of urls){
        if(!sameOfficialDomain(url,homepage)) continue
        if(/\.xml($|\?)/i.test(url)&&queue.length<60) queue.push(url)
        else if(isLikelyProgramUrl(url)) candidates.add(url)
      }
    }catch{continue}
  }
  return [...candidates]
}
const titleCandidates=(html:string)=>[
  ...[...html.matchAll(/<h1[^>]*>([\s\S]*?)<\/h1>/gi)].map(match=>stripHtml(match[1])),
  ...[...html.matchAll(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/gi)].map(match=>decode(match[1])),
  ...[...html.matchAll(/<title[^>]*>([\s\S]*?)<\/title>/gi)].map(match=>stripHtml(match[1])),
  ...[...html.matchAll(/^Title:\s*(.+)$/gim)].map(match=>match[1].trim()),
  ...[...html.matchAll(/^#\s+([^#\n].+)$/gm)].map(match=>match[1].trim()),
].filter(Boolean)
const hasCredentialEvidence=(body:string)=>/\b(?:Bachelor(?:'s)?(?: of| in)|Bachelor degree|undergraduate degree|B\.?Sc\.?|B\.?A\.?|B\.?Eng\.?|BFA|BDes|BBA|BCom|BComm|LLB|BASc|BArch|first[- ]cycle degree|Bachelorstudiengang|Bachelorabschluss|Licence|Laurea(?: triennale)?|Corsi? di laurea|Bacheloropleiding)\b/i.test(body)
const hasStudyEvidence=(body:string)=>/\b(?:curriculum|degree requirements?|programme? structure|course structure|duration|years? full[- ]time|credits?|UCAS code|award(?:ed)?|major requirements?|Regelstudienzeit|Leistungspunkte|ECTS|CFU|durée|durata|studieduur)\b/i.test(body)
const degreeName=(html:string,url:string)=>{
  const candidates=titleCandidates(html)
  const body=stripHtml(html).slice(0,60_000)
  const direct=candidates.find(value=>/\bBachelor(?:'s)?(?: of| in| and|$)|\b(?:B\.?Sc\.?|B\.?A\.?|B\.?Eng\.?|BFA|BDes|BBA|BCom|BComm|LLB|BASc|BArch)(?:\b|\s*\()|\b(?:Bachelorstudiengang|Licence|Laurea(?: triennale)?)\b/i.test(value.trim()))
  const pathname=new URL(url).pathname
  const programPath=/(?:\/)(?:courses?|program(?:me)?s?|degrees?|degree-charts|majors?|academics)(?:\/)(?:[^/?#]+\/){0,3}[^/?#]+(?:\.html?)?\/?$/i.test(pathname)
  const credentialEvidence=hasCredentialEvidence(body)
  const ukCourseEvidence=/\bentry qualifications?\b/i.test(body)&&/\bcourse duration\b/i.test(body)&&/\bUCAS code\b/i.test(body)
  const studyEvidence=hasStudyEvidence(body)
  const plain=candidates.find(()=>programPath&&(credentialEvidence||ukCourseEvidence)&&studyEvidence)
  const raw=direct||plain
  if(!raw) return null
  const cleaned=raw.split(/\s+[|–—]\s+/)[0].replace(/\s+/g,' ').replace(/\s+-\s+[^-]{2,60}$/,'').trim()
  if(cleaned.length<4||cleaned.length>180||/^(?:student guide|undergraduate academics|school of economics|where do i start\??|getting started|how to apply|find your course|choosing what to study|undergraduate|bachelor(?:'s)? degrees?|courses?|program(?:me)?s?|degree finder|course search|study|academics|admissions?|certificates?|centers?(?: and| &) institutes?)$/i.test(cleaned)||/\b(?:university|college|institute of technology)\b/i.test(cleaned)||/404|page not found|admissions|apply now|undergraduate courses|undergraduate programs|course search|course catalog|course catalogue|subject listing|prize|award|scholarship|why study|used foundation|program information|program rules|pathway|online events?|governor general|campus tour|recommendations? for .*admission/i.test(cleaned)) return null
  return cleaned
}
const extractLinks=(html:string,base:string)=>[
  ...html.matchAll(/(?:href|data-href)=["']([^"'#]+)["']/gi),
  ...html.matchAll(/\[[^\]]+\]\((https?:\/\/[^\s)#]+(?:\([^)]*\)[^\s)#]*)?)(?:#[^)]*)?\)/gi),
].flatMap(match=>{try{return [new URL(decode(match[1]),base).toString()]}catch{return []}})
const degreeType=(name:string)=>name.match(/Bachelor(?:'s)?(?: of [A-Za-z &-]+)?|BSc|BA|BEng|LLB|BBA/i)?.[0]||'Undergraduate bachelor degree'
const subjectAreas=(name:string)=>{
  const terms=normalize(name).split(' ').filter(term=>term.length>3&&!['bachelor','honours','degree','with','major'].includes(term))
  return [...new Set(terms)].slice(0,10)
}
const searchOfficialProgramUrls=async(homepage:string,schoolName:string)=>{
  const domain=officialDomain(homepage)
  const queries=[
    `site:${domain} (undergraduate course OR bachelor degree OR BSc OR Bachelorstudiengang OR Licence OR Laurea)`,
    `${schoolName} Computer Science bachelor`,
    `${schoolName} Business bachelor`,
    `${schoolName} Psychology bachelor`,
  ]
  const urls=new Set<string>()
  const browserAgent='Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36'
  const accept=(url:string)=>{if(sameOfficialDomain(url,homepage)&&isLikelyProgramUrl(url)) urls.add(url)}
  for(const query of queries){
    const preciseQuery=query.startsWith(schoolName)
    try{
      const result=await request(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`,1,10_000,browserAgent)
      for(const raw of [...result.text.matchAll(/href=["']([^"']+)/gi)].map(match=>decode(match[1]))){
        try{
          const redirect=new URL(raw.startsWith('//')?`https:${raw}`:raw,'https://duckduckgo.com/')
          const url=redirect.searchParams.get('uddg')||redirect.toString()
          accept(url)
        }catch{continue}
      }
    }catch{continue}
    if(urls.size<4){
      try{
        const result=await request(`https://www.google.com/search?q=${encodeURIComponent(query)}&num=10`,1,10_000,browserAgent)
        for(const raw of [...result.text.matchAll(/href=["']([^"']+)/gi)].map(match=>decode(match[1]))){
          try{
            const parsed=new URL(raw,'https://www.google.com/')
            accept(parsed.pathname==='/url'?parsed.searchParams.get('q')||parsed.toString():parsed.toString())
          }catch{continue}
        }
      }catch{/* try Bing below */}
    }
    if(urls.size<4){
      try{
        const result=await request(`https://www.bing.com/search?q=${encodeURIComponent(query)}&count=10`,1,10_000,browserAgent)
        for(const raw of [...result.text.matchAll(/href=["'](https?:\/\/[^"']+)/gi)].map(match=>decode(match[1]))){
          try{accept(raw)}catch{continue}
        }
      }catch{/* sitemap remains the final discovery path */}
    }
    if(preciseQuery||urls.size<4){
      try{
        const result=await request(`https://search.yahoo.com/search?p=${encodeURIComponent(query)}`,1,12_000,browserAgent)
        for(const raw of [...result.text.matchAll(/https:\/\/r\.search\.yahoo\.com\/[^"'<> ]+/g)].map(match=>decode(match[0]))){
          const target=raw.match(/\/RU=([^/]+)\/RK=/)?.[1]
          if(target) try{accept(decodeURIComponent(target))}catch{continue}
        }
      }catch{/* sitemap remains the final discovery path */}
    }
  }
  return [...urls]
}
const discoverIndexLinks=async(homepage:string,seeds:string[])=>{
  const urls=new Set<string>()
  const queue=[...new Set(seeds)]
  const visited=new Set<string>()
  while(queue.length&&visited.size<16&&urls.size<500){
    const url=queue.shift()!
    if(visited.has(url)) continue
    visited.add(url)
    try{
      let page=await request(url,1)
      if(/just a moment|performing security verification|enable javascript and cookies to continue/i.test(page.text.slice(0,4000))) page=await request(`https://r.jina.ai/${url}`,1,20_000)
      let links=extractLinks(page.text,url)
      if(links.filter(link=>isOfficialForSchool(link,homepage,seeds)&&isLikelyProgramUrl(link)).length<3){
        try{const rendered=await request(`https://r.jina.ai/${url}`,1,20_000);links=[...links,...extractLinks(rendered.text,url)]}catch{/* use direct page links */}
      }
      for(const link of links){
        if(!isOfficialForSchool(link,homepage,seeds)||!isLikelyProgramUrl(link)) continue
        urls.add(link)
        if(queue.length<40&&/(find-a-course|course-finder|undergraduate|program(?:me)?s?|degrees?)(?:\/)?$/i.test(new URL(link).pathname)) queue.push(link)
      }
    }catch{continue}
  }
  return [...urls]
}
const verifyProgramPage=async(schoolId:string,url:string,homepage:string,checkedAt:string,officialSeeds:string[]=[]):Promise<UndergraduateProgramIdentity|null>=>{
  if(!isOfficialForSchool(url,homepage,officialSeeds)) return null
  try{
    let page:Awaited<ReturnType<typeof request>>
    try{page=await request(url,2)}catch{page=await request(`https://r.jina.ai/${url}`,1,20_000)}
    let pageText=page.text
    if(/just a moment|performing security verification|enable javascript and cookies to continue/i.test(pageText.slice(0,4000))) pageText=(await request(`https://r.jina.ai/${url}`,1,20_000)).text
    const name=degreeName(pageText,url)
    const body=stripHtml(pageText).slice(0,60_000)
    const ukCourseEvidence=/\bentry qualifications?\b/i.test(body)&&/\bcourse duration\b/i.test(body)&&/\bUCAS code\b/i.test(body)
    if(!name||(!hasCredentialEvidence(body)&&!ukCourseEvidence)||!hasStudyEvidence(body)||/404\s+(?:page )?not found|the page you (?:requested|were looking for) (?:could not|can.?t) be found/i.test(body.slice(0,2500))) return null
    if(/(?:\/)(?:courses?|program(?:me)?s?|degrees?|majors?|academics)\/?$/i.test(new URL(url).pathname)) return null
    if(/\bmaster(?:'s)?\b|\bpostgraduate\b|\bdoctoral\b/i.test(name)) return null
    return {id:`program-${schoolId}-${slug(name)}-${slug(url).slice(-24)}`,schoolId,officialName:name,degreeType:degreeType(name),subjectAreas:subjectAreas(name),programUrl:url,sourceUrl:url,sourceName:'Official university program page',checkedAt,status:'verified-identity',discoveryMethod:'official-course-page',confidence:.9,note:'Exact program identity and official URL verified. If the official site blocked automated reading, a read-only text rendering of that same official URL was used. Fees, requirements, deadlines and outcomes require separate field-level verification.'}
  }catch{return null}
}

const main=async()=>{
  const checkedAt=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Hong_Kong',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())
  const previous=await readFile(outputPath,'utf8').then(value=>JSON.parse(value) as Snapshot).catch(()=>null)
  const refresh=process.argv.includes('--refresh')
  const only=process.argv.find(argument=>argument.startsWith('--school='))?.slice('--school='.length)
  const country=process.argv.find(argument=>argument.startsWith('--country='))?.slice('--country='.length)
  const onlyMissing=process.argv.includes('--only-missing')
  const minimumCoverage=process.argv.includes('--minimum-coverage')
  const schoolNamesById=new Map(allSchools.map(school=>[school.id,normalize(school.name)]))
  const catalogs=previous?.catalogs||[]
  let records:UndergraduateProgramIdentity[]=(previous?.records||[]).filter(record=>normalize(record.officialName)!==schoolNamesById.get(record.schoolId)&&!/(student guide|undergraduate academics|school of economics|where do i start|get(?:ting)? started|how to apply|404|page not found|certificates?|centers?(?: and| &) institutes?|course catalog|course catalogue|course search|degree finder|undergraduate courses|undergraduate programs|program(?:me)?s?|governor general|online events?)$/i.test(record.officialName)&&!/(?:^|\/)graduate(?:\/|$)|year-abroad|study-abroad|exchange|centers?-and-institutes|certificates?(?:\/|$)|campus-tour|meet-us|online-events?|recommendations?-admission|curriculum(?:\/|$)/i.test(record.programUrl))
  if(minimumCoverage) records=[...new Map(records.map(record=>[record.schoolId,record])).values()]
  let unresolved:Snapshot['unresolved']=previous?.unresolved||[]
  const coveredSchoolIds=new Set([...records.map(record=>record.schoolId),...reviewedPrograms.map(program=>program.schoolId)])
  const targets=allSchools.filter(school=>(!only||school.id===only||normalize(school.name)===normalize(only)||school.aliases.some(alias=>normalize(alias)===normalize(only)))&&(!country||school.country===country)&&(!onlyMissing||!coveredSchoolIds.has(school.id))&&school.source.url)
  let completed=0
  let schoolCursor=0
  let saveChain=Promise.resolve()
  let lastCheckpointAt=Date.now()
  let lastCheckpointCompleted=0
  const checkpointInterval=Math.max(1,Number(process.argv.find(argument=>argument.startsWith('--checkpoint-every='))?.slice('--checkpoint-every='.length)||10))
  const checkpointAfterMs=30_000
  const queueCheckpoint=(snapshot:Snapshot,force=false)=>{
    if(!force&&completed-lastCheckpointCompleted<checkpointInterval&&Date.now()-lastCheckpointAt<checkpointAfterMs)return saveChain
    lastCheckpointCompleted=completed
    lastCheckpointAt=Date.now()
    saveChain=saveChain.then(async()=>{await mkdir(dirname(outputPath),{recursive:true});await writeFile(outputPath,`${JSON.stringify(snapshot,null,2)}\n`,'utf8')})
    return saveChain
  }
  const processSchool=async(schoolIndex:number)=>{
    const school=targets[schoolIndex]
    const cached=previous?.records.filter(record=>record.schoolId===school.id)||[]
    if(cached.length&&!refresh) return
    const homepage=school.institutionIdentity?.officialHomepage||school.source.url
    const catalogSeeds=officialCatalogSeeds.get(school.id)||[]
    const found:UndergraduateProgramIdentity[]=[]
    const verifyCandidates=async(candidates:string[])=>{
      const scoreUrl=(value:string)=>Number(/bachelor|undergraduate/i.test(value))*2+Number(/(?:-bsc|-ba|-beng|-llb|-bba|course-listing\/[^/]+|degrees?\/[^/]+|program(?:me)?s?\/[^/]+|major[^/]*\/[^/]+)/i.test(value))*4-Number(/(?:degrees?|courses?|program(?:me)?s?|majors?)\/?$/i.test(new URL(value).pathname))*5
      const ordered=[...new Set(candidates)].sort((left,right)=>scoreUrl(right)-scoreUrl(left)).slice(0,220)
      let cursor=0
      const discoveryTarget=minimumCoverage?1:Number.POSITIVE_INFINITY
      const worker=async()=>{while(found.length<discoveryTarget){const index=cursor++;if(index>=ordered.length)return;const program=await verifyProgramPage(school.id,ordered[index],homepage,checkedAt,catalogSeeds);if(program)found.push(program)}}
      await Promise.all(Array.from({length:minimumCoverage?2:4},()=>worker()))
    }
    const urls:string[]=[]
    if(catalogSeeds.length){
      urls.push(...catalogSeeds)
      urls.push(...await discoverIndexLinks(homepage,catalogSeeds))
      await verifyCandidates(urls)
    }
    if(!found.length) await verifyCandidates(await searchOfficialProgramUrls(homepage,school.name))
    if(!minimumCoverage||!found.length){
      urls.push(...await discoverSitemapUrls(homepage))
      try {
        const landing=await request(homepage,1)
        urls.push(...extractLinks(landing.text,landing.url).filter(url=>isLikelyProgramUrl(url)))
        const origin=new URL(homepage).origin
        urls.push(...['/study/undergraduate','/study/undergraduate/programs','/courses','/courses/undergraduate','/find-a-course','/study/find-a-course','/programs'].map(path=>new URL(path,origin).toString()))
      } catch { /* sitemap failure is recorded below */ }
      const indexSeeds=[...urls.filter(url=>/(find-a-course|course-finder|undergraduate|program(?:me)?s?|degrees?)(?:\/)?$/i.test(new URL(url).pathname)).slice(0,20)]
      urls.push(...await discoverIndexLinks(homepage,indexSeeds))
      await verifyCandidates(urls)
    }
    const unique=[...new Map(found.map(record=>[`${normalize(record.officialName)}::${record.programUrl.replace(/[?#].*$/,'').replace(/\/$/,'')}`,record])).values()]
    records=records.filter(record=>record.schoolId!==school.id)
    unresolved=unresolved.filter(record=>record.schoolId!==school.id)
    records.push(...unique)
    if(!unique.length) unresolved.push({schoolId:school.id,schoolName:school.name,reason:urls.length?'Official sitemap candidates were checked, but no exact undergraduate degree page passed identity validation.':'No readable official sitemap or course URL index was found.',checkedAt})
    completed+=1
    process.stdout.write(`[${completed}/${targets.length}] ${school.name}: ${unique.length} program identities\n`)
    const checkpoint:Snapshot={generatedAt:new Date().toISOString(),checkedAt,methodology:'Exact undergraduate identities discovered from official domains and verified against each program page. This generic pass has no per-institution record cap, but remains discovery-only; institution-wide completeness requires a dedicated official catalog adapter and full discovered/verified/excluded reconciliation.',records,catalogs,unresolved}
    await queueCheckpoint(checkpoint)
  }
  const schoolWorker=async()=>{while(true){const index=schoolCursor++;if(index>=targets.length)return;await processSchool(index)}}
  await Promise.all(Array.from({length:minimumCoverage?5:1},()=>schoolWorker()))
  records=[...new Map(records.map(record=>[`${record.schoolId}::${normalize(record.officialName)}`,record])).values()]
  const snapshot:Snapshot={generatedAt:new Date().toISOString(),checkedAt,methodology:'Exact undergraduate identities discovered from official organizational domains and verified against each program page. Discovery uses official sitemap/robots entries, bounded official index traversal and search discovery whose results must pass an official-domain page check. There is no artificial per-institution record cap, but discovery never claims catalog completeness without a dedicated official catalog reconciliation adapter.',records:records.sort((a,b)=>a.schoolId.localeCompare(b.schoolId)||a.officialName.localeCompare(b.officialName)),catalogs,unresolved}
  const covered=new Set([...records.map(record=>record.schoolId),...reviewedPrograms.map(program=>program.schoolId)])
  await mkdir(dirname(reportPath),{recursive:true});await writeFile(outputPath,`${JSON.stringify(snapshot,null,2)}\n`,'utf8');await writeFile(reportPath,`${JSON.stringify({summary:{institutions:allSchools.length,programIdentities:records.length,coveredInstitutions:covered.size,unresolvedInstitutions:unresolved.length},...snapshot},null,2)}\n`,'utf8')
  process.stdout.write(`Verified ${records.length} undergraduate program identities; total program coverage is ${covered.size}/${allSchools.length} institutions.\n`)
}

await main()
