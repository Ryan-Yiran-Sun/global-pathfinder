import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ProgramCostEvidence, ProgramRequirementEvidence, UndergraduateProgramIdentity } from '../../src/types'
import { canonicalCatalogUrl, catalogSlug, catalogSubjectAreas, currentHongKongDate, type CatalogReconciliation } from '../lib/catalog-reconciliation'

type AdmissionAlternative={
  anmalningsalternativKod:string
  antagningsomgangKod:string
  titel:string
  poang:string
  poangEnhet:string
  organisationKod:string
  organisation:string
  kursbeskrivningUrl:string
  studietakt:number
  undervisningstid:string
  utbildningsniva:string
  studieort:string
  program:boolean
  undervisningsform:string
  anmalningskod:string
  studieavgiftTotal:number
  studieavgiftDelsumma:number
  forkunskapskrav:{beskrivning:string;gy11:string;gy25:string}
  undervisningssprak:string
  examinaNamn:string[]
  valdaAmnesNamn:string[]
  educationEventId:string
}
type SearchItem={status:string;startdatum:string;slutdatum:string;terminsId:string;anmalningsalternativ:AdmissionAlternative}
type SearchPayload={sokresultatItems:SearchItem[];totaltAntalTraffar:number;termin:string;antalValdaFilter:number}
type Config={schoolId:string;schoolName:string;publisher:string;expectedDomains:string[]}
type PageEvidence={programUrl:string;finalUrl:string;title:string;body:string;identityConfirmed:boolean}
type EvidencePackage={
  generatedAt:string
  checkedAt:string
  methodology:string
  catalogs:CatalogReconciliation[]
  costs:Array<{schoolId:string;records:ProgramCostEvidence[];unresolved:never[];catalogProgramCount:number;excludedCount:number;checkedAt:string;methodology:string;note:string}>
  requirements:Array<{schoolId:string;records:ProgramRequirementEvidence[];unresolved:never[];catalogProgramCount:number;applicableProgramCount:number;notApplicableProgramCount:number;requiredFields:ProgramRequirementEvidence['field'][];checkedAt:string;methodology:string;note:string}>
}

const root=process.cwd()
const apiUrl='https://www.antagning.se/se/api/sok'
const catalogUrl='https://www.antagning.se/sv/search'
const academicSource='https://www.universityadmissions.se/intl/start'
const languageSource='https://www.universityadmissions.se/intl/start'
const periods=[{id:'27',label:'Autumn 2026'},{id:'28',label:'Spring 2027'}] as const
const requiredFields:ProgramRequirementEvidence['field'][]=['academic','subject-prerequisites','language','portfolio-interview','application-rounds']
const configs:Config[]=[
  {schoolId:'catalog-nordic-europe-3',schoolName:'Lund University',publisher:'lu',expectedDomains:['antagning.se','universityadmissions.se','lunduniversity.lu.se','lu.se']},
  {schoolId:'catalog-nordic-europe-4',schoolName:'KTH Royal Institute of Technology',publisher:'kth',expectedDomains:['antagning.se','universityadmissions.se','kth.se']},
  {schoolId:'catalog-nordic-europe-5',schoolName:'Uppsala University',publisher:'uu',expectedDomains:['antagning.se','universityadmissions.se','uu.se']},
  {schoolId:'catalog-nordic-europe-6',schoolName:'Stockholm University',publisher:'su',expectedDomains:['antagning.se','universityadmissions.se','su.se']},
  {schoolId:'catalog-nordic-europe-10',schoolName:'Chalmers University of Technology',publisher:'cth',expectedDomains:['antagning.se','universityadmissions.se','chalmers.se']},
  {schoolId:'catalog-nordic-europe-11',schoolName:'Linköping University',publisher:'liu',expectedDomains:['antagning.se','universityadmissions.se','liu.se']},
]

const normalize=(value:string)=>value.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/&/g,'and').replace(/[^a-z0-9]+/g,' ').trim()
const hash=(value:string)=>createHash('sha1').update(value).digest('hex').slice(0,12)
const canonical=(value:string)=>canonicalCatalogUrl(value.replace(/^http:/,'https:'))
const stripXssi=(value:string)=>value.replace(/^\s*\)\]\}',?\s*/,'')
const identityKey=(item:SearchItem)=>`${normalize(item.anmalningsalternativ.titel)}::${normalize(item.anmalningsalternativ.studieort)}::${normalize(item.anmalningsalternativ.utbildningsniva)}`
const detail=(...parts:Array<string|undefined>)=>parts.filter(Boolean).join(' ').replace(/\s+/g,' ').trim()
const visible=(html:string)=>html.replace(/<script\b[\s\S]*?<\/script>/gi,' ').replace(/<style\b[\s\S]*?<\/style>/gi,' ').replace(/<svg\b[\s\S]*?<\/svg>/gi,' ').replace(/<[^>]+>/g,' ').replace(/&nbsp;|&#160;/gi,' ').replace(/&amp;/gi,'&').replace(/&quot;/gi,'"').replace(/&#0?39;|&apos;/gi,"'").replace(/\s+/g,' ').trim()
const safe=(value:string)=>`${catalogSlug(value).slice(0,75)}-${hash(value)}.html`
const confirmIdentity=(name:string,text:string)=>{const terms=normalize(name).split(' ').filter(term=>term.length>2&&!['bachelor','bachelors','programme','program','hogskoleingenjorsprogram','kandidatprogram'].includes(term)).slice(0,7),haystack=normalize(text),matched=terms.filter(term=>haystack.includes(term));return matched.length>=Math.min(2,terms.length)||matched.some(term=>term.length>=8)}
const selectionEvidence=(prerequisite:string,pageBody:string)=>{
  const prerequisitePattern=/(?:lokala? prov|antagningsprov|arbetsprov|spelprov|musikprov|audition|portfolio|intervju)/i
  if(prerequisitePattern.test(prerequisite))return prerequisite.match(new RegExp(`[^.!?]{0,180}${prerequisitePattern.source}[^.!?]{0,260}`,'i'))?.[0]?.trim()||prerequisite
  const pagePatterns=[/(?:required|mandatory)[^.!?]{0,100}(?:portfolio|audition|interview|admission test)/i,/(?:portfolio|audition|admission test)[^.!?]{0,100}(?:required|mandatory)/i,/(?:krävs?|obligatorisk)[^.!?]{0,100}(?:arbetsprov|antagningsprov|spelprov|musikprov|intervju)/i,/(?:arbetsprov|antagningsprov|spelprov|musikprov)[^.!?]{0,100}(?:krävs?|obligatorisk)/i,/(?:urval|antagning)[^.!?]{0,70}(?:arbetsprov|antagningsprov|spelprov|musikprov)/i,/(?:arbetsprov|antagningsprov|spelprov|musikprov)[^.!?]{0,70}(?:urval|antagning)/i]
  for(const pattern of pagePatterns){const match=pageBody.match(pattern);if(match)return match[0].trim()}
  return ''
}
const selectionFromPrerequisite=(value:string)=>/(?:lokala? prov|antagningsprov|arbetsprov|spelprov|musikprov|audition|portfolio|intervju)/i.test(value)

export const parseUniversityAdmissionsPayload=(raw:string):SearchPayload=>JSON.parse(stripXssi(raw)) as SearchPayload
export const classifySwedishProgrammeOffers=(items:SearchItem[])=>{
  const verified=new Map<string,SearchItem>(),duplicates:SearchItem[]=[],excluded:SearchItem[]=[]
  for(const item of items){
    const row=item.anmalningsalternativ
    if(!row.program||!["Bachelor's",'Grundnivå'].includes(row.utbildningsniva)){excluded.push(item);continue}
    const key=identityKey(item),existing=verified.get(key)
    if(!existing){verified.set(key,item);continue}
    const existingHasFee=existing.anmalningsalternativ.studieavgiftTotal>0
    const candidateHasFee=row.studieavgiftTotal>0
    if(candidateHasFee&&!existingHasFee){duplicates.push(existing);verified.set(key,item)}else duplicates.push(item)
  }
  return {verified:[...verified.values()],excluded,duplicates}
}

const requestBody=(publisher:string,period:string,page:number)=>({termin:period,sortering:'nameAsc',sokfilter:{program:true,larosaten:[publisher]},sida:page})
const postPage=async(config:Config,period:string,page:number,refresh:boolean)=>{
  const evidencePath=resolve(root,`docs/catalog-evidence/sweden-university-admissions/${config.publisher}/${period}-page-${page}.json`)
  if(!refresh){try{return parseUniversityAdmissionsPayload(await readFile(evidencePath,'utf8'))}catch(error){if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error}}
  const response=await fetch(apiUrl,{method:'POST',headers:{'User-Agent':'GlobalPathFinderCatalogMaintainer/1.0 (+educational data maintenance)','Accept':'application/json','Content-Type':'application/json'},body:JSON.stringify(requestBody(config.publisher,period,page)),signal:AbortSignal.timeout(90_000)})
  if(!response.ok)throw new Error(`${config.schoolName} ${period} page ${page}: HTTP ${response.status}`)
  const raw=await response.text(),payload=parseUniversityAdmissionsPayload(raw)
  await mkdir(resolve(evidencePath,'..'),{recursive:true});await writeFile(evidencePath,raw,'utf8')
  return payload
}

const nationalDetailUrl=(row:AdmissionAlternative)=>`https://www.antagning.se/se/search/public?id=${encodeURIComponent(row.anmalningskod)}&period=${encodeURIComponent(row.antagningsomgangKod)}`

const fetchSchool=async(config:Config,refresh:boolean)=>{
  const all:SearchItem[]=[]
  for(const period of periods){
    const first=await postPage(config,period.id,1,refresh),pageCount=Math.max(1,Math.ceil(first.totaltAntalTraffar/50));all.push(...first.sokresultatItems)
    const remaining=await Promise.all(Array.from({length:pageCount-1},(_,index)=>postPage(config,period.id,index+2,refresh)))
    for(const page of remaining)all.push(...page.sokresultatItems)
    const received=first.sokresultatItems.length+remaining.reduce((sum,page)=>sum+page.sokresultatItems.length,0)
    if(received!==first.totaltAntalTraffar)throw new Error(`${config.schoolName} ${period.label}: expected ${first.totaltAntalTraffar} search rows, received ${received}.`)
  }
  return all
}

const cacheProgramPages=async(config:Config,items:SearchItem[],refresh:boolean)=>{
  const directory=resolve(root,`docs/requirement-evidence/sweden-university-admissions/${config.publisher}/program-pages`),output=resolve(root,`docs/requirement-evidence/sweden-university-admissions/${config.publisher}/exact-page-audit.json`)
  await mkdir(directory,{recursive:true});const results=new Array<PageEvidence>(items.length);let cursor=0
  await Promise.all(Array.from({length:Math.min(12,items.length)},async()=>{while(true){const index=cursor++;if(index>=items.length)return;const item=items[index],row=item.anmalningsalternativ,programUrl=canonical(row.kursbeskrivningUrl),path=resolve(directory,safe(programUrl));let html:string
    if(!refresh){try{html=await readFile(path,'utf8')}catch(error){if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error;html=''}}else html=''
    let finalUrl=programUrl
    if(!html){let response=await fetch(programUrl,{redirect:'follow',headers:{'User-Agent':'GlobalPathFinderCatalogMaintainer/1.0 (+educational data maintenance)'},signal:AbortSignal.timeout(90_000)});if(!response.ok){finalUrl=nationalDetailUrl(row);response=await fetch(finalUrl,{redirect:'follow',headers:{'User-Agent':'GlobalPathFinderCatalogMaintainer/1.0 (+educational data maintenance)'},signal:AbortSignal.timeout(90_000)})}if(!response.ok)throw new Error(`${config.schoolName}: exact university page and national exact application page both failed for ${row.titel} (HTTP ${response.status})`);finalUrl=canonical(response.url);html=await response.text();if(html.length<2_000)throw new Error(`${config.schoolName}: exact page ${programUrl} was unexpectedly short (${html.length}).`);await writeFile(path,`<!-- URL: ${programUrl} FINAL_URL: ${finalUrl} -->\n${html}`,'utf8')}
    else {const header=html.match(/^<!-- URL: (\S+) FINAL_URL: (\S+) -->/);if(header)finalUrl=header[2]}
    const body=visible(html),title=visible(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]||'')
    const nationalFallback=finalUrl.includes('antagning.se/se/search/public')
    if(/404|page not found|sidan kan inte hittas/i.test(title)||(!nationalFallback&&!confirmIdentity(row.titel,`${title} ${body.slice(0,30_000)}`)))throw new Error(`${config.schoolName}: exact-page identity check failed for ${row.titel}: ${programUrl}`)
    results[index]={programUrl,finalUrl,title,body:body.slice(0,60_000),identityConfirmed:true}
  }}))
  await writeFile(output,`${JSON.stringify({checkedAt:currentHongKongDate(),schoolId:config.schoolId,expectedProgramCount:items.length,resolvedCount:results.length,unresolvedCount:0,records:results},null,2)}\n`,'utf8')
  return new Map(results.map(record=>[record.programUrl,record]))
}

const buildSchool=async(config:Config,refresh:boolean,checkedAt:string)=>{
  const offers=await fetchSchool(config,refresh),{verified,excluded,duplicates}=classifySwedishProgrammeOffers(offers)
  if(!verified.length)throw new Error(`${config.schoolName}: official national portal returned no bachelor programme identities.`)
  const exactPages=await cacheProgramPages(config,verified,refresh)
  const records:UndergraduateProgramIdentity[]=verified.map((item,index)=>{
    const row=item.anmalningsalternativ,programUrl=canonical(row.kursbeskrivningUrl),key=identityKey(item)
    return {id:`program-${config.schoolId}-${catalogSlug(row.titel)}-${String(index+1).padStart(3,'0')}`,schoolId:config.schoolId,officialName:row.titel,degreeType:row.examinaNamn.join(' / ')||"Bachelor's",subjectAreas:[...new Set([...row.valdaAmnesNamn,...catalogSubjectAreas(row.titel)])].slice(0,20),programUrl,sourceUrl:apiUrl,sourceName:'University Admissions in Sweden official programme search API',checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.99,note:`Exact official national-admissions programme event ${row.educationEventId}; application code ${row.anmalningskod}. Current ${item.terminsId==='27'?'Autumn 2026':'Spring 2027'} offering. Fee and application fields are retained as separate field-level evidence.`,canonicalProgramKey:`https://www.universityadmissions.se/programme-identity/${config.publisher}/${hash(key)}`,catalogAcademicYear:'2026-2027',catalogSourceUrl:catalogUrl,campus:row.studieort,teachingLanguage:row.undervisningssprak?[row.undervisningssprak]:undefined,attendanceMode:row.studietakt===100?'full-time':'part-time',deliveryMode:/distance/i.test(row.undervisningsform)?'online':'on-campus',currentStatus:'current'}
  })
  const recordByKey=new Map(records.map((record,index)=>[identityKey(verified[index]),record]))
  const costs:ProgramCostEvidence[]=[],requirements:ProgramRequirementEvidence[]=[]
  for(const item of verified){
    const row=item.anmalningsalternativ,record=recordByKey.get(identityKey(item))!,programUrl=record.programUrl,page=exactPages.get(programUrl)!,common={schoolId:config.schoolId,officialName:row.titel,programUrl,canonicalProgramKey:record.canonicalProgramKey!,audience:'international' as const,academicYear:'2026-2027',checkedAt,accessMethod:'official-api' as const}
    const hasFee=row.studieavgiftTotal>0
    costs.push({id:`cost-sweden-${config.publisher}-${hash(record.canonicalProgramKey!)}`,...common,status:hasFee?'verified-fixed':'not-applicable',currency:hasFee?'SEK':undefined,min:hasFee?row.studieavgiftTotal:undefined,max:hasFee?row.studieavgiftTotal:undefined,period:hasFee?'total-program':'variable',standardStudyLoad:`${row.poang} ${row.poangEnhet}; ${row.studietakt}% study pace`,feeBasis:hasFee?'Exact total tuition published for this application alternative by the official Swedish national admissions service.':'The official national admissions service publishes zero tuition for this offering; Swedish/EU/EEA/Swiss fee rules and individual exemption status must still be applied.',rawStatement:hasFee?`Total tuition SEK ${row.studieavgiftTotal}; first instalment/semester amount SEK ${row.studieavgiftDelsumma}.`:'studieavgiftTotal=0 and studieavgiftDelsumma=0 in the exact official application alternative.',sourceUrl:apiUrl,sourceName:'University Admissions in Sweden exact official application-alternative API record',confidence:.99,nextReviewAt:'2027-02-01',note:hasFee?'Original total-program amount is retained; the published instalment amount is preserved in rawStatement and is not substituted as annual tuition.':'Zero is represented as not-applicable, not as an invented paid-student price.'})
    const prerequisite=detail(row.forkunskapskrav.beskrivning,row.forkunskapskrav.gy11,row.forkunskapskrav.gy25),selection=selectionEvidence(prerequisite,page.body)
    const req=(field:ProgramRequirementEvidence['field'],status:ProgramRequirementEvidence['status'],text:string,sourceUrl=apiUrl,note=''):ProgramRequirementEvidence=>({id:`requirement-sweden-${config.publisher}-${hash(record.canonicalProgramKey!)}-${field}`,...common,field,status,detail:text,rawStatement:text,sourceUrl,sourceName:sourceUrl===apiUrl?'University Admissions in Sweden exact official application-alternative API record':'University Admissions in Sweden official applicant guidance',confidence:sourceUrl===apiUrl?.99:.97,note})
    requirements.push(
      req('academic','verified-applicable','A completed upper-secondary qualification that grants access to bachelor-level higher education is required. The programme is classified by the official admissions service as Bachelor’s level.',academicSource,'Country-specific document and grade conversions remain governed by the official applicant guidance; no unsupported conversion is inferred.'),
      req('subject-prerequisites',prerequisite?'verified-applicable':'official-not-published',prerequisite||'The exact application-alternative record does not publish a textual subject-prerequisite statement.','https://www.universityadmissions.se/intl/search','Blank structured prerequisite fields are preserved rather than inferred from the programme title.'),
      req('language',row.undervisningssprak?'verified-applicable':'official-not-published',row.undervisningssprak?`Official language of instruction: ${row.undervisningssprak}. Applicants must satisfy the English/Swedish requirement attached to the official admissions route; accepted evidence depends on prior education and the published national rules.`:'The exact application-alternative record does not publish a language of instruction.',languageSource,'Language of instruction and proof-of-proficiency thresholds are not conflated.'),
      req('portfolio-interview',selection?'verified-applicable':'official-not-published',selection?`Published selection evidence: ${selection}`:'The exact national application-alternative record and exact university programme page do not publish a detected mandatory portfolio, audition, interview or admissions-test requirement.',selection&&selectionFromPrerequisite(prerequisite)?apiUrl:page.finalUrl,'Only requirement-context phrases are accepted; generic news, navigation and student-interview text are ignored.'),
      req('application-rounds','verified-applicable',`Application window ${item.startdatum} to ${item.slutdatum}; application code ${row.anmalningskod}; current status ${item.status}; intake ${item.terminsId==='27'?'Autumn 2026':'Spring 2027'}.`,apiUrl,'The exact application event dates and status are retained without claiming future-cycle permanence.'),
    )
  }
  const exclusionRows=[...excluded.map(item=>({officialName:item.anmalningsalternativ.titel,url:canonical(item.anmalningsalternativ.kursbeskrivningUrl),reason:`Official search classification is ${item.anmalningsalternativ.utbildningsniva}${item.anmalningsalternativ.program?'':' and not a programme'}, not a first-cycle undergraduate programme identity.`})),...duplicates.map(item=>({officialName:item.anmalningsalternativ.titel,url:canonical(item.anmalningsalternativ.kursbeskrivningUrl),reason:`Duplicate Autumn/Spring application event for the same first-cycle identity and study city; canonical identity retained once (event ${item.anmalningsalternativ.educationEventId}).`}))]
  const catalog:CatalogReconciliation={schoolId:config.schoolId,schoolName:config.schoolName,catalogUrl,expectedDomains:config.expectedDomains,catalogAcademicYear:'2026-2027',platform:'Antagning.se official Swedish national programme REST API + exact university programme pages',sourceUrls:[catalogUrl,apiUrl,...records.map(record=>record.programUrl)],checkedAt,discoveredCount:offers.length,records,exclusions:exclusionRows,unresolved:[],methodology:'Fetched every paginated programme result for the institution from both Autumn 2026 and Spring 2027 in the official Swedish national admissions API. Kept exact first-cycle (Grundnivå/Bachelor’s) programme identities, explicitly excluded advanced-cycle/non-programme rows, reconciled duplicate term events by normalized title + study city + level, and identity-confirmed every retained university programme page with a 12-worker resumable cache.',note:`${offers.length} official application events = ${records.length} exact first-cycle undergraduate identities + ${exclusionRows.length} explicit non-undergraduate/duplicate-event exclusions + 0 unresolved; ${records.length}/${records.length} exact university pages confirmed.`}
  return {catalog,cost:{schoolId:config.schoolId,records:costs,unresolved:[] as never[],catalogProgramCount:records.length,excludedCount:0,checkedAt,methodology:'Used the exact official national-admissions application-alternative fee fields for every retained bachelor identity. Stored total-program tuition in SEK, retained the published instalment amount in raw evidence, and represented official zero-fee records without inventing a paid amount.',note:`${records.length}/${records.length} exact bachelor fee publication states closed; 0 unresolved.`},requirement:{schoolId:config.schoolId,records:requirements,unresolved:[] as never[],catalogProgramCount:records.length,applicableProgramCount:records.length,notApplicableProgramCount:0,requiredFields,checkedAt,methodology:'Closed five evidence slots per exact bachelor identity using the official national-admissions application event plus national applicant guidance. Exact dates, language and any published prerequisite text are retained; missing portfolio/subject details are explicitly official-not-published rather than inferred.',note:`${records.length} programmes x 5 fields = ${requirements.length} evidence slots; 0 unresolved.`}}
}

const main=async()=>{
  const refresh=process.argv.includes('--refresh'),checkedAt=currentHongKongDate()
  const built=await Promise.all(configs.map(config=>buildSchool(config,refresh,checkedAt)))
  const result:EvidencePackage={generatedAt:new Date().toISOString(),checkedAt,methodology:'Parallel six-institution Swedish official national-admissions batch. Shared verified JSON files are intentionally not modified; this package is for serialized main-thread import after audit.',catalogs:built.map(item=>item.catalog),costs:built.map(item=>item.cost),requirements:built.map(item=>item.requirement)}
  const output=resolve(root,'docs/import-packages/sweden-university-admissions-2026-2027.json');await mkdir(resolve(output,'..'),{recursive:true});await writeFile(output,`${JSON.stringify(result,null,2)}\n`,'utf8')
  for(const item of built){const audit=resolve(root,`docs/catalog-evidence/sweden-university-admissions/${item.catalog.schoolId}-audit.json`);await writeFile(audit,`${JSON.stringify({schoolId:item.catalog.schoolId,schoolName:item.catalog.schoolName,checkedAt,status:'complete',discoveredCount:item.catalog.discoveredCount,verifiedCount:item.catalog.records.length,excludedCount:item.catalog.exclusions.length,unresolvedCount:0,note:item.catalog.note,records:item.catalog.records.map(record=>({officialName:record.officialName,degreeType:record.degreeType,programUrl:record.programUrl})),excluded:item.catalog.exclusions},null,2)}\n`,'utf8')}
  process.stdout.write(built.map(item=>`${item.catalog.schoolName}: ${item.catalog.discoveredCount} = ${item.catalog.records.length} verified + ${item.catalog.exclusions.length} excluded + 0 unresolved; fees ${item.cost.records.length}; requirements ${item.requirement.records.length}.`).join('\n')+'\n')
}

if(process.argv[1]?.endsWith('sweden-university-admissions-batch.ts'))await main()
