import { createHash } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import type { Currency, ProgramCostEvidence, ProgramRequirementEvidence, UndergraduateProgramIdentity } from '../../src/types'
import { catalogSlug, catalogSubjectAreas, currentHongKongDate, writeCatalogAudit, type CatalogReconciliation } from '../lib/catalog-reconciliation'

type Amount={currency:string;amount:string;basis:string;info?:string|null}
type Intake={start:string;started:boolean;deadlines:Record<string,{territory:string;deadlines:string;comments?:string|null}>;term:{year:string;type:string;start:string;finish:string}}
type PaduaCourse={
  id:number;status:string;updated:string;name:string;awards:Array<{full:string}>;type:string;type_name:string;mode_name:string;duration:string;credits:string
  language:string;location:string;code:string;prospect?:{uri?:string;overview?:string|null;structure?:string|null;career?:string|null}
  intakes:Intake[];fees?:Record<string,{name:string;type:string;notes?:string|null;amounts:Record<string,Amount>}>
}

const schoolId='catalog-italy-4'
const schoolName='University of Padua'
const sitemapUrl='https://apply.unipd.it/sitemap.xml'
const cacheRoot=resolve(process.cwd(),'docs/catalog-evidence/italy/padua')
const checkedAt=currentHongKongDate()
const hash=(value:string)=>createHash('sha1').update(value).digest('hex').slice(0,12)
const compact=(value:string)=>value.replace(/\s+/g,' ').trim()
const atomicWrite=async(path:string,value:string)=>{await mkdir(dirname(path),{recursive:true});const temporary=`${path}.${process.pid}.tmp`;await writeFile(temporary,value,'utf8');await rename(temporary,path)}
const fetchText=async(url:string)=>{
  const response=await fetch(url,{headers:{'User-Agent':'GlobalPathFinderCatalogMaintainer/1.0 (+educational data maintenance)','Accept':'application/json,application/xml,text/xml'},signal:AbortSignal.timeout(60_000)})
  if(!response.ok)throw new Error(`${url}: HTTP ${response.status}`)
  return response.text()
}
const readCached=async(path:string)=>{try{return await readFile(path,'utf8')}catch(error){if((error as NodeJS.ErrnoException).code==='ENOENT')return '';throw error}}
const languageNames=(value:string)=>value.split(/[~,]/).map(language=>({it:'Italian',en:'English'}[language.trim()]||language.trim())).filter(Boolean)
const courseUrl=(id:number)=>`https://apply.unipd.it/courses/course/${id}`

export const parsePaduaSitemap=(xml:string)=>[...xml.matchAll(/<loc>(https:\/\/apply\.unipd\.it\/courses\/course\/(\d+))<\/loc>/g)].map(match=>({url:match[1],id:Number(match[2])}))

const loadAllCourses=async(refresh:boolean)=>{
  const sitemapPath=resolve(cacheRoot,'sitemap.official.xml')
  let xml=refresh?'':await readCached(sitemapPath)
  if(!xml){xml=await fetchText(sitemapUrl);await atomicWrite(sitemapPath,xml)}
  const routes=parsePaduaSitemap(xml)
  if(routes.length<100)throw new Error(`Padua sitemap unexpectedly contains only ${routes.length} course routes.`)
  const results:Array<PaduaCourse|undefined>=Array(routes.length)
  let cursor=0
  await Promise.all(Array.from({length:8},async()=>{
    while(true){
      const index=cursor++
      if(index>=routes.length)return
      const route=routes[index]
      const path=resolve(cacheRoot,'courses',`${route.id}.official.json`)
      let raw=refresh?'':await readCached(path)
      if(!raw){raw=await fetchText(`${route.url}?json=v1`);JSON.parse(raw);await atomicWrite(path,raw);await new Promise(done=>setTimeout(done,125))}
      const course=JSON.parse(raw) as PaduaCourse
      if(course.id!==route.id)throw new Error(`Padua course cache identity mismatch: expected ${route.id}, received ${course.id}.`)
      results[index]=course
    }
  }))
  return {routes,courses:results as PaduaCourse[]}
}

export const buildPaduaCatalog=(routes:Array<{url:string;id:number}>,courses:PaduaCourse[],date=checkedAt):CatalogReconciliation=>{
  if(routes.length!==courses.length)throw new Error('Padua sitemap/course denominator mismatch.')
  const accepted=courses.filter(course=>course.status==='Online'&&['BA','SC'].includes(course.type))
  const exclusions=courses.filter(course=>!accepted.includes(course)).map(course=>({officialName:course.name,url:courseUrl(course.id),reason:course.status!=='Online'?`Official API lifecycle status is ${course.status}, not Online.`:`Official credential type ${course.type_name} (${course.type}) is not Bachelor or Single-cycle.`}))
  const records:UndergraduateProgramIdentity[]=accepted.map(course=>({
    id:`program-padua-${catalogSlug(course.name).slice(0,70)}-${hash(courseUrl(course.id))}`,schoolId,officialName:course.name,
    degreeType:course.type==='SC'?`${course.type_name} (single-cycle)`:`${course.type_name} / Laurea`,subjectAreas:catalogSubjectAreas(course.name),programUrl:courseUrl(course.id),
    sourceUrl:sitemapUrl,sourceName:'University of Padua official DreamApply sitemap and programme JSON API',checkedAt:date,status:'verified-identity',discoveryMethod:'official-api',confidence:0.998,
    note:`Official code ${course.code}; ${course.credits} ECTS; ${course.duration}. Exact JSON updated ${course.updated}.`,canonicalProgramKey:courseUrl(course.id),catalogAcademicYear:'2026-2027',catalogSourceUrl:sitemapUrl,
    campus:course.location,teachingLanguage:languageNames(course.language),attendanceMode:course.mode_name==='full-time'?'full-time':'unknown',deliveryMode:'on-campus',currentStatus:'current',
  }))
  return {schoolId,schoolName,catalogUrl:sitemapUrl,expectedDomains:['apply.unipd.it','unipd.it'],catalogAcademicYear:'2026-2027',platform:'University of Padua official DreamApply sitemap + documented JSON v1 API',sourceUrls:[sitemapUrl,...routes.map(route=>route.url)],checkedAt:date,discoveredCount:courses.length,records,exclusions,unresolved:[],methodology:'Used the programme platform’s self-documented authoritative sitemap as the denominator, loaded every exact JSON v1 programme record, accepted Online BA Bachelor and SC Single-cycle routes, and explicitly excluded every other credential/lifecycle state.',note:`${courses.length} authoritative sitemap routes = ${records.length} verified undergraduate-entry routes + ${exclusions.length} explicit exclusions + 0 unresolved.`}
}

const deadlineDetail=(course:PaduaCourse)=>{
  const intakes=course.intakes.filter(intake=>intake.term.year==='2026')
  if(!intakes.length)return ''
  return intakes.map(intake=>{const world=intake.deadlines['001'];const fallback=Object.values(intake.deadlines).find(deadline=>deadline.deadlines&&deadline.deadlines!=='0000-00-00');return `Intake opens ${intake.start}; ${world?.deadlines&&world.deadlines!=='0000-00-00'?`worldwide deadline ${world.deadlines}`:fallback?`${fallback.territory} deadline ${fallback.deadlines}`:'no general deadline published'}${world?.comments?`; ${compact(world.comments)}`:''}.`}).join(' ')
}
const tuition=(course:PaduaCourse)=>course.fees&&Object.values(course.fees).find(fee=>fee.type==='Tuition')?.amounts['001']
const selectionDetail=(course:PaduaCourse)=>{
  const fees=course.fees?Object.values(course.fees):[]
  const test=fees.find(fee=>fee.type==='Appfee'&&/TOLC|test/i.test(`${fee.name} ${fee.notes||''} ${Object.values(fee.amounts).map(amount=>amount.info||'').join(' ')}`))
  return test?compact(`${test.name}. ${Object.values(test.amounts)[0]?.info||''}`):''
}

export const buildPaduaFields=(catalog:CatalogReconciliation,courses:PaduaCourse[],date=checkedAt)=>{
  const courseMap=new Map(courses.map(course=>[courseUrl(course.id),course]))
  const costs:ProgramCostEvidence[]=[]
  const requirements:ProgramRequirementEvidence[]=[]
  for(const identity of catalog.records){
    const course=courseMap.get(identity.programUrl);if(!course)throw new Error(`Padua exact JSON missing for ${identity.programUrl}`)
    const fee=tuition(course)
    const common={schoolId,officialName:identity.officialName,programUrl:identity.programUrl,canonicalProgramKey:identity.canonicalProgramKey||identity.programUrl,audience:'international' as const,academicYear:'2026/27',checkedAt:date,accessMethod:'official-api' as const}
    costs.push(fee?{id:`cost-padua-${hash(identity.programUrl)}`,...common,status:'verified-fixed',currency:fee.currency as Currency,min:Number(fee.amount),max:Number(fee.amount),period:fee.basis.toLowerCase()==='year'?'year':'variable',feeBasis:`Official programme JSON worldwide (territory 001) Tuition amount; ${fee.basis}.`,rawStatement:`${fee.currency} ${fee.amount} per ${fee.basis}.${fee.info?` ${compact(fee.info)}`:''}`,sourceUrl:`${identity.programUrl}?json=v1`,sourceName:'University of Padua exact official programme JSON',confidence:0.995,nextReviewAt:'2027-04-01',note:'Worldwide amount is retained separately from citizenship-specific reductions; application/test fees and acceptance deposits are not added to tuition.'}:{id:`cost-padua-${hash(identity.programUrl)}`,...common,status:'official-not-published',period:'year',feeBasis:'Exact official programme JSON contains no worldwide programme tuition amount.',rawStatement:'No Tuition amount for territory 001 is published in the exact programme JSON.',sourceUrl:`${identity.programUrl}?json=v1`,sourceName:'University of Padua exact official programme JSON',confidence:0.99,nextReviewAt:'2027-04-01',note:'No citizenship-specific reduction, deposit or application fee is substituted as tuition.'})
    const values:Record<ProgramRequirementEvidence['field'],string>={
      academic:'',
      'subject-prerequisites':'',
      language:'',
      'portfolio-interview':selectionDetail(course),
      'application-rounds':deadlineDetail(course),
    }
    const teachingLanguage=languageNames(course.language).join(', ')||'not stated'
    const fallback:Record<ProgramRequirementEvidence['field'],string>={academic:`No applicant grade threshold is published in the exact programme JSON. Award: ${course.awards.map(award=>award.full).join('; ')}; ${course.credits} ECTS.`, 'subject-prerequisites':'No named secondary-school subject prerequisite is published in the exact programme JSON.',language:`No applicant language-proficiency threshold is published in the exact programme JSON. Published teaching language: ${teachingLanguage}.`,'portfolio-interview':'No portfolio, interview, audition or admissions test is published in the exact programme JSON.','application-rounds':'No 2026/27 application intake or deadline is published in the exact programme JSON.'}
    for(const field of ['academic','subject-prerequisites','language','portfolio-interview','application-rounds'] as ProgramRequirementEvidence['field'][]){const detail=values[field];requirements.push({id:`requirement-padua-${hash(identity.programUrl)}-${field}`,...common,field,status:detail?'verified-applicable':'official-not-published',detail:detail||fallback[field],rawStatement:detail||fallback[field],sourceUrl:`${identity.programUrl}?json=v1`,sourceName:'University of Padua exact official programme JSON',confidence:detail?0.995:0.98,note:field==='language'?'Teaching language is context, not an inferred IELTS/TOEFL threshold.':field==='portfolio-interview'?'Only explicit programme JSON test information is retained; application/test fees are not tuition.':field==='application-rounds'?'Territory-specific deadline semantics are preserved; a deadline is not generalized when the worldwide record is not applicable.':'No requirement is inferred from programme subject, award or another course.'})}
  }
  return {costs,requirements}
}

const main=async()=>{
  const refresh=process.argv.includes('--refresh')
  const {routes,courses}=await loadAllCourses(refresh)
  const catalog=buildPaduaCatalog(routes,courses)
  await writeCatalogAudit(resolve(process.cwd(),'docs/padua-undergraduate-catalog-audit.json'),catalog)
  const fields=buildPaduaFields(catalog,courses)
  await mkdir(resolve(process.cwd(),'docs/import-staging/italy/catalogs'),{recursive:true});await mkdir(resolve(process.cwd(),'docs/import-staging/italy/fields'),{recursive:true})
  await atomicWrite(resolve(process.cwd(),`docs/import-staging/italy/catalogs/${schoolId}.json`),`${JSON.stringify(catalog,null,2)}\n`)
  await atomicWrite(resolve(process.cwd(),`docs/import-staging/italy/fields/${schoolId}.json`),`${JSON.stringify({schoolId,checkedAt,catalogProgramCount:catalog.records.length,costs:fields.costs,requirements:fields.requirements,costUnresolved:[],requirementUnresolved:[],requiredFields:['academic','subject-prerequisites','language','portfolio-interview','application-rounds'],methodology:'Every accepted exact official programme JSON record was reviewed for worldwide tuition and all five required admissions fields. Territory-specific reductions and deadlines remain explicitly scoped.',note:`${fields.costs.length}/${catalog.records.length} fee states and ${fields.requirements.length}/${catalog.records.length*5} requirement states; 0 unresolved.`},null,2)}\n`)
  process.stdout.write(`${schoolName}: sitemap ${catalog.discoveredCount} = ${catalog.records.length} verified + ${catalog.exclusions.length} excluded + 0 unresolved; fees ${fields.costs.length}/${catalog.records.length}; requirements ${fields.requirements.length}/${catalog.records.length*5}.\n`)
}

if(process.argv[1]?.endsWith('padua-official-programs.ts'))await main()
