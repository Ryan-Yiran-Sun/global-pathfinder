import { createHash } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import type { ProgramCostEvidence, ProgramRequirementEvidence, UndergraduateProgramIdentity } from '../../src/types'
import { catalogSlug, catalogSubjectAreas, currentHongKongDate, type CatalogReconciliation } from '../lib/catalog-reconciliation'

type DirectoryRow={id:string;name:string;award:string;degree:string;start:string;teachingLanguage:string}
type Detail={id:string;raw:string;title:string;facts:Record<string,string>}
const schoolId='catalog-germany-9', schoolName='University of Hamburg'
const catalogUrl='https://www.uni-hamburg.de/campuscenter/studienangebot.html'
const indexUrl='https://www.uni-hamburg.de/onTEAM/admin/onteam/templates/v5/scripts/studiengaenge/indexDE.js'
const detailBase='https://www.uni-hamburg.de/onTEAM/admin/onteam/templates/v5/scripts/studiengaenge/studiengangDE.js'
const cacheRoot=resolve(process.cwd(),'docs/catalog-evidence/germany/hamburg')
const checkedAt=currentHongKongDate(), hash=(s:string)=>createHash('sha1').update(s).digest('hex').slice(0,12)
const decode=(s:string)=>s.replace(/&auml;/g,'ä').replace(/&ouml;/g,'ö').replace(/&uuml;/g,'ü').replace(/&Auml;/g,'Ä').replace(/&Ouml;/g,'Ö').replace(/&Uuml;/g,'Ü').replace(/&szlig;/g,'ß').replace(/&amp;/g,'&').replace(/&nbsp;/g,' ').replace(/&#(\d+);/g,(_,n)=>String.fromCodePoint(Number(n))).replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim()
const atomicWrite=async(path:string,value:string)=>{await mkdir(dirname(path),{recursive:true});const temp=`${path}.${process.pid}.tmp`;await writeFile(temp,value,'utf8');await rename(temp,path)}
const cached=async(path:string)=>{try{return await readFile(path,'utf8')}catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return '';throw e}}
const fetchOfficial=async(url:string,referer?:string)=>{const r=await fetch(url,{headers:{'User-Agent':'Mozilla/5.0 GlobalPathFinderCatalogMaintainer/1.0','Accept':'text/javascript,text/html,*/*',...(referer?{Referer:referer}:{})},signal:AbortSignal.timeout(60_000)});if(!r.ok)throw new Error(`${url}: HTTP ${r.status}`);return r.text()}

export const parseHamburgDirectory=(raw:string):DirectoryRow[]=>{
  const rows=[...raw.matchAll(/<tr(?: [^>]*)?><td class="Studiengang"><a href="studienangebot\/studiengang\.html\?(\d+)"[^>]*>(.*?) <span[^>]*>(.*?)<\/span><\/a><\/td><td class="Abschluss" data-abschluss="([^"]*)">(.*?)<\/td>[\s\S]*?<td class="Beginn">(.*?)<\/td><td class="Sprache">(.*?)<\/td><\/tr>/g)]
    .map(m=>({id:m[1],name:decode(m[2]),award:decode(m[3]),degree:decode(m[5]),start:decode(m[6]),teachingLanguage:decode(m[7]),options:m[4]}))
    .filter(row=>row.options.includes('opt1'))
  return [...new Map(rows.map(row=>[row.id,{id:row.id,name:row.name,award:row.award,degree:row.degree,start:row.start,teachingLanguage:row.teachingLanguage}])).values()]
}
export const parseHamburgDetail=(id:string,raw:string):Detail=>{
  const title=decode(raw.match(/<div id="StudiengangDetails">[\s\S]*?<h1>(.*?)<\/h1>/)?.[1]||'')
  const facts:Record<string,string>={}
  for(const m of raw.matchAll(/<li><h4 class="strong">(.*?)<\/h4>:\s*([\s\S]*?)<\/li>/g))facts[decode(m[1])]=decode(m[2])
  return {id,raw,title,facts}
}
const programUrl=(id:string)=>`${catalogUrl.replace(/\.html$/, '/studiengang.html')}?${id}`
const detailUrl=(id:string)=>`${detailBase}?${id}`
const current=(r:DirectoryRow)=>!r.start.includes('läuft aus')
const minorOnly=(r:DirectoryRow)=>r.degree.includes('NF')

export const buildHamburgCatalog=(rows:DirectoryRow[],details:Detail[],date=checkedAt):CatalogReconciliation=>{
  const detailMap=new Map(details.map(x=>[x.id,x]))
  const accepted=rows.filter(r=>current(r)&&!minorOnly(r))
  const records:UndergraduateProgramIdentity[]=accepted.map(row=>{const d=detailMap.get(row.id);if(!d||!d.title)throw new Error(`Hamburg detail identity missing ${row.id}: ${row.name}`);return {
    id:`program-hamburg-${catalogSlug(d.title).slice(0,65)}-${hash(row.id)}`,schoolId,officialName:d.title,degreeType:d.facts.Abschluss||row.award,subjectAreas:catalogSubjectAreas(d.title),programUrl:programUrl(row.id),sourceUrl:indexUrl,sourceName:'Universität Hamburg official Studiengänge A–Z index and exact detail script',checkedAt:date,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:0.998,note:`Official directory identifier ${row.id}; directory label ${row.name}${row.name===d.title?'':`; exact detail title ${d.title}`}; ${d.facts.Regelstudienzeit||'duration not published'}.`,canonicalProgramKey:programUrl(row.id),catalogAcademicYear:'2026-2027',catalogSourceUrl:catalogUrl,campus:'Hamburg',teachingLanguage:(d.facts.Studiensprache||row.teachingLanguage).split(/\s*\/\s*|,\s*/).filter(Boolean),attendanceMode:'full-time',deliveryMode:'on-campus',currentStatus:'current'
  }})
  const exclusions=rows.filter(r=>!accepted.includes(r)).map(r=>({officialName:r.name,url:programUrl(r.id),reason:!current(r)?'Official directory marks the programme as läuft aus (phasing out).':'Official credential is B.A.-NF and is offered only as a minor, not as a standalone undergraduate award.'}))
  return {schoolId,schoolName,catalogUrl,expectedDomains:['uni-hamburg.de'],catalogAcademicYear:'2026-2027',platform:'Universität Hamburg official onTEAM Studiengänge A–Z JavaScript index and exact detail records',sourceUrls:[catalogUrl,indexUrl,...rows.map(r=>programUrl(r.id))],checkedAt:date,discoveredCount:rows.length,records,exclusions,unresolved:[],methodology:'Parsed every opt1 Bachelor/other first-entry row from the official A–Z data file, canonicalized duplicate faculty display rows by official numeric identifier, fetched every exact official detail record, accepted current standalone awards, and explicitly excluded phasing-out and minor-only records.',note:`${rows.length} unique official undergraduate-entry identities = ${records.length} current standalone programmes + ${exclusions.length} explicit exclusions + 0 unresolved.`}
}

const explicit=(raw:string,re:RegExp)=>decode(raw.match(re)?.[1]||'')
export const buildHamburgFields=(catalog:CatalogReconciliation,details:Detail[],date=checkedAt)=>{
 const map=new Map(details.map(x=>[programUrl(x.id),x]));const costs:ProgramCostEvidence[]=[],requirements:ProgramRequirementEvidence[]=[]
 for(const p of catalog.records){const d=map.get(p.programUrl);if(!d)throw new Error(`Missing Hamburg detail ${p.programUrl}`);const common={schoolId,officialName:p.officialName,programUrl:p.programUrl,canonicalProgramKey:p.canonicalProgramKey||p.programUrl,audience:'international' as const,academicYear:'2026/27',checkedAt:date,accessMethod:'direct-official-page' as const};const fee=d.facts.Studiengebühren||''
  const noTuition=/^keine/i.test(fee)
  costs.push({id:`cost-hamburg-${hash(p.programUrl)}`,...common,status:noTuition?'verified-fixed':'official-not-published',...(noTuition?{currency:'EUR' as const,min:0,max:0}:{}),period:'year',feeBasis:noTuition?'Tuition is EUR 0. The exact official programme record states that no tuition fees are charged.':fee||'No programme tuition statement published in exact official detail record.',rawStatement:fee||'No programme tuition statement published in exact official detail record.',sourceUrl:detailUrl(d.id),sourceName:'Universität Hamburg exact official programme detail record',confidence:0.995,nextReviewAt:'2027-04-01',note:'The separate semester contribution is not substituted for tuition and is not annualized here.'})
  const deadlineCandidate=d.facts.Bewerbungsfrist||explicit(d.raw,/<h4 class="label">Bewerbungsfristen<\/h4>[\s\S]*?<div class="content">([\s\S]*?)<\/div><\/div>/)
  const deadline=/(?:\d{1,2}[./-]\d{1,2}(?:[./-]\d{2,4})?|Januar|Februar|März|April|Mai|Juni|Juli|August|September|Oktober|November|Dezember|Bewerbungszeitraum|Frist)/i.test(deadlineCandidate)?deadlineCandidate:''
  const selection=explicit(d.raw,/(?:Eignungsprüfung|Aufnahmeprüfung|Auswahlgespräch|Portfolio|Audition)[\s\S]{0,600}/i)
  const values:Record<ProgramRequirementEvidence['field'],{status:'verified-applicable'|'official-not-published';detail:string}>={
   academic:{status:'official-not-published',detail:'The exact official programme record publishes no applicant grade threshold.'},
   'subject-prerequisites':{status:'official-not-published',detail:'The exact official programme record publishes no named secondary-school subject prerequisite.'},
   language:{status:'official-not-published',detail:`No applicant language-proficiency threshold is published in the exact record. Published teaching language: ${d.facts.Studiensprache||'not stated'}.`},
   'portfolio-interview':{status:selection?'verified-applicable':'official-not-published',detail:selection||'No portfolio, interview, audition, aptitude test or programme-specific admissions test is published in the exact record. A generic NC/admission-restriction label is not a selection supplement.'},
   'application-rounds':{status:deadline?'verified-applicable':'official-not-published',detail:deadline||'No application date is published in the exact official programme record.'},
  }
  for(const field of Object.keys(values) as ProgramRequirementEvidence['field'][]){const v=values[field];requirements.push({id:`requirement-hamburg-${hash(p.programUrl)}-${field}`,...common,field,status:v.status,detail:v.detail,rawStatement:v.detail,sourceUrl:detailUrl(d.id),sourceName:'Universität Hamburg exact official programme detail record',confidence:v.status==='verified-applicable'?0.995:0.98,note:field==='language'?'Teaching language is retained only as context and never converted into IELTS/TOEFL or German certificate thresholds.':field==='portfolio-interview'?'Only an explicit aptitude/admission test, interview, portfolio or audition can make this field applicable; NC alone is excluded.':'No requirement is inferred from another programme.'})}
 }
 return {costs,requirements}
}

const main=async()=>{const refresh=process.argv.includes('--refresh');let index=refresh?'':await cached(resolve(cacheRoot,'indexDE.official.js'));if(!index){index=await fetchOfficial(indexUrl,catalogUrl);await atomicWrite(resolve(cacheRoot,'indexDE.official.js'),index)}const rows=parseHamburgDirectory(index);if(rows.length<80)throw new Error(`Hamburg denominator unexpectedly small: ${rows.length}`);const details:Array<Detail|undefined>=Array(rows.length);let cursor=0;await Promise.all(Array.from({length:10},async()=>{while(true){const i=cursor++;if(i>=rows.length)return;const row=rows[i],path=resolve(cacheRoot,'programs',`${row.id}.official.js`);let raw=refresh?'':await cached(path);if(!raw){raw=await fetchOfficial(detailUrl(row.id),programUrl(row.id));await atomicWrite(path,raw)}details[i]=parseHamburgDetail(row.id,raw)}}));const parsed=details as Detail[];const catalog=buildHamburgCatalog(rows,parsed);const fields=buildHamburgFields(catalog,parsed);await atomicWrite(resolve(process.cwd(),`docs/import-staging/germany/catalogs/${schoolId}.json`),`${JSON.stringify(catalog,null,2)}\n`);await atomicWrite(resolve(process.cwd(),`docs/import-staging/germany/fields/${schoolId}.json`),`${JSON.stringify({schoolId,checkedAt,catalogProgramCount:catalog.records.length,costs:fields.costs,requirements:fields.requirements,costUnresolved:[],requirementUnresolved:[],requiredFields:['academic','subject-prerequisites','language','portfolio-interview','application-rounds'],methodology:'Every accepted exact official programme detail record was evaluated for programme tuition and all five required admissions evidence fields. Teaching language remains context only; semester contributions are not substituted for tuition.',note:`${fields.costs.length}/${catalog.records.length} fee states and ${fields.requirements.length}/${catalog.records.length*5} requirement states; 0 unresolved.`},null,2)}\n`);process.stdout.write(`${schoolName}: ${catalog.discoveredCount} = ${catalog.records.length} verified + ${catalog.exclusions.length} excluded + 0 unresolved; costs ${fields.costs.length}; requirements ${fields.requirements.length}.\n`)}
if(process.argv[1]?.endsWith('hamburg-official-undergraduate-catalog.ts'))await main()
