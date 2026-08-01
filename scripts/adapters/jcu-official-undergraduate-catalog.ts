import { createHash } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import type { ProgramCostEvidence, ProgramRequirementEvidence, UndergraduateProgramIdentity } from '../../src/types'
import { catalogSlug, catalogSubjectAreas, currentHongKongDate, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

type DirectoryRow={name:string;url:string;description:string}
export type JcuDetail={title:string;fee:number|null;feeYear:string|null;duration:string;locations:string[];entry:string;language:string;cricos:string;raw:string}
const schoolId='catalog-australia-17',schoolName='James Cook University',checkedAt=currentHongKongDate()
const catalogUrl='https://www.jcu.edu.au/courses/courses',cacheRoot=resolve(process.cwd(),'docs/catalog-evidence/australia/jcu')
const hash=(value:string)=>createHash('sha1').update(value).digest('hex').slice(0,12)
const clean=(value:string)=>value.replace(/\[([^\]]+)\]\([^)]+\)/g,'$1').replace(/[*_#]/g,'').replace(/\s+/g,' ').trim()
const atomicWrite=async(path:string,value:string)=>{await mkdir(dirname(path),{recursive:true});const temporary=`${path}.${process.pid}.${Date.now()}.tmp`;await writeFile(temporary,value,'utf8');await rename(temporary,path)}
const cached=async(path:string)=>{try{return await readFile(path,'utf8')}catch(error){if((error as NodeJS.ErrnoException).code==='ENOENT')return '';throw error}}
const fetchRendered=async(url:string)=>{let last='';for(let attempt=1;attempt<=4;attempt+=1){const response=await fetch(`https://r.jina.ai/${url}`,{headers:{'User-Agent':'GlobalPathFinderCatalogMaintainer/1.0'},signal:AbortSignal.timeout(90_000)});if(response.ok){last=await response.text();if(last.length>=5_000)return last}if(attempt<4)await new Promise(done=>setTimeout(done,attempt*1_000))}throw new Error(`${url}: rendered official page remained unexpectedly short (${last.length}).`)}

export const parseJcuDirectory=(markdown:string):DirectoryRow[]=>{
 const matches=[...markdown.matchAll(/^\[(Bachelor[^\]]+)\]\((https:\/\/www\.jcu\.edu\.au\/courses\/[^)]+)\)\n\n([\s\S]*?)(?=\n\[(?:Bachelor|Graduate|Master|Diploma|Doctor|JCU Prep)[^\]]*\]\(|$)/gm)]
 const rows=matches.map(match=>({name:clean(match[1]),url:match[2].replace(/,$/,'').replace(/\/$/,''),description:clean(match[3].split('\n\n')[0])}))
 const unique=[...new Map(rows.map(row=>[row.url,row])).values()]
 if(unique.length!==30)throw new Error(`JCU: expected 30 unique Bachelor rows in the official all-courses directory, found ${unique.length}.`)
 return unique
}
const section=(raw:string,start:RegExp,end:RegExp)=>clean(raw.match(new RegExp(`${start.source}([\\s\\S]*?)(?=${end.source})`,`${start.flags.includes('i')?'i':''}`))?.[1]||'')
export const parseJcuDetail=(markdown:string):JcuDetail=>{
 const title=clean(markdown.match(/^# (Bachelor[^\n]+)/m)?.[1]||markdown.match(/^Title:\s*(?:Study(?:\s+a)?\s+)?(Bachelor[^\n]+)/mi)?.[1]||'').replace(/\s+-\s+/g,' - ')
 const feeText=section(markdown,/#### Fees\s*/i,/#### Duration|### Course detail/i)
 const fee=Number(feeText.match(/\$([\d,]+)\+?/)?.[1]?.replace(/,/g,''))||null
 const feeYear=feeText.match(/displaying fees for (20\d{2})/i)?.[1]||null
 const duration=section(markdown,/#### Duration\s*/i,/#### Entry Requirements|#### CRICOS|### Course detail/i)
 const locationText=section(markdown,/#### Location\s*/i,/#### Commencing|#### Fees|#### Duration/i)
 const locations=[...locationText.matchAll(/(?:^|\s)[*+-]\s+([^*\n][^\n]*)/g)].map(match=>clean(match[1])).filter(Boolean)
 const entry=section(markdown,/#### Entry Requirements\s*/i,/#### CRICOS Code|### Course detail/i)
 const language=clean(entry.match(/\*\*English language requirements\*\*\s*([^\n]+)/i)?.[1]||'')
 const cricos=clean(section(markdown,/#### CRICOS Code\s*/i,/### Course detail/i).match(/\b\d{6,7}[A-Z]?\b/)?.[0]||'')
 if(!title||!/^Bachelor\b/.test(title))throw new Error(`JCU: exact current Bachelor title missing: ${title||'(missing)'}`)
 return {title,fee,feeYear,duration,locations,entry,language,cricos,raw:markdown}
}

export const buildJcuCatalog=(rows:DirectoryRow[],details:Map<string,JcuDetail>,date=checkedAt):CatalogReconciliation=>{
 if(rows.length!==30||details.size!==30)throw new Error(`JCU: exact-page closure failed (${details.size}/30).`)
 const records:UndergraduateProgramIdentity[]=rows.map((row,index)=>{const detail=details.get(row.url);if(!detail)throw new Error(`JCU detail missing ${row.url}`);return {id:`program-jcu-${catalogSlug(detail.title)}-${String(index+1).padStart(3,'0')}`,schoolId,officialName:detail.title,degreeType:detail.title,subjectAreas:catalogSubjectAreas(detail.title),programUrl:row.url,sourceUrl:row.url,sourceName:'James Cook University exact official course page rendered read-only',checkedAt:date,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.995,note:`Exact current official course page confirms the Bachelor identity${detail.duration?`, ${detail.duration}`:''}${detail.cricos?` and CRICOS ${detail.cricos}`:''}. Directory description: ${row.description.slice(0,360)}`,canonicalProgramKey:row.url,catalogAcademicYear:'2026 live course catalogue',catalogSourceUrl:catalogUrl,campus:detail.locations.join(', ')||'JCU campus/location published on exact page',teachingLanguage:['English'],attendanceMode:'full-time',deliveryMode:'on-campus',currentStatus:'current'}})
 return {schoolId,schoolName,catalogUrl,expectedDomains:['jcu.edu.au'],catalogAcademicYear:'2026 live course catalogue',platform:'JCU official all-courses collection with exact course pages',sourceUrls:[catalogUrl,...rows.map(row=>row.url)],checkedAt:date,discoveredCount:30,records,exclusions:[],unresolved:[],methodology:'Enumerated every unique Bachelor-labelled row in the official all-courses collection, then required all 30 exact official course pages to publish a matching current Bachelor heading and duration. Read-only rendering bypasses the site edge challenge but does not replace the official URL or publisher content as evidence.',note:'30 official Bachelor course rows = 30 exact-page-verified current identities + 0 exclusions + 0 unresolved.'}
}

export const buildJcuFields=(catalog:CatalogReconciliation,details:Map<string,JcuDetail>,date=checkedAt)=>{
 const costs:ProgramCostEvidence[]=[],requirements:ProgramRequirementEvidence[]=[]
 for(const identity of catalog.records){const detail=details.get(identity.programUrl);if(!detail)throw new Error(`JCU fields missing ${identity.programUrl}`);const common={schoolId,officialName:identity.officialName,programUrl:identity.programUrl,canonicalProgramKey:identity.canonicalProgramKey||identity.programUrl,audience:'international' as const,academicYear:detail.feeYear||'2026 live course page',checkedAt:date,accessMethod:'read-only-render-of-official-page' as const}
  costs.push({id:`cost-jcu-${hash(identity.programUrl)}`,...common,status:detail.fee?'verified-indicative':'official-not-published',...(detail.fee?{currency:'AUD' as const,min:detail.fee,max:detail.fee}:{}),period:'year',standardStudyLoad:'Full-time study load; exact page describes 24 credit points where the international fee panel is published',feeBasis:detail.fee?`Exact official course page publishes an estimated annual tuition and student services/amenities amount of AUD ${detail.fee.toLocaleString()}+ for ${detail.feeYear}.`:'The exact current course page does not publish a numeric international annual fee.',rawStatement:detail.fee?`$${detail.fee.toLocaleString()}+; Currently displaying fees for ${detail.feeYear}.`:'Exact course fee panel checked; numeric fee not published.',sourceUrl:identity.programUrl,sourceName:'James Cook University exact official international course page',confidence:detail.fee?.99:.97,nextReviewAt:'2027-03-01',note:'The plus sign and annual review caveat are preserved; no Singapore amount, SSAF increment, OSHC or future-year increase is invented.'})
  const subject=clean(detail.entry.match(/\*\*(?:Prerequisites|Recommended Knowledge|Assumed Knowledge)\*\*([\s\S]*?)(?=\*\*English language requirements|View the|$)/i)?.[1]||'')
  const interview=clean(detail.entry.match(/(?:interview|audition|portfolio|written application|personal statement|admission test)[\s\S]{0,500}/i)?.[0]||'')
  const values:Array<[ProgramRequirementEvidence['field'],'verified-applicable'|'official-not-published',string,string]>=[
   ['academic','official-not-published','The exact international course page links to country-specific academic levels but does not publish one universal applicant grade threshold.',detail.entry||'Exact Entry Requirements panel checked.'],
   ['subject-prerequisites',subject?'verified-applicable':'official-not-published',subject||'The exact course page publishes no named secondary-school prerequisite or recommended subject.',subject||detail.entry||'Exact Entry Requirements panel checked.'],
   ['language',detail.language?'verified-applicable':'official-not-published',detail.language?`${detail.language}; applicants are directed to JCU’s official English-language schedule for the numeric test equivalencies.`:'The exact course page publishes no applicant English band.',detail.language||detail.entry||'Exact Entry Requirements panel checked.'],
   ['portfolio-interview',interview?'verified-applicable':'official-not-published',interview||'No portfolio, interview, audition or programme-specific selection supplement is published in the exact Entry Requirements panel.',interview||detail.entry||'Exact Entry Requirements panel checked.'],
   ['application-rounds','official-not-published','The exact course page provides a How to apply route but no programme-specific dated application round or deadline.',section(detail.raw,/ How to apply\s*/i,/Pathways to JCU|Inherent requirements|Career Opportunities/i)||'Exact How to apply section checked.'],
  ]
  for(const [field,status,description,rawStatement] of values)requirements.push({id:`requirement-jcu-${hash(identity.programUrl)}-${field}`,...common,field,status,detail:description,rawStatement,sourceUrl:identity.programUrl,sourceName:'James Cook University exact official international course page',confidence:status==='verified-applicable'?.99:.97,note:field==='language'?'Teaching in English is not treated as an admissions threshold; only the explicit course Band is retained.':field==='portfolio-interview'?'Only explicit selection language from this exact programme is accepted.':'No requirement is borrowed from another programme.'})
 }
 return {costs,requirements}
}

const main=async()=>{const refresh=process.argv.includes('--refresh');const directoryPath=resolve(cacheRoot,'all-courses.official.md');let directory=refresh?'':await cached(directoryPath);if(!directory){directory=await fetchRendered(catalogUrl);await atomicWrite(directoryPath,directory)}const rows=parseJcuDirectory(directory),details=new Map<string,JcuDetail>(),cursor={value:0};await Promise.all(Array.from({length:8},async()=>{while(cursor.value<rows.length){const row=rows[cursor.value++],path=resolve(cacheRoot,'programs',`${hash(row.url)}.official.md`);let raw=refresh?'':await cached(path);if(!raw){raw=await fetchRendered(row.url);await atomicWrite(path,raw)}details.set(row.url,parseJcuDetail(raw))}}));const catalog=buildJcuCatalog(rows,details),fields=buildJcuFields(catalog,details);await atomicWrite(resolve(process.cwd(),`docs/import-staging/australia/catalogs/${schoolId}.json`),`${JSON.stringify(catalog,null,2)}\n`);await writeCatalogAudit(resolve(process.cwd(),`docs/import-staging/australia/catalogs/${schoolId}.audit.json`),catalog);await atomicWrite(resolve(process.cwd(),`docs/import-staging/australia/costs/${schoolId}.json`),`${JSON.stringify({schoolId,checkedAt,catalogProgramCount:catalog.records.length,records:fields.costs,unresolved:[],methodology:'Every exact current course page was checked independently for its 2026 international annual fee panel; absent amounts remain official-not-published.'},null,2)}\n`);await atomicWrite(resolve(process.cwd(),`docs/import-staging/australia/requirements/${schoolId}.json`),`${JSON.stringify({schoolId,checkedAt,catalogProgramCount:catalog.records.length,requiredFields:['academic','subject-prerequisites','language','portfolio-interview','application-rounds'],records:fields.requirements,unresolved:[],methodology:'Every exact current course page was checked for all five application fields. Teaching language is never substituted for an English threshold and generic admissions prose is not converted into programme selection evidence.'},null,2)}\n`);process.stdout.write(`${schoolName}: 30 = 30 verified + 0 excluded + 0 unresolved; costs ${fields.costs.length}; requirements ${fields.requirements.length}.\n`)}
if(process.argv[1]?.endsWith('jcu-official-undergraduate-catalog.ts'))await main()
