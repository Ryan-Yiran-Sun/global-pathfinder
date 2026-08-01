import { createHash } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import type { ProgramCatalogCoverage, UndergraduateProgramIdentity } from '../../src/types'
import { canonicalCatalogUrl, currentHongKongDate, readOfficialOrEvidence } from '../lib/catalog-reconciliation'

type IdentitySnapshot={records:UndergraduateProgramIdentity[];catalogs?:ProgramCatalogCoverage[]}
type Configuration={schoolId:string;schoolName:string;expectedPrograms:number;expectedDomains:readonly string[];academicYear:string;evidenceDirectory:string;auditPath:string}
type EvidenceField='fees'|'academic'|'language'|'selection'|'deadlines'
type FieldCandidate={detected:boolean;snippets:string[]}
type AuditRecord={officialName:string;programUrl:string;evidencePath:string;officialPageTitle?:string;identityConfirmed:boolean;status:'resolved'|'unresolved';reason?:string;fields:Partial<Record<EvidenceField,FieldCandidate>>}

const configurations={
  bond:{schoolId:'catalog-australia-21',schoolName:'Bond University',expectedPrograms:70,expectedDomains:['bond.edu.au'],academicYear:'2026 live program pages',evidenceDirectory:'docs/catalog-evidence/bond/program-pages',auditPath:'docs/requirement-evidence/bond/exact-program-page-audit.json'},
  exeter:{schoolId:'catalog-united-kingdom-14',schoolName:'University of Exeter',expectedPrograms:223,expectedDomains:['exeter.ac.uk'],academicYear:'2027 entry',evidenceDirectory:'docs/catalog-evidence/exeter/program-pages',auditPath:'docs/requirement-evidence/exeter/exact-program-page-audit.json'},
  'ontario-tech':{schoolId:'catalog-canada-21',schoolName:'Ontario Tech University',expectedPrograms:142,expectedDomains:['ontariotechu.ca'],academicYear:'2026 live program pages',evidenceDirectory:'docs/catalog-evidence/ontario-tech/program-pages',auditPath:'docs/requirement-evidence/ontario-tech/exact-program-page-audit.json'},
  edinburgh:{schoolId:'catalog-united-kingdom-3',schoolName:'University of Edinburgh',expectedPrograms:349,expectedDomains:['study.ed.ac.uk'],academicYear:'2027 entry',evidenceDirectory:'docs/catalog-evidence/edinburgh/program-pages',auditPath:'docs/requirement-evidence/edinburgh/exact-program-page-audit.json'},
  imperial:{schoolId:'imperial',schoolName:'Imperial College London',expectedPrograms:73,expectedDomains:['imperial.ac.uk'],academicYear:'2027 entry',evidenceDirectory:'docs/catalog-evidence/imperial/program-pages',auditPath:'docs/requirement-evidence/imperial/exact-program-page-audit.json'},
  tmu:{schoolId:'catalog-canada-11',schoolName:'Toronto Metropolitan University',expectedPrograms:66,expectedDomains:['torontomu.ca'],academicYear:'2026 live program pages',evidenceDirectory:'docs/catalog-evidence/tmu/program-pages',auditPath:'docs/requirement-evidence/tmu/exact-program-page-audit.json'},
} as const satisfies Record<string,Configuration>
const key=process.argv.find(argument=>argument.startsWith('--institution='))?.slice('--institution='.length) as keyof typeof configurations|undefined
if(!key||!configurations[key])throw new Error(`Usage: tsx scripts/adapters/exact-program-page-evidence-audit.ts --institution=${Object.keys(configurations).join('|')} [--refresh]`)
const configuration:Configuration=configurations[key]
const root=process.cwd()
const refresh=process.argv.includes('--refresh')
const concurrency=Math.max(1,Math.min(10,Number(process.argv.find(argument=>argument.startsWith('--concurrency='))?.slice('--concurrency='.length)||6)))
const limitArgument=process.argv.find(argument=>argument.startsWith('--limit='))?.slice('--limit='.length)
const limit=limitArgument?Math.max(1,Number(limitArgument)):Number.POSITIVE_INFINITY
const matchArgument=process.argv.find(argument=>argument.startsWith('--match='))?.slice('--match='.length)
const match=matchArgument?new RegExp(matchArgument,'i'):null
const patterns:Record<EvidenceField,RegExp>={
  fees:/\b(?:tuition|fees?|costs?|student services and amenities|ssaf|per semester|per subject|program price)\b/i,
  academic:/\b(?:entry requirements?|admission criteria|academic requirements?|selection rank|atar|international baccalaureate|ib diploma|a[- ]levels?|gaokao|prerequisites?|assumed knowledge)\b/i,
  language:/\b(?:english language|ielts|toefl|pte academic|duolingo english|cambridge english)\b/i,
  selection:/\b(?:portfolio|audition|interview|personal statement|supplementary application|psychometric|ucat|assessment centre)\b/i,
  deadlines:/\b(?:application deadline|closing date|applications? close|apply by|intake|commencement|semester (?:one|two|three|1|2|3))\b/i,
}
const decode=(value:string)=>value.replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&#39;|&apos;/g,"'").replace(/&nbsp;/g,' ').replace(/&ndash;|&mdash;/g,'-').replace(/&#(\d+);/g,(_match,code:string)=>String.fromCodePoint(Number(code)))
const visibleText=(html:string)=>decode(html.replace(/<script\b[\s\S]*?<\/script>/gi,' ').replace(/<style\b[\s\S]*?<\/style>/gi,' ').replace(/<svg\b[\s\S]*?<\/svg>/gi,' ').replace(/<[^>]+>/g,' ')).replace(/\s+/g,' ').trim()
const title=(html:string)=>visibleText(html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1]||html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1]||'')
const canonicalPageUrl=(html:string,baseUrl:string)=>{const match=html.match(/<link\b[^>]*rel=["']canonical["'][^>]*href=["']([^"']+)["']/i)||html.match(/<link\b[^>]*href=["']([^"']+)["'][^>]*rel=["']canonical["']/i);return match?canonicalCatalogUrl(new URL(decode(match[1]),baseUrl).toString()):undefined}
const snippets=(text:string,pattern:RegExp)=>{
  const segments=text.split(/(?<=[.!?])\s+(?=[A-Z0-9])|(?=\b(?:Tuition|Fees|Entry requirements?|Admission criteria|English language|Portfolio|Interview|Application deadline|Intake)\b)/)
  return [...new Set(segments.filter(segment=>pattern.test(segment)).map(segment=>segment.trim().slice(0,1200)).filter(Boolean))].slice(0,24)
}
const evidenceName=(url:string)=>`${createHash('sha1').update(canonicalCatalogUrl(url)).digest('hex').slice(0,12)}.html`
const officialDomain=(url:string)=>configuration.expectedDomains.some(domain=>{const host=new URL(url).hostname.toLowerCase().replace(/^www\./,'');return host===domain||host.endsWith(`.${domain}`)})
const fetchPage=async(identity:UndergraduateProgramIdentity,path:string)=>{
  return readOfficialOrEvidence(identity.programUrl,path,refresh,{minLength:5_000,timeoutMs:60_000,maxAttempts:3})
}

const main=async()=>{
  const checkedAt=currentHongKongDate()
  const snapshot=JSON.parse(await readFile(resolve(root,'src/data/program-identities.verified.json'),'utf8')) as IdentitySnapshot
  const identities=snapshot.records.filter(record=>record.schoolId===configuration.schoolId)
  const catalog=snapshot.catalogs?.find(record=>record.schoolId===configuration.schoolId)
  if(!catalog||catalog.status!=='complete'||catalog.verifiedCount!==configuration.expectedPrograms||identities.length!==configuration.expectedPrograms)throw new Error(`${configuration.schoolName}: complete ${configuration.expectedPrograms}-program catalog is required before exact-page evidence audit.`)
  if(identities.some(identity=>!officialDomain(identity.programUrl)))throw new Error(`${configuration.schoolName}: exact program URL outside the expected official domain.`)
  const byUrl=new Map<string,UndergraduateProgramIdentity>()
  for(const identity of identities)if(!byUrl.has(canonicalCatalogUrl(identity.programUrl)))byUrl.set(canonicalCatalogUrl(identity.programUrl),identity)
  const uniqueIdentities=[...byUrl.values()]
  const selectedIdentities=uniqueIdentities.filter(identity=>!match||match.test(`${identity.officialName} ${identity.programUrl}`)).slice(0,limit)
  if(!selectedIdentities.length)throw new Error(`${configuration.schoolName}: no program pages matched the requested probe filter.`)
  const partialRun=selectedIdentities.length!==uniqueIdentities.length
  const pages=new Map<string,string>();const failures=new Map<string,string>();const cursor={value:0}
  let completed=0
  const worker=async()=>{while(cursor.value<selectedIdentities.length){const identity=selectedIdentities[cursor.value++];const url=canonicalCatalogUrl(identity.programUrl);try{pages.set(url,await fetchPage(identity,resolve(root,configuration.evidenceDirectory,evidenceName(url))))}catch(error){failures.set(url,String(error))}finally{completed+=1;if(completed===selectedIdentities.length||completed%10===0)process.stdout.write(`${configuration.schoolName}: checked ${completed}/${selectedIdentities.length} unique pages (${pages.size} resolved, ${failures.size} failed).\n`)}}}
  await Promise.all(Array.from({length:Math.min(concurrency,selectedIdentities.length)},()=>worker()))
  const records:AuditRecord[]=selectedIdentities.map(identity=>{
    const url=canonicalCatalogUrl(identity.programUrl);const html=pages.get(url)
    if(!html)return {officialName:identity.officialName,programUrl:url,evidencePath:`${configuration.evidenceDirectory}/${evidenceName(url)}`,identityConfirmed:false,status:'unresolved',reason:failures.get(url)||'Official page was not cached.',fields:{}}
    const pageTitle=title(html);const text=visibleText(html);const pageUrl=canonicalPageUrl(html,url);const identityConfirmed=pageTitle.length>=3&&!/(?:page not found|404|access denied|service unavailable)/i.test(pageTitle)&&(!pageUrl||pageUrl===url)
    const fields=Object.fromEntries(Object.entries(patterns).map(([field,pattern])=>[field,{detected:pattern.test(text),snippets:snippets(text,pattern)}])) as Record<EvidenceField,FieldCandidate>
    return {officialName:identity.officialName,programUrl:url,officialPageTitle:pageTitle,evidencePath:`${configuration.evidenceDirectory}/${evidenceName(url)}`,identityConfirmed,status:identityConfirmed?'resolved':'unresolved',reason:identityConfirmed?undefined:pageUrl&&pageUrl!==url?`Official page canonical URL resolved to ${pageUrl}, not the retained exact program URL.`:'Official page title did not confirm a valid current program page.',fields}
  })
  const unresolved=records.filter(record=>record.status==='unresolved')
  const summary=Object.fromEntries((Object.keys(patterns) as EvidenceField[]).map(field=>[field,records.filter(record=>record.status==='resolved'&&record.fields[field]?.detected).length]))
  const audit={schoolId:configuration.schoolId,schoolName:configuration.schoolName,checkedAt,academicYear:configuration.academicYear,scope:partialRun?'probe':'complete-catalog',methodology:'Fetched each selected unique retained official program URL once with bounded concurrency, cached raw HTML atomically for resumable offline reuse, confirmed current page identity, and surfaced field-specific source snippets for fee, academic, language, selection and deadline interpretation. Keyword detection is triage only and never becomes verified evidence without field-context parsing.',expectedProgramCount:configuration.expectedPrograms,catalogUniqueProgramUrlCount:uniqueIdentities.length,selectedProgramUrlCount:selectedIdentities.length,resolvedCount:records.length-unresolved.length,unresolvedCount:unresolved.length,fieldCandidateCounts:summary,records}
  const finalAuditPath=partialRun?configuration.auditPath.replace(/\.json$/,'.probe.json'):configuration.auditPath
  const auditPath=resolve(root,finalAuditPath);await mkdir(dirname(auditPath),{recursive:true});const temporaryPath=`${auditPath}.${process.pid}.${Date.now()}.tmp`;await writeFile(temporaryPath,`${JSON.stringify(audit,null,2)}\n`,'utf8');await rename(temporaryPath,auditPath)
  if(unresolved.length)throw new Error(`${configuration.schoolName}: ${unresolved.length}/${selectedIdentities.length} selected exact pages remain unresolved; see ${finalAuditPath}.`)
  process.stdout.write(`${configuration.schoolName}: ${records.length}/${records.length} selected identities resolved; field candidates ${JSON.stringify(summary)}; audit ${finalAuditPath}.\n`)
}

await main()
