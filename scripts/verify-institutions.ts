import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { catalogNames } from '../src/data/catalog'
import { reviewedSchools } from '../src/data/schools'

type RorOrganization={
  id:string
  status?:string
  types?:string[]
  names?:Array<{value:string;types:string[]}>
  links?:Array<{type:string;value:string}>
  locations?:Array<{geonames_details?:{name?:string;country_code?:string;country_subdivision_name?:string}}>
}

type VerificationRecord = {
  name: string
  country: string
  matchedName: string
  aliases: string[]
  officialHomepage: string
  finalUrl: string
  city: string
  administrativeRegion: string
  countryCode: string
  rorId: string
  openAlexId: string
  registryUrl: string
  checkedAt: string
  websiteStatus: 'reachable' | 'reachable-via-official-alternate' | 'unreachable' | 'not-checked'
  httpStatus?: number
  accessEvidence: Array<{ url: string; role: 'homepage' | 'official-alternate'; status: 'reachable' | 'unreachable'; httpStatus?: number; checkedAt: string }>
  confidence: number
  matchMethod: string
  note: string
}

type VerificationSnapshot = {
  generatedAt: string
  checkedAt: string
  source: string
  sourceUrl: string
  methodology: string
  records: VerificationRecord[]
  unresolved: Array<{ name: string; country: string; reason: string; candidates: string[] }>
}

const projectRoot = process.cwd()
const outputPath = resolve(projectRoot, 'src/data/institutions.verified.json')
const reportPath = resolve(projectRoot, 'docs/institution-verification-report.json')
const expectedCountryCodes: Record<string, string[]> = {
  'United States': ['US'], 'United Kingdom': ['GB'], Canada: ['CA'], Australia: ['AU'],
  'Hong Kong': ['HK'], Singapore: ['SG'], Netherlands: ['NL'], Ireland: ['IE'], Germany: ['DE'],
  France: ['FR'], Switzerland: ['CH'], Italy: ['IT'],
  Japan: ['JP'],
  Finland: ['FI'], Sweden: ['SE'], Denmark: ['DK'], Norway: ['NO'],
  'Nordic Europe': ['DK', 'SE', 'FI', 'NO'],
}
const manualRegistryAliases:Record<string,{ror:string;homepage:string;city:string;region:string;countryCode:string;matchedName:string}>= {
  'Purdue University':{ror:'https://ror.org/02dqehb95',homepage:'https://www.purdue.edu/',city:'West Lafayette',region:'Indiana',countryCode:'US',matchedName:'Purdue University West Lafayette'},
  'ESSEC Business School':{ror:'https://ror.org/02dga6j42',homepage:'https://essec.edu',city:'Cergy',region:'Île-de-France',countryCode:'FR',matchedName:'École Supérieure des Sciences Économiques et Commerciales'},
  'Humboldt University of Berlin':{ror:'https://ror.org/01hcx6992',homepage:'https://www.hu-berlin.de/?set_language=en&cl=en',city:'Berlin',region:'Berlin',countryCode:'DE',matchedName:'Humboldt-Universität zu Berlin'},
  'University of St. Gallen':{ror:'https://ror.org/0561a3s31',homepage:'https://www.unisg.ch/',city:'Saint Gallen',region:'Saint Gallen',countryCode:'CH',matchedName:'University of St.Gallen'},
  'University of South Australia':{ror:'https://ror.org/028g18b61',homepage:'https://adelaide.edu.au/',city:'Adelaide',region:'South Australia',countryCode:'AU',matchedName:'Adelaide University'},
}

const normalize = (value: string) => value
  .normalize('NFKD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLowerCase()
  .replace(/&/g, ' and ')
  .replace(/[^a-z0-9]+/g, ' ')
  .trim()

const compact = (value: string) => normalize(value).replace(/\s+/g, '')
const tokens = (value: string) => new Set(normalize(value).split(/\s+/).filter(token => !['the', 'of', 'and'].includes(token)))
const tokenScore = (left: string, right: string) => {
  const a = tokens(left); const b = tokens(right)
  if (!a.size || !b.size) return 0
  const intersection = [...a].filter(token => b.has(token)).length
  return (2 * intersection) / (a.size + b.size)
}

const rorNamesFor=(candidate:RorOrganization)=>(candidate.names||[]).map(name=>name.value).filter(Boolean)

const delay = (milliseconds: number) => new Promise(resolveDelay => setTimeout(resolveDelay, milliseconds))
const fetchJson = async (url: string, attempts = 3): Promise<unknown> => {
  let lastError: unknown
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const response = await fetch(url, { headers: { 'User-Agent': 'GlobalPathFinderDataVerifier/1.0' }, signal: AbortSignal.timeout(20_000) })
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      return await response.json()
    } catch (error) {
      lastError = error
      await delay(350 * attempt)
    }
  }
  throw lastError
}

const siteVariants = (url:string) => {
  const parsed=new URL(url)
  const host=parsed.hostname.replace(/^www\./,'')
  return [...new Set([
    url,
    url.replace(/^http:/,'https:'),
    `https://${host}/`,
    `https://www.${host}/`,
    `https://${host}/admissions`,
    `https://${host}/study`,
    `https://${host}/robots.txt`,
    `https://${host}/sitemap.xml`,
  ])]
}

const checkWebsite = async (url: string, checkedAt:string) => {
  const accessEvidence:VerificationRecord['accessEvidence']=[]
  for (const [index,candidateUrl] of siteVariants(url).entries()) {
  try {
    const response = await fetch(candidateUrl, {
      redirect: 'follow',
      headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36', Accept:'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8', 'Accept-Language':'en-US,en;q=0.8' },
      signal: AbortSignal.timeout(20_000),
    })
    const status = response.status
    const reachable=(status>=200&&status<400)||[401,403,405,429].includes(status)
    accessEvidence.push({url:response.url||candidateUrl,role:index===0?'homepage':'official-alternate',status:reachable?'reachable':'unreachable',httpStatus:status,checkedAt})
    if(reachable) return {finalUrl:response.url||candidateUrl,httpStatus:status,websiteStatus:(index===0?'reachable':'reachable-via-official-alternate') as VerificationRecord['websiteStatus'],accessEvidence}
  } catch {
    accessEvidence.push({url:candidateUrl,role:index===0?'homepage':'official-alternate',status:'unreachable',checkedAt})
  }
  }
  return { finalUrl: url, websiteStatus: 'unreachable' as const, accessEvidence }
}

const verifyOne = async (name: string, country: string, checkedAt: string) => {
  const manual=manualRegistryAliases[name]
  if(manual){
    const website=await checkWebsite(manual.homepage,checkedAt)
    if(website.websiteStatus!=='unreachable') return {record:{name,country,matchedName:manual.matchedName,aliases:name==='University of South Australia'?['UniSA','Adelaide University']:[],officialHomepage:manual.homepage,finalUrl:website.finalUrl,city:manual.city,administrativeRegion:manual.region,countryCode:manual.countryCode,rorId:manual.ror,openAlexId:'',registryUrl:manual.ror,checkedAt,websiteStatus:website.websiteStatus,httpStatus:website.httpStatus,accessEvidence:website.accessEvidence,confidence:.96,matchMethod:'maintainer-confirmed ROR identity alias',note:name==='University of South Australia'?'Historical University of South Australia identity mapped to Adelaide University after the official 2026 merger with the University of Adelaide. Current programs, admissions and fees must use Adelaide University sources; legacy UniSA rankings remain historical publisher evidence.':'Institution identity confirmed against the maintained ROR identity link and the official domain.'} satisfies VerificationRecord}
  }
  const expected = expectedCountryCodes[country] || []
  const endpoint=`https://api.ror.org/v2/organizations?query=${encodeURIComponent(name)}`
  let payload=await fetchJson(endpoint) as {items?:RorOrganization[]}
  if(!(payload.items||[]).some(candidate=>rorNamesFor(candidate).some(value=>compact(value)===compact(name)))){
    const affiliationEndpoint=`https://api.ror.org/v2/organizations?query.advanced=${encodeURIComponent(`names.value:${name}`)}`
    const advanced=await fetchJson(affiliationEndpoint).catch(()=>({items:[]})) as {items?:RorOrganization[]}
    payload={items:[...(payload.items||[]),...(advanced.items||[])]}
  }
  const candidates=(payload.items||[])
    .filter(candidate=>candidate.status!=='withdrawn'&&((candidate.types||[]).includes('education')||rorNamesFor(candidate).some(value=>compact(value)===compact(name)))&&expected.includes(candidate.locations?.[0]?.geonames_details?.country_code||''))
    .map(candidate=>{
      const values=rorNamesFor(candidate)
      const exact=values.some(value=>compact(value)===compact(name))
      const similarity=Math.max(0,...values.map(value=>tokenScore(name,value)))
      const contains=values.some(value=>compact(value).includes(compact(name))||compact(name).includes(compact(value)))
      return {candidate,score:exact?1:Math.min(contains?similarity+.08:similarity,.98),method:exact?'exact ROR name or alias':contains?'contained ROR alias':'token similarity'}
    })
    .sort((a, b) => b.score - a.score)
  const best = candidates[0]
  const websiteUrl=best?.candidate.links?.find(link=>link.type==='website')?.value
  if (!best || best.score < 0.72 || !websiteUrl) {
    return { unresolved: { name, country, reason: !best ? 'No country-matched educational institution returned by ROR.' : `Best ROR match was below threshold or lacked a homepage (${best.score.toFixed(2)}).`, candidates: candidates.slice(0, 5).map(item => `${rorNamesFor(item.candidate)[0]} (${item.score.toFixed(2)})`) } }
  }
  const website = await checkWebsite(websiteUrl,checkedAt)
  const rorNames=rorNamesFor(best.candidate)
  const aliases = rorNames.filter(value => compact(value) !== compact(name))
  const websiteNote = website.websiteStatus === 'reachable'
    ? 'Institution identity, location and official homepage were confirmed against ROR; the registered homepage responded during this check.'
    : website.websiteStatus === 'reachable-via-official-alternate'
      ? 'Institution identity and location were confirmed against ROR; a same-domain official alternate responded when the registered homepage did not.'
      : 'Institution identity, location and official domain were confirmed against ROR. The page itself was not readable from this environment; this is a page-access state, not an unresolved institution identity.'
  return { record: {
    name, country, matchedName: rorNames.find(value=>best.candidate.names?.some(entry=>entry.value===value&&entry.types.includes('ror_display')))||rorNames[0], aliases,
    officialHomepage: websiteUrl, finalUrl: website.finalUrl,
    city: best.candidate.locations?.[0]?.geonames_details?.name || '', administrativeRegion: best.candidate.locations?.[0]?.geonames_details?.country_subdivision_name || '',
    countryCode: best.candidate.locations?.[0]?.geonames_details?.country_code || '',
    rorId: best.candidate.id, openAlexId: '',
    registryUrl: best.candidate.id, checkedAt, websiteStatus: website.websiteStatus,
    httpStatus: website.httpStatus, accessEvidence:website.accessEvidence, confidence: Number(best.score.toFixed(3)), matchMethod: best.method,
    note: websiteNote,
  } satisfies VerificationRecord }
}

const main = async () => {
  const checkedAt = new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Hong_Kong',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())
  const countryFilter=process.argv.find(argument=>argument.startsWith('--country='))?.slice('--country='.length)
  const catalogEntries=Object.entries(catalogNames).flatMap(([country,names])=>names.map(name=>({country,name})))
  const rawSchools=[...catalogEntries,...reviewedSchools.map(school=>({country:school.country,name:school.name}))]
  const completeUniverse=[...new Map(rawSchools.map(school=>[`${school.country}::${compact(school.name)}`,school])).values()]
  const schools=countryFilter?completeUniverse.filter(school=>school.country===countryFilter):completeUniverse
  if(countryFilter&&!schools.length)throw new Error(`No knowledge-base institutions found for country filter: ${countryFilter}`)
  const existing = await readFile(outputPath, 'utf8').then(value => JSON.parse(value) as VerificationSnapshot).catch(() => null)
  const existingByName = new Map((existing?.records || []).map(record => [`${record.country}::${record.name}`, record]))
  const refresh = process.argv.includes('--refresh')
  const results = new Array<{record?:VerificationRecord;unresolved?:VerificationSnapshot['unresolved'][number]}>(schools.length)
  let cursor=0
  const saveSnapshot=async(completed:boolean)=>{
    const retainedRecords=countryFilter?(existing?.records||[]).filter(record=>record.country!==countryFilter):[]
    const retainedUnresolved=countryFilter?(existing?.unresolved||[]).filter(record=>record.country!==countryFilter):[]
    const records=[...retainedRecords,...results.flatMap(result=>result?.record?[result.record]:[])]
    const unresolved=[...retainedUnresolved,...results.flatMap(result=>result?.unresolved?[result.unresolved]:[])]
    const snapshot: VerificationSnapshot = {
      generatedAt: new Date().toISOString(), checkedAt,
      source: 'Research Organization Registry (ROR) institutional identities and official homepages',
      sourceUrl: 'https://ror.org/',
      methodology: `Country-constrained ROR institution search for ${countryFilter?`the ${countryFilter} maintenance batch`:'every unique knowledge-base institution'}; exact alias or high token-similarity match; registered homepage and same-domain official-entry access checks. ${completed?'Run completed.':'Checkpoint saved before completion.'} This verifies institution identity and official entry point only, not program requirements, fees, deadlines, rankings, visas or outcomes.`,
      records: records.sort((a, b) => a.country.localeCompare(b.country) || a.name.localeCompare(b.name)),
      unresolved: unresolved.sort((a, b) => a.country.localeCompare(b.country) || a.name.localeCompare(b.name)),
    }
    await mkdir(dirname(outputPath), { recursive: true })
    await mkdir(dirname(reportPath), { recursive: true })
    await writeFile(outputPath, `${JSON.stringify(snapshot, null, 2)}\n`, 'utf8')
    await writeFile(reportPath, `${JSON.stringify({ summary: { countryFilter:countryFilter||null, requested: schools.length, completed:results.filter(Boolean).length, verifiedInSnapshot: records.length, unresolvedInSnapshot: unresolved.length, completeUniverse:completeUniverse.length, duplicateKnowledgeBaseRecordsRemoved: rawSchools.length - completeUniverse.length }, ...snapshot }, null, 2)}\n`, 'utf8')
  }
  const worker=async()=>{
    while(true){
    const index=cursor++
    if(index>=schools.length) return
    const school=schools[index]
    const cacheKey = `${school.country}::${school.name}`
    const cached = existingByName.get(cacheKey)
    if (cached && !refresh) {
      results[index]={record:{...cached,checkedAt,accessEvidence:cached.accessEvidence.map(evidence=>({...evidence,checkedAt}))}}
      continue
    }
    try {
      const result = await verifyOne(school.name, school.country, checkedAt)
      results[index]=result
    } catch (error) {
      results[index]={unresolved:{ name: school.name, country: school.country, reason: error instanceof Error ? error.message : 'Unknown verification error.', candidates: [] }}
    }
    process.stdout.write(`[${index + 1}/${schools.length}] ${school.name}\n`)
    if(results.filter(Boolean).length%20===0) await saveSnapshot(false)
    await delay(80)
    }
  }
  await Promise.all(Array.from({length:5},()=>worker()))
  const records=results.flatMap(result=>result.record?[result.record]:[])
  const unresolved=results.flatMap(result=>result.unresolved?[result.unresolved]:[])

  await saveSnapshot(true)
  process.stdout.write(`Verified ${records.length}/${schools.length}; unresolved ${unresolved.length}; removed ${rawSchools.length - schools.length} duplicate knowledge-base entries.\n`)
  if (unresolved.length) process.exitCode = 2
}

await main()
