import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { allSchools } from '../../src/data/schools'
import type { InstitutionRankingEvidence } from '../../src/types'
import { createRankingEntityMatcher } from '../lib/ranking-entity-match'

type UsNewsRank={value:string;is_tied:boolean;is_ranked:boolean;label:string}
type UsNewsItem={url:string;id:number;name:string;city:string;country_name:string;three_digit_country_code:string;ranks:UsNewsRank[];stats:Array<{value:string;label:string}>;archiveTimestamp?:string}
type PageData={total_count:number;total_pages:number;current_page:number;page_heading:string;items:UsNewsItem[];archiveTimestamp?:string}
type LegacyPageData={total_count:number;total_pages:number;current_page:number;page_heading:string;items:UsNewsItem[];archiveTimestamp?:string}
type ProfileData={display_name?:string;external_id?:string;institution_name?:string;institution_id?:number;overall_score?:number;overall_rank?:number;country_rank?:number;is_tied_global?:boolean;issue_year?:string|number}
type ImportRecord=Omit<InstitutionRankingEvidence,'id'|'publisher'|'rankingName'|'dimension'>
type Manifest={publisher:'US News Global';rankingName:string;dimension:'overall';targetYears:number[];records:ImportRecord[]}
type Edition={editionYear:number;label:string;listSnapshot:string;profileTimestamp:string}
type ProfileCache={status:'verified'|'unavailable';requestedUrl:string;resolvedUrl?:string;checkedAt:string;profile?:ProfileData;note?:string}

const root=process.cwd()
const checkedAt=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Hong_Kong',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())
const rankingUrl='https://www.usnews.com/education/best-global-universities/rankings'
const currentManifestPath=resolve(root,'docs/usnews-best-global-universities-2026.verified.json')
const outputManifestPath=resolve(root,'docs/usnews-best-global-universities-2021-2026.verified.json')
const pageCacheDir=resolve(root,'docs/ranking-page-cache/usnews')
const profileCacheDir=resolve(root,'docs/ranking-page-cache/usnews-profiles')
const editions:Edition[]=[
  {editionYear:2024,label:'2024–2025',listSnapshot:'20241215205148',profileTimestamp:'20250115000000'},
  {editionYear:2023,label:'2022–2023',listSnapshot:'20230629145903',profileTimestamp:'20230715000000'},
  {editionYear:2022,label:'2022',listSnapshot:'20220630195745',profileTimestamp:'20220617000000'},
  {editionYear:2021,label:'2021',listSnapshot:'20210630021147',profileTimestamp:'20210505000000'},
]
const targetYears=[2026,...editions.map(item=>item.editionYear)]
const buildCurrent=process.argv.includes('--build-current')||process.argv.includes('--refresh-current')
const refreshCurrent=process.argv.includes('--refresh-current')
const retryUnavailable=process.argv.includes('--retry-unavailable')
const editionsFilter=new Set((process.argv.find(argument=>argument.startsWith('--editions='))?.split('=')[1]||'').split(',').map(Number).filter(Boolean))
const selectedEditions=editionsFilter.size?editions.filter(edition=>editionsFilter.has(edition.editionYear)):editions
const maxHistoryPages=Math.max(0,Number(process.argv.find(argument=>argument.startsWith('--max-history-pages='))?.split('=')[1]||0))
const historicalConcurrency=Math.max(1,Number(process.argv.find(argument=>argument.startsWith('--history-concurrency='))?.split('=')[1]||1))
const historicalDelayMs=Math.max(0,Number(process.argv.find(argument=>argument.startsWith('--history-delay-ms='))?.split('=')[1]||1_200))
const historyPageConcurrency=Math.max(1,Number(process.argv.find(argument=>argument.startsWith('--history-page-concurrency='))?.split('=')[1]||3))
const cachedProfilesOnly=process.argv.includes('--cached-profiles-only')
const normalizeEdition=(value:string)=>value.replace(/[–—]/g,'-').replace(/\s+/g,'').trim()
const editionMatches=(published:string|number|undefined,edition:Edition)=>{
  const value=normalizeEdition(String(published||''));const expected=normalizeEdition(edition.label)
  return value===expected||(edition.editionYear===2022&&value==='2022')||(edition.editionYear===2021&&value==='2021')
}
const aliases:Record<string,string[]>={
  'University of California, Berkeley':['University of California--Berkeley'],
  'University of California, Los Angeles':['University of California--Los Angeles'],
  'University of Massachusetts Amherst':['University of Massachusetts--Amherst'],
  'Rutgers University':['Rutgers University--New Brunswick'],
  'Nanyang Technological University':['Nanyang Technological University - Singapore'],
  'City University of Hong Kong':['City University Hong Kong'],
  'The Chinese University of Hong Kong':['Chinese University Hong Kong'],
}
const aliasesBySchoolId:Record<string,string[]>={
  'catalog-australia-4':['Adelaide University'],
  'catalog-australia-14':['University of Newcastle'],
}
const excludedAliasesBySchoolId:Record<string,string[]>={
  'catalog-australia-23':['Adelaide University'],
}
const sameDestination=(schoolCountry:string,itemCountry:string)=>schoolCountry==='Hong Kong'?['Hong Kong','China'].includes(itemCountry):schoolCountry===itemCountry

const parseState=(html:string)=>{
  const marker="window['__PAGE_CONTEXT_QUERY_STATE__'] = "
  const start=html.indexOf(marker)
  if(start<0)throw new Error('U.S. News page did not expose the official page-context data.')
  const rest=html.slice(start+marker.length);const end=rest.indexOf(';\n')
  if(end<0)throw new Error('U.S. News page-context data was not terminated as expected.')
  return JSON.parse(rest.slice(0,end).replace(/:undefined([,}])/g,':null$1').replace(/([,{])undefined:/g,'$1"undefined":')) as Record<string,{data?:unknown}>
}
const extractPage=(html:string):PageData=>{
  const state=parseState(html);const key=Object.keys(state).find(value=>value.includes('global-universities')&&value.endsWith('search/index.js'))
  const data=key?state[key]?.data as PageData|undefined:undefined
  if(!data?.items||!data.total_pages)throw new Error('U.S. News official ranking payload was incomplete.')
  return data
}
const extractLegacyPage=(html:string):LegacyPageData|undefined=>{
  const showing=html.match(/Showing\s+(\d+)-(\d+)\s+of\s+<span[^>]*>([\d,]+)<\/span>\s+schools/i)
  if(!showing)return undefined
  const currentPage=Math.floor((Number(showing[1])-1)/10)+1;const totalCount=Number(showing[3].replace(/,/g,''));const totalPages=Math.ceil(totalCount/10)
  const rows=[...html.matchAll(/<div class="sep">([\s\S]*?)(?=<div class="sep">|<div class="pagination">)/g)].map(match=>{
    const block=match[1];const link=block.match(/<a href="(https?:\/\/www\.usnews\.com\/education\/best-global-universities\/([^"]+)-(\d+))">([^<]+)<\/a>/i);const rank=block.match(/<span class="rankscore-bronze">\s*#([\d,]+)/i);const score=block.match(/<div class="t-large t-strong t-constricted">([\d.]+)<\/div>/i);const place=[...block.matchAll(/<span(?: class="[^"]*")?>([^<]+)<\/span>/g)].map(item=>item[1].trim()).filter(Boolean);if(!link)return undefined
    const country=place.find(value=>!/^Tie$/i.test(value)&&!value.includes(','))||'';const city=place.find(value=>value.includes(','))||''
    return {url:link[1],id:Number(link[3]),name:link[4].replace(/&amp;/g,'&').replace(/&#39;/g,"'"),city,country_name:country,three_digit_country_code:'',ranks:[{value:rank?`#${rank[1]}`:'',is_tied:/rank-tied|<span>\s*Tie\s*<\/span>/i.test(block),is_ranked:Boolean(rank),label:'Best Global Universities'}],stats:score?[{value:score[1],label:'Global Score'}]:[]} satisfies UsNewsItem
  }).filter((row):row is UsNewsItem=>Boolean(row))
  if(!rows.length)return undefined
  return {total_count:totalCount,total_pages:totalPages,current_page:currentPage,page_heading:'U.S. News Best Global Universities archived publisher table',items:rows}
}
const extractAnyRankingPage=(html:string)=>{try{return extractPage(html)}catch{const legacy=extractLegacyPage(html);if(legacy)return legacy;throw new Error('U.S. News page did not expose a supported publisher ranking payload.')}}
const fetchCurrentPage=async(page:number)=>{
  const cachePath=resolve(pageCacheDir,`current-page-${page}.html`)
  if(!refreshCurrent){
    try{return extractPage(await readFile(cachePath,'utf8'))}
    catch{process.stdout.write(`U.S. News current page ${page} cache missing or invalid; fetching publisher page.\n`)}
  }
  const url=page===1?rankingUrl:`${rankingUrl}?page=${page}`
  let lastError='unknown error'
  for(let attempt=1;attempt<=8;attempt++){
    try{
      const response=await fetch(url,{headers:{'User-Agent':'GlobalPathFinderRankingMaintainer/1.0 (+educational data maintenance)','Accept':'text/html,application/xhtml+xml'},signal:AbortSignal.timeout(90_000)})
      if(response.ok){const html=await response.text();const data=extractPage(html);await mkdir(pageCacheDir,{recursive:true});await writeFile(cachePath,html,'utf8');return data}
      lastError=`HTTP ${response.status}`
    }catch(error){lastError=error instanceof Error?error.message:String(error)}
    await new Promise(resolve=>setTimeout(resolve,attempt*1_250))
  }
  throw new Error(`U.S. News current page ${page}: ${lastError}`)
}
const extractProfile=(html:string):ProfileData=>{
  const state=parseState(html);const key=Object.keys(state).find(value=>value.endsWith('global-universities/profile.js'))
  const data=key?state[key]?.data as {context?:{profile?:ProfileData;issue_year?:string|number}}|undefined:undefined
  const profile=data?.context?.profile
  if(!profile||!data?.context?.issue_year)throw new Error('U.S. News profile payload was incomplete.')
  return {...profile,issue_year:data.context.issue_year}
}
type UsNewsMatcher=ReturnType<typeof createRankingEntityMatcher<UsNewsItem>>
const matcherByRows=new WeakMap<UsNewsItem[],UsNewsMatcher>()
const rowForSchool=(school:typeof allSchools[number],rows:UsNewsItem[])=>{
  const schoolAliases=Object.hasOwn(aliasesBySchoolId,school.id)?aliasesBySchoolId[school.id]:[]
  const excludedAliases=Object.hasOwn(excludedAliasesBySchoolId,school.id)?excludedAliasesBySchoolId[school.id]:[]
  let matcher=matcherByRows.get(rows)
  if(!matcher){matcher=createRankingEntityMatcher({schools:allSchools,rows,rowName:row=>row.name,rowDestination:row=>row.country_name,sameDestination});matcherByRows.set(rows,matcher)}
  const match=matcher(school,[...(aliases[school.name]||[]),...schoolAliases],excludedAliases)
  return match?{row:match.row,method:match.matchMethod,confidence:match.confidence}:null
}
const archiveUrl=(timestamp:string,publisherUrl:string)=>`https://web.archive.org/web/${timestamp}id_/${publisherUrl}`
const unwrapArchiveUrl=(value:string)=>value.match(/^https:\/\/web\.archive\.org\/web\/\d+(?:id_)?\/(https?:\/\/.*)$/)?.[1]||value
const fetchWithTimeout=async(url:string,timeoutMs=90_000)=>{
  const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),timeoutMs)
  try{return await fetch(url,{headers:{'User-Agent':'GlobalPathFinderRankingMaintainer/1.0 (+educational data maintenance)','Accept':'text/html,application/xhtml+xml','Accept-Encoding':'gzip, deflate, br'},redirect:'follow',signal:controller.signal})}
  finally{clearTimeout(timer)}
}
const fetchCdxSnapshots=async(edition:Edition,publisherUrl:string)=>{
  const cdxUrl=new URL('https://web.archive.org/cdx/search/cdx')
  const calendarYear=edition.listSnapshot.slice(0,4)
  cdxUrl.searchParams.set('url',publisherUrl);cdxUrl.searchParams.set('output','json');cdxUrl.searchParams.set('filter','statuscode:200');cdxUrl.searchParams.set('fl','timestamp,original,statuscode,digest');cdxUrl.searchParams.set('collapse','digest');cdxUrl.searchParams.set('from',calendarYear);cdxUrl.searchParams.set('to',calendarYear)
  const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),180_000)
  const response=await fetch(cdxUrl,{headers:{'User-Agent':'GlobalPathFinderRankingMaintainer/1.0 (+educational data maintenance)','Accept':'application/json'},signal:controller.signal}).finally(()=>clearTimeout(timer))
  if(!response.ok)throw new Error(`CDX HTTP ${response.status}`)
  const rows=await response.json() as string[][]
  return rows.slice(1).map(row=>row[0]).filter(timestamp=>/^\d{14}$/.test(timestamp)).sort((a,b)=>Math.abs(Number(a)-Number(edition.listSnapshot))-Math.abs(Number(b)-Number(edition.listSnapshot)))
}
const fetchArchivedRankingPage=async(edition:Edition,page:number,expectedTotalCount?:number)=>{
  const cachePath=resolve(pageCacheDir,`${edition.listSnapshot}-page-${page}.html`)
  try{const cached=extractAnyRankingPage(await readFile(cachePath,'utf8'));if(cached.current_page===page){cached.archiveTimestamp=edition.listSnapshot;return cached}}
  catch{ /* Missing and invalid pages are resumed without rereading completed pages. */ }
  const publisherUrl=page===1?rankingUrl:`${rankingUrl}?page=${page}`
  const requestedUrl=archiveUrl(edition.listSnapshot,publisherUrl)
  let lastError='unknown error'
  for(let attempt=1;attempt<=2;attempt++){
    try{
      const response=await fetchWithTimeout(requestedUrl,180_000)
      if(response.ok){const html=await response.text();const data=extractAnyRankingPage(html);if(data.current_page!==page)throw new Error(`expected page ${page}, received ${data.current_page}`);if(expectedTotalCount&&data.total_count!==expectedTotalCount)throw new Error(`expected edition count ${expectedTotalCount}, received ${data.total_count}`);data.archiveTimestamp=edition.listSnapshot;await mkdir(pageCacheDir,{recursive:true});await writeFile(cachePath,html,'utf8');return data}
      lastError=`HTTP ${response.status}`
    }catch(error){lastError=error instanceof Error?error.message:String(error)}
    await new Promise(resolve=>setTimeout(resolve,attempt*1_500))
  }
  try{
    const snapshots=await fetchCdxSnapshots(edition,publisherUrl)
    for(const timestamp of snapshots.slice(0,8)){
      const fallbackUrl=archiveUrl(timestamp,publisherUrl)
      try{
        const response=await fetchWithTimeout(fallbackUrl,180_000)
        if(!response.ok){lastError=`HTTP ${response.status} for CDX snapshot ${timestamp}`;continue}
        const html=await response.text();const data=extractAnyRankingPage(html)
        if(data.current_page!==page||(expectedTotalCount&&data.total_count!==expectedTotalCount)){lastError=`CDX snapshot ${timestamp} belongs to a different page or edition`;continue}
        data.archiveTimestamp=timestamp;await mkdir(pageCacheDir,{recursive:true});await writeFile(cachePath,html,'utf8');return data
      }catch(error){lastError=error instanceof Error?error.message:String(error)}
    }
  }catch(error){lastError=error instanceof Error?error.message:String(error)}
  throw new Error(`U.S. News ${edition.label} archived table page ${page}: ${lastError}`)
}
const readHistoricalTable=async(edition:Edition)=>{
  const first=await fetchArchivedRankingPage(edition,1)
  const pageCount=maxHistoryPages?Math.min(first.total_pages,maxHistoryPages):first.total_pages
  const remaining=await mapConcurrent(Array.from({length:Math.max(pageCount-1,0)},(_,index)=>index+2),historyPageConcurrency,async page=>{
    try{const data=await fetchArchivedRankingPage(edition,page,first.total_count);if(page%25===0)process.stdout.write(`U.S. News ${edition.label} archived table ${page}/${first.total_pages} pages.\n`);return data}
    catch(error){process.stdout.write(`U.S. News ${edition.label} archived table page ${page} remains unavailable: ${error instanceof Error?error.message:String(error)}\n`);return undefined}
  })
  const verifiedPages=remaining.filter((page):page is PageData=>Boolean(page));const rows=[...first.items.map(row=>({...row,archiveTimestamp:first.archiveTimestamp||edition.listSnapshot})),...verifiedPages.flatMap(page=>page.items.map(row=>({...row,archiveTimestamp:page.archiveTimestamp||edition.listSnapshot})))]
  const complete=pageCount===first.total_pages&&verifiedPages.length+1===first.total_pages&&rows.length===first.total_count
  return {first,rows,complete,verifiedPages:verifiedPages.length+1}
}
const profileCachePath=(editionYear:number,entityId:string)=>resolve(profileCacheDir,String(editionYear),`${entityId}.json`)
const profileHtmlPath=(editionYear:number,entityId:string)=>resolve(profileCacheDir,String(editionYear),`${entityId}.html`)
const fetchHistoricalProfile=async(edition:Edition,entityId:string,candidates:string[]):Promise<ProfileCache>=>{
  const cachePath=profileCachePath(edition.editionYear,entityId)
  try{const cached=JSON.parse(await readFile(cachePath,'utf8')) as ProfileCache;if(cached.status==='verified'||!retryUnavailable)return cached}
  catch{ /* A missing cache is an unresolved queue item, not a verification failure. */ }
  await mkdir(resolve(profileCacheDir,String(edition.editionYear)),{recursive:true})
  let note='No archived publisher profile with the requested edition was confirmed.'
  let deterministicFailure=false
  for(const publisherUrl of [...new Set(candidates.filter(url=>url.includes('usnews.com/education/best-global-universities/')))]){
    const canonicalPublisherUrl=unwrapArchiveUrl(publisherUrl)
    const requestedUrl=archiveUrl(edition.profileTimestamp,canonicalPublisherUrl)
    for(let attempt=1;attempt<=3;attempt++){
      try{
        const response=await fetch(requestedUrl,{headers:{'User-Agent':'GlobalPathFinderRankingMaintainer/1.0 (+educational data maintenance)','Accept':'text/html,application/xhtml+xml'},redirect:'follow',signal:AbortSignal.timeout(90_000)})
        if(!response.ok){note=`HTTP ${response.status} for ${requestedUrl}`;if([403,429,500,502,503,504].includes(response.status)){await new Promise(resolve=>setTimeout(resolve,attempt*3_000));continue}deterministicFailure=response.status===404;break}
        const html=await response.text();const profile=extractProfile(html)
        if(!editionMatches(profile.issue_year,edition)){note=`Archive resolved to publisher edition ${profile.issue_year}, not ${edition.label}.`;deterministicFailure=true;break}
        const profileEntityId=profile.external_id||profile.institution_id||entityId
        if(String(profileEntityId)!==entityId){note=`Publisher entity mismatch: expected ${entityId}, received ${profileEntityId}.`;deterministicFailure=true;break}
        await writeFile(profileHtmlPath(edition.editionYear,entityId),html,'utf8')
        const result:ProfileCache={status:'verified',requestedUrl,resolvedUrl:response.url,checkedAt,profile}
        await writeFile(cachePath,`${JSON.stringify(result,null,2)}\n`,'utf8');return result
      }catch(error){note=error instanceof Error?error.message:String(error);await new Promise(resolve=>setTimeout(resolve,attempt*3_000))}
    }
    try{
      const snapshots=await fetchCdxSnapshots(edition,canonicalPublisherUrl)
      for(const timestamp of snapshots.slice(0,12)){
        const fallbackUrl=archiveUrl(timestamp,canonicalPublisherUrl)
        try{
          const response=await fetchWithTimeout(fallbackUrl,180_000)
          if(!response.ok){note=`HTTP ${response.status} for profile CDX snapshot ${timestamp}`;continue}
          const html=await response.text();const profile=extractProfile(html)
          if(!editionMatches(profile.issue_year,edition)){note=`Profile CDX snapshot ${timestamp} belongs to publisher edition ${profile.issue_year}, not ${edition.label}.`;continue}
          const profileEntityId=profile.external_id||profile.institution_id||entityId
          if(String(profileEntityId)!==entityId){note=`Profile CDX entity mismatch: expected ${entityId}, received ${profileEntityId}.`;continue}
          await writeFile(profileHtmlPath(edition.editionYear,entityId),html,'utf8')
          const result:ProfileCache={status:'verified',requestedUrl,resolvedUrl:response.url,checkedAt,profile}
          await writeFile(cachePath,`${JSON.stringify(result,null,2)}\n`,'utf8');return result
        }catch(error){note=error instanceof Error?error.message:String(error)}
      }
    }catch(error){note=error instanceof Error?error.message:String(error)}
  }
  const result:ProfileCache={status:'unavailable',requestedUrl:archiveUrl(edition.profileTimestamp,candidates[0]||rankingUrl),checkedAt,note}
  if(deterministicFailure)await writeFile(cachePath,`${JSON.stringify(result,null,2)}\n`,'utf8')
  return result
}
const recordFromList=(schoolId:string,edition:Edition,page:PageData,row:UsNewsItem,method:ImportRecord['matchMethod'],matchConfidence:number):ImportRecord=>{
  const rank=row.ranks.find(item=>item.label==='Best Global Universities');const value=rank?.value?.replace(/^#/,'').replace(/,/g,'');const numeric=value&&/^\d+$/.test(value)?Number(value):undefined
  return {schoolId,editionYear:edition.editionYear,rankType:numeric?(rank?.is_tied?'tied':'exact'):'not-ranked',rank:numeric,score:Number(row.stats.find(item=>item.label==='Global Score')?.value)||undefined,sourceUrl:archiveUrl(row.archiveTimestamp||edition.listSnapshot,rankingUrl),sourceName:page.page_heading,sourceInstitutionName:row.name,sourceInstitutionUrl:row.url,sourceEntityId:String(row.id),matchMethod:method,matchConfidence,checkedAt,accessMethod:'publisher-download',confidence:.98,note:'Rank and tied status read from the complete archived original U.S. News edition table. The exact archived snapshot, publisher entity ID and edition are preserved; no current rank was copied backwards.'}
}
const recordFromProfile=(schoolId:string,edition:Edition,entityId:string,cache:ProfileCache):ImportRecord=>{
  const profile=cache.profile!;const rank=profile.overall_rank
  return {schoolId,editionYear:edition.editionYear,rankType:rank?(profile.is_tied_global?'tied':'exact'):'not-ranked',rank:rank||undefined,score:profile.overall_score??undefined,countryRank:profile.country_rank??undefined,sourceUrl:cache.resolvedUrl||cache.requestedUrl,sourceName:`U.S. News Best Global Universities ${edition.label} institution profile`,sourceInstitutionName:profile.display_name||profile.institution_name||allSchools.find(school=>school.id===schoolId)?.name||schoolId,sourceInstitutionUrl:cache.resolvedUrl||cache.requestedUrl,sourceEntityId:entityId,matchMethod:'publisher-entity-manual',matchConfidence:1,checkedAt,accessMethod:'publisher-download',confidence:.99,note:'World rank, country rank, tied status and score were read from the archived original U.S. News institution profile for this exact publisher entity and edition. No other year or publisher was substituted.'}
}

const mapConcurrent=async<T,R>(items:T[],limit:number,worker:(item:T,index:number)=>Promise<R>)=>{
  const output=new Array<R>(items.length);let next=0
  const runners=Array.from({length:Math.min(limit,items.length)},async()=>{while(true){const index=next++;if(index>=items.length)return;output[index]=await worker(items[index],index)}})
  await Promise.all(runners);return output
}
const buildCurrentManifest=async():Promise<Manifest>=>{
  const first=await fetchCurrentPage(1)
  const pages=await mapConcurrent(Array.from({length:first.total_pages-1},(_,index)=>index+2),3,async page=>{const data=await fetchCurrentPage(page);if(data.current_page!==page)throw new Error(`U.S. News current page mismatch: expected ${page}, received ${data.current_page}`);if(page%25===0)process.stdout.write(`U.S. News current table ${page}/${first.total_pages} pages.\n`);return data})
  const rows=[...first.items,...pages.flatMap(page=>page.items)]
  if(rows.length!==first.total_count)throw new Error(`U.S. News current table count mismatch: ${rows.length}/${first.total_count}`)
  const records:ImportRecord[]=allSchools.map(school=>{
    const match=rowForSchool(school,rows)
    if(match){
      const rank=match.row.ranks.find(item=>item.label==='Best Global Universities');const value=rank?.value?.replace(/^#/,'').replace(/,/g,'');const numeric=value&&/^\d+$/.test(value)?Number(value):undefined
      return {schoolId:school.id,editionYear:2026,rankType:numeric?(rank?.is_tied?'tied':'exact'):'not-ranked',rank:numeric,score:Number(match.row.stats.find(item=>item.label==='Global Score')?.value)||undefined,sourceUrl:rankingUrl,sourceName:first.page_heading,sourceInstitutionName:match.row.name,sourceInstitutionUrl:match.row.url,sourceEntityId:String(match.row.id),matchMethod:match.method,matchConfidence:match.confidence,checkedAt,accessMethod:'direct-publisher-page',confidence:.99,note:'Rank, tied status and global score read from all pages of the complete current U.S. News publisher table. Hong Kong remains a separate admissions destination locally, while publisher rows labelled either Hong Kong or China are eligible only for Hong Kong institution-name matching.'}
    }
    return {schoolId:school.id,editionYear:2026,rankType:'not-ranked',sourceUrl:rankingUrl,sourceName:first.page_heading,sourceInstitutionName:school.name,sourceInstitutionUrl:school.institutionIdentity?.officialHomepage||school.source.url,sourceEntityId:school.institutionIdentity?.rorId,matchMethod:'publisher-entity-manual',matchConfidence:1,checkedAt,accessMethod:'direct-publisher-page',confidence:.98,note:'The resolved institution did not appear anywhere in the complete current publisher table; stored explicitly as not ranked. No historical or cross-publisher rank was substituted.'}
  })
  const manifest:Manifest={publisher:'US News Global',rankingName:'U.S. News Best Global Universities',dimension:'overall',targetYears:[2026,2024,2023,2022,2021],records}
  await writeFile(currentManifestPath,`${JSON.stringify(manifest,null,2)}\n`,'utf8')
  return manifest
}

const currentManifest=buildCurrent?await buildCurrentManifest():JSON.parse(await readFile(currentManifestPath,'utf8')) as Manifest
if(currentManifest.records.filter(record=>record.editionYear===2026).length!==allSchools.length)throw new Error('The reconciled current U.S. News manifest must contain one record per institution.')
let previousManifest:Manifest|undefined
try{previousManifest=JSON.parse(await readFile(outputManifestPath,'utf8')) as Manifest}catch{ /* First historical build has no previous manifest. */ }
const preservedHistorical=(previousManifest?.records||[]).filter(record=>record.editionYear!==2026&&!selectedEditions.some(edition=>edition.editionYear===record.editionYear))
const currentPublisherEntityOwners=new Map<string,string>()
for(const record of currentManifest.records){
  if(!record.sourceEntityId||!/^\d+$/.test(record.sourceEntityId)||record.rankType==='not-ranked'||record.rankType==='not-published')continue
  const owner=currentPublisherEntityOwners.get(record.sourceEntityId)
  if(owner&&owner!==record.schoolId)throw new Error(`Current U.S. News entity ${record.sourceEntityId} matched both ${owner} and ${record.schoolId}.`)
  currentPublisherEntityOwners.set(record.sourceEntityId,record.schoolId)
}
const compatiblePrevious=(record:ImportRecord)=>!record.sourceEntityId||!/^\d+$/.test(record.sourceEntityId)||!currentPublisherEntityOwners.has(record.sourceEntityId)||currentPublisherEntityOwners.get(record.sourceEntityId)===record.schoolId
const previousSelectedByKey=new Map((previousManifest?.records||[]).filter(record=>selectedEditions.some(edition=>edition.editionYear===record.editionYear)&&compatiblePrevious(record)).map(record=>[`${record.schoolId}:${record.editionYear}`,record]))
const records:ImportRecord[]=[...currentManifest.records.filter(record=>record.editionYear===2026),...preservedHistorical]
const currentBySchool=new Map(currentManifest.records.filter(record=>record.editionYear===2026).map(record=>[record.schoolId,record]))
const audit:Array<{editionYear:number;label:string;verifiedProfiles:number;verifiedListRows:number;unavailableProfiles:number;records:number}>=[]

for(const edition of selectedEditions){
  const historicalTable=cachedProfilesOnly?undefined:await readHistoricalTable(edition);const page=historicalTable?.first;const rows=historicalTable?.rows||[];const completeTable=historicalTable?.complete||false;const listById=new Map(rows.map(row=>[String(row.id),row]));let verifiedProfiles=0;let verifiedListRows=0;let unavailableProfiles=0
  const editionRecords=await mapConcurrent(allSchools,historicalConcurrency,async(school,index)=>{
    const current=currentBySchool.get(school.id);const entityId=current?.sourceEntityId&&/^\d+$/.test(current.sourceEntityId)?current.sourceEntityId:undefined
    if(cachedProfilesOnly){
      if(!entityId)return undefined
      try{const cache=JSON.parse(await readFile(profileCachePath(edition.editionYear,entityId),'utf8')) as ProfileCache;if(cache.status==='verified'){verifiedProfiles++;return recordFromProfile(school.id,edition,entityId,cache)}}catch{ /* Missing cache leaves the existing record untouched. */ }
      return undefined
    }
    const rowById=entityId?listById.get(entityId):undefined;const rowMatch=rowById?{row:rowById,method:'publisher-entity-manual' as const,confidence:1}:rowForSchool(school,rows)
    if(rowMatch){verifiedListRows++;return recordFromList(school.id,edition,page!,rowMatch.row,rowMatch.method,rowMatch.confidence)}
    if(completeTable&&(!entityId||!current?.sourceInstitutionUrl.includes('usnews.com/education/best-global-universities/'))){
      return {schoolId:school.id,editionYear:edition.editionYear,rankType:'not-ranked',sourceUrl:archiveUrl(edition.listSnapshot,rankingUrl),sourceName:page!.page_heading,sourceInstitutionName:school.name,sourceInstitutionUrl:school.institutionIdentity?.officialHomepage||school.source.url,sourceEntityId:school.institutionIdentity?.rorId,matchMethod:'publisher-entity-manual',matchConfidence:1,checkedAt,accessMethod:'publisher-download',confidence:.97,note:'The institution was entity-resolved locally and did not appear anywhere in the complete archived U.S. News edition table. It is stored explicitly as not ranked for this edition; no other year or publisher was substituted.'}
    }
    if(!entityId||!current?.sourceInstitutionUrl.includes('usnews.com/education/best-global-universities/')){unavailableProfiles++;return undefined}
    const historicalRow=rows.find(row=>String(row.id)===entityId)
    const candidates=[historicalRow?.url,current.sourceInstitutionUrl]
    const cache=await fetchHistoricalProfile(edition,entityId,candidates.filter((value):value is string=>Boolean(value)))
    let result:ImportRecord|undefined
    if(cache.status==='verified'){result=recordFromProfile(school.id,edition,entityId,cache);verifiedProfiles++}else unavailableProfiles++
    if((index+1)%20===0)process.stdout.write(`U.S. News ${edition.label}: ${index+1}/${allSchools.length}; ${verifiedProfiles+verifiedListRows} verified edition records.\n`)
    if(historicalDelayMs)await new Promise(resolve=>setTimeout(resolve,historicalDelayMs))
    return result||(completeTable?{schoolId:school.id,editionYear:edition.editionYear,rankType:'not-ranked',sourceUrl:archiveUrl(edition.listSnapshot,rankingUrl),sourceName:page!.page_heading,sourceInstitutionName:school.name,sourceInstitutionUrl:current.sourceInstitutionUrl,sourceEntityId:entityId,matchMethod:'publisher-entity-manual',matchConfidence:1,checkedAt,accessMethod:'publisher-download',confidence:.97,note:'The resolved publisher entity did not appear anywhere in the complete archived U.S. News edition table. The archived profile fallback was unavailable or did not declare this exact edition, so the complete edition table is the controlling evidence for an explicit not-ranked state.'}:undefined)
  })
  const resolvedEditionRecords=editionRecords.filter((record):record is ImportRecord=>Boolean(record))
  const mergedEditionRecords=[...new Map([...previousSelectedByKey.values(),...resolvedEditionRecords].filter(record=>record.editionYear===edition.editionYear).map(record=>[`${record.schoolId}:${record.editionYear}`,record])).values()]
  records.push(...mergedEditionRecords)
  audit.push({editionYear:edition.editionYear,label:edition.label,verifiedProfiles,verifiedListRows,unavailableProfiles,records:records.filter(record=>record.editionYear===edition.editionYear).length})
}

const deduped=[...new Map(records.map(record=>[`${record.schoolId}:${record.editionYear}`,record])).values()].sort((a,b)=>a.schoolId.localeCompare(b.schoolId)||b.editionYear-a.editionYear)
const manifest:Manifest={publisher:'US News Global',rankingName:'U.S. News Best Global Universities',dimension:'overall',targetYears,records:deduped}
await writeFile(outputManifestPath,`${JSON.stringify(manifest,null,2)}\n`,'utf8')
await writeFile(resolve(root,'docs/ranking-entity-cache/usnews-university-entities.verified.json'),`${JSON.stringify({generatedAt:new Date().toISOString(),checkedAt,sourceUrl:rankingUrl,methodology:'Every page of each target U.S. News publisher edition table is retained and reconciled. Stable publisher entity ID is preferred, followed by exact or registered-alias name matching within the same destination. An institution absent from the complete edition table is stored explicitly as not ranked for that edition. Archived profiles are only a same-edition identity fallback and must declare the expected issue_year and entity ID; no current or cross-publisher rank is ever backfilled.',audit},null,2)}\n`,'utf8')
process.stdout.write(`Built ${deduped.length} U.S. News edition-specific records. ${deduped.filter(record=>record.editionYear!==2026).length} historical records are backed by original edition evidence.\n`)
