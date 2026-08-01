import { createProfile, reportReadiness, updateProfileField } from '../src/services/profile'
import type { ConversationMessage, ProfileField } from '../src/types'
import { writeFile } from 'node:fs/promises'

const targets=await fetch('http://127.0.0.1:9333/json/list').then(response=>response.json()) as Array<{url:string;webSocketDebuggerUrl:string}>
const target=targets.find(item=>item.url==='http://127.0.0.1:5173/'||/\/dist\/index\.html$/.test(decodeURI(item.url)))
if(!target)throw new Error('PathFinder browser tab not found')

let profile=createProfile()
const values:Partial<Record<ProfileField,unknown>>={
  grade:'Grade 9',entryYear:2030,curriculum:'IB',academicScore:'89–92 / 100',academicTrend:'stable-high',
  subjects:['math','bio','humanities'],courseRigor:['advanced-science','research-writing'],subjectPerformance:'all-strong',
  subjectResults:[
    {subject:'Biology',result:'93',scale:'100',term:'current',status:'official',rawEvidence:'Biology 93',confidence:.95},
    {subject:'Chemistry',result:'91',scale:'100',term:'current',status:'official',rawEvidence:'Chemistry 91',confidence:.95},
    {subject:'Mathematics',result:'90',scale:'100',term:'current',status:'official',rawEvidence:'Mathematics 90',confidence:.95},
    {subject:'English',result:'88',scale:'100',term:'current',status:'official',rawEvidence:'English 88',confidence:.95},
  ],assessmentConfidence:'official',academicEvidence:['transcript','subject-report','teacher-comment'],
  teacherAssessment:'Biology and chemistry teachers note careful laboratory work, fast conceptual understanding and reliable teamwork.',
  counselorAssessment:'Strong early academic base; dentistry fit should be validated through sustained science performance, service and clinical observation.',
  englishTest:{name:'English test',estimated:true},englishDetails:'academic-writing',standardizedTests:[{name:'SAT',estimated:true}],testPlan:'preparing',
  highlights:['sport','competition','leadership'],activityEvidence:[
    {id:'rowing',type:'sport',officialName:'School rowing team',scope:'school',duration:'2 years',result:'inter-school coxed four finalist',outputs:['training-log'],subjectTags:[],rawEvidence:'School rowing team for two years; inter-school coxed four finalist.',confidence:.88},
    {id:'fencing',type:'sport',officialName:'Youth fencing training',scope:'regional',duration:'3 years',result:'Hong Kong youth regional competition',outputs:['competition-record'],subjectTags:[],rawEvidence:'Fencing for three years; Hong Kong youth regional competition.',confidence:.88},
  ],activityDetails:'coach-records-and-reflection',
  nextCurriculum:'IB',nextYearCourseOptions:['ib-biology-hl','ib-chemistry-hl','math-aa-hl'],nextYearCourseEvidence:'Biology 93, Chemistry 91 and Mathematics 90; teachers support Biology and Chemistry HL.',courseWorkloadPreference:'protect-prerequisites',
  activityCapacity:'three-five',activityAccess:['school-mentor','local-partner','team-access'],evidenceDocuments:[],
  residency:'eastasia',residencyStatus:'hk-resident',budget:{amount:800000,currency:'CNY',period:'year',includesLiving:true},budgetScope:'all-in',budgetFlexibility:'ten',fundingPlan:['family'],scholarshipNeed:'bonus',
  postStudyGoal:'work',priorities:['majorfit','reputation','employment'],priorityTradeoffs:'fit',majorStatus:'clear',majorInterests:['lifescience'],
  proposedMajors:['Dentistry / Dental Surgery'],careerInterests:['health'],majorConstraints:['licensing'],workStyle:'people',skillComfort:['lab','writing','presentation','team'],learningStyle:['project','small'],learningConstraints:['exam-heavy'],
  environment:['metro','college','diverse'],countries:['United States','United Kingdom','Japan','Hong Kong'],countryReasons:['academic','brand','employment'],
  excludedCountries:['Canada','Australia','Singapore','Europe'],locationConstraints:['safety','international-support'],schoolPreferences:['research','small','career'],targetInstitutions:['none'],
  riskLevel:'balanced',alternatePathways:['gap'],timeline:'starting',applicationReadiness:['transcript','activities'],decisionConcerns:['outcome','cost','major','freshness'],
}
for(const [field,value] of Object.entries(values))profile=updateProfileField(profile,field as ProfileField,value as never,'confirmed',{source:'choice',confidence:.95,rawEvidence:String(value)})
const readiness=reportReadiness(profile)
if(!readiness.ready)throw new Error(`Regression fixture is not report-ready: ${JSON.stringify(readiness)}`)

const socket=new WebSocket(target.webSocketDebuggerUrl)
let sequence=0
const pending=new Map<number,(value:unknown)=>void>()
const exceptions:string[]=[]
const failedRequests:string[]=[]
socket.onmessage=event=>{
  const message=JSON.parse(String(event.data))
  if(message.id&&pending.has(message.id)){pending.get(message.id)!(message);pending.delete(message.id);return}
  if(message.method==='Runtime.exceptionThrown')exceptions.push(message.params?.exceptionDetails?.exception?.description||message.params?.exceptionDetails?.text||'unknown exception')
  if(message.method==='Network.loadingFailed')failedRequests.push(`${message.params?.errorText||'failed'} ${message.params?.requestId||''}`)
}
await new Promise<void>((resolve,reject)=>{socket.onopen=()=>resolve();socket.onerror=()=>reject(new Error('CDP connection failed'))})
const call=<T=unknown>(method:string,params:Record<string,unknown>={})=>new Promise<T>((resolve,reject)=>{
  const id=++sequence
  pending.set(id,(raw:unknown)=>{const message=raw as {result?:T;error?:unknown};if(message.error)reject(new Error(JSON.stringify(message.error)));else resolve(message.result as T)})
  socket.send(JSON.stringify({id,method,params}))
})
const evaluate=async<T=unknown>(expression:string)=>{
  const result=await call<{result:{value:T;description?:string};exceptionDetails?:unknown}>('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true})
  if(result.exceptionDetails)throw new Error(JSON.stringify(result.exceptionDetails))
  return result.result.value
}
const wait=(milliseconds:number)=>new Promise(resolve=>setTimeout(resolve,milliseconds))
await call('Runtime.enable');await call('Network.enable');await call('Page.enable')
await call('Network.clearBrowserCache')
const messages:ConversationMessage[]=[{id:crypto.randomUUID(),role:'agent',text:'Profile fixture ready.',createdAt:new Date().toISOString()}]
await evaluate(`(()=>{localStorage.removeItem('pathfinder.session.v2');localStorage.setItem('pathfinder.session.v2',${JSON.stringify(JSON.stringify({profile,messages,currentQuestionId:null}))});location.reload();return true})()`)
await wait(1200)
await evaluate(`(()=>{const button=[...document.querySelectorAll('button')].find(item=>item.textContent?.trim()==='继续上次规划');button?.click();return Boolean(button)})()`)
await wait(250)
const clicked=await evaluate(`(()=>{const button=[...document.querySelectorAll('button')].find(item=>item.textContent?.trim()==='生成策略报告');button?.click();return Boolean(button)})()`)
if(!clicked)throw new Error('Generate report button not found')

const started=Date.now()
let state:{ready:boolean;failed:boolean;text:string;url:string}|undefined
while(Date.now()-started<90_000){
  await wait(350)
  state=await evaluate(`(()=>{const text=document.body.innerText;return {ready:/完整规划报告|策略总览|多国联申策略/.test(text)&&!/正在整理判断/.test(text),failed:text.includes('报告暂时未能生成'),text:text.slice(0,5000),url:location.href}})()`)
  if(state.ready||state.failed)break
}
const body=await evaluate<string>('document.body.innerText')
const countryMentions=Object.fromEntries(['美国','英国','日本','中国香港','澳大利亚'].map(country=>[country,body.includes(country)]))
const tierCounts=Object.fromEntries(['高选择性探索','优先核验','路径保护'].map(label=>[label,Number(body.match(new RegExp(`${label}\\s+(\\d+)`))?.[1]||0)]))
const tierTotal=Object.values(tierCounts).reduce((sum,count)=>sum+count,0)
const hasPreliminaryBoundary=/正式比较\s+\d+\s+·\s+初步分层\s+\d+\s+·\s+暂不分类\s+\d+/.test(body)
if(!state?.ready||state.failed)throw new Error('Report did not render successfully')
if(tierTotal===0)throw new Error(`Preliminary portfolio remained zero-zero-zero: ${JSON.stringify(tierCounts)}`)
if(!hasPreliminaryBoundary)throw new Error('Formal, preliminary and unclassified evidence boundary is missing')
await evaluate(`(()=>{document.querySelector('#portfolio')?.scrollIntoView({block:'start'});return true})()`)
await wait(250)
const screenshot=await call<{data:string}>('Page.captureScreenshot',{format:'png',captureBeyondViewport:false})
const screenshotUrl=new URL('../tmp/report-portfolio-regression.png',import.meta.url)
await writeFile(screenshotUrl,Buffer.from(screenshot.data,'base64'))
console.log(JSON.stringify({clicked,elapsedMs:Date.now()-started,state:{ready:state?.ready,failed:state?.failed,url:state?.url},exceptions,failedRequestCount:failedRequests.length,failedRequests:failedRequests.slice(0,10),countryMentions,hasDentistry:/Dentistry|Dental|BDS|DDS|DMD|牙医|牙科/.test(body),tierCounts,tierTotal,hasPreliminaryBoundary,screenshot:screenshotUrl.pathname,bodyStart:body.slice(0,1400)},null,2))
socket.close()
