import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import type { ConversationMessage, Currency, InterviewQuestion, LocalEvidenceDocument, PlanningReport, ProfileField, Settings, StudentProfile } from './types'
import { Welcome } from './features/onboarding/Welcome'
import { Workspace } from './features/workspace/Workspace'
import { FullReport } from './features/report/ReportCanvas'
import { verifiedProgramsForDestination } from './features/report/reportPortfolio'
import { Modal } from './components/ui'
import { questions, localize } from './data/questions'
import { LocalPlanningEngine } from './services/engine'
import { createProfile, hydrateProfile, reportReadiness, updateProfileField } from './services/profile'
import { clarificationQuestionFor, parseAnswer, parseSupportingEvidence, recognitionSummary } from './services/parser'
import { convertMoney, loadRates, refreshRates } from './services/exchange'
import { refreshProgramsForReport } from './services/programRefresh'
import { applyValidatedModelIntent, interpretWithModel, validatedModelEvidence } from './services/modelChat'
import { storage } from './services/storage'
import { text } from './i18n'
import { loadEvidenceForSchools } from './data/evidenceStore'
import { evidenceSchoolIdsForProfile } from './data/programSearch'

type View='welcome'|'workspace'|'report'|'schools'|'history'|'settings'
const SchoolExplorer=lazy(()=>import('./features/schools/SchoolExplorer').then(module=>({default:module.SchoolExplorer})))
const HistoryView=lazy(()=>import('./features/history/HistoryView').then(module=>({default:module.HistoryView})))
const SettingsView=lazy(()=>import('./features/settings/SettingsView').then(module=>({default:module.SettingsView})))
const ViewFallback=({locale}:{locale:Settings['locale']})=> <div className="grid min-h-screen place-items-center bg-canvas text-sm text-muted">{locale==='en'?'Loading…':locale==='zh-TW'?'載入中…':'加载中…'}</div>
const defaults:Settings={locale:'zh-CN',theme:'system',currency:'CNY',provider:'local',providerEndpoint:'https://api.openai.com/v1',providerKey:'',providerModel:'gpt-4.1-mini'}
const engine=new LocalPlanningEngine()
const message=(role:'agent'|'student',value:string,questionId?:string):ConversationMessage=>({id:crypto.randomUUID(),role,text:value,createdAt:new Date().toISOString(),questionId})
const budgetPresentation=(question:InterviewQuestion|null,locale:string,currency:Currency,rates:ReturnType<typeof loadRates>):InterviewQuestion|null=>{
  if(!question||question.field!=='budget')return question
  const boundaries=[200000,400000,600000].map(amount=>Math.round(convertMoney(amount,'CNY',currency,rates)/1000)*1000)
  const amounts=[Math.round(boundaries[0]*.75),Math.round((boundaries[0]+boundaries[1])/2),Math.round((boundaries[1]+boundaries[2])/2),Math.round(boundaries[2]*1.2)]
  const formatter=new Intl.NumberFormat(locale,{style:'currency',currency,maximumFractionDigits:0})
  const labels=locale==='en'?[`Below ${formatter.format(boundaries[0])}`,`${formatter.format(boundaries[0])}–${formatter.format(boundaries[1])}`,`${formatter.format(boundaries[1])}–${formatter.format(boundaries[2])}`,`${formatter.format(boundaries[2])}+`]:locale==='zh-TW'?[`低於 ${formatter.format(boundaries[0])}`,`${formatter.format(boundaries[0])}–${formatter.format(boundaries[1])}`,`${formatter.format(boundaries[1])}–${formatter.format(boundaries[2])}`,`${formatter.format(boundaries[2])} 以上`]:[`低于 ${formatter.format(boundaries[0])}`,`${formatter.format(boundaries[0])}–${formatter.format(boundaries[1])}`,`${formatter.format(boundaries[1])}–${formatter.format(boundaries[2])}`,`${formatter.format(boundaries[2])} 以上`]
  return {...question,choices:question.choices.map((choice,index)=>index<4?{...choice,value:`${amounts[index]} ${currency}`,label:{'zh-CN':labels[index],'zh-TW':labels[index],en:labels[index]}}:choice)}
}
const courseOptionPresentation=(question:InterviewQuestion|null,profile:StudentProfile):InterviewQuestion|null=>{
  if(!question||question.field!=='nextYearCourseOptions')return question
  const curriculum=profile.nextCurriculum.value||profile.curriculum.value
  const prefix=curriculum==='IB'?'ib-':curriculum==='A-Level'?'alevel-':''
  return {...question,choices:question.choices.filter(choice=>choice.value==='other'||choice.value==='math-aa-hl'||choice.value==='math-ai-hl'?curriculum==='IB'||choice.value==='other':Boolean(prefix)&&choice.value.startsWith(prefix))}
}
const reportStatusMessages=new Set([
  text('zh-CN','reportGenerationFailed'),
  text('zh-TW','reportGenerationFailed'),
  text('en','reportGenerationFailed'),
  text('zh-CN','reportReady'),
  text('zh-TW','reportReady'),
  text('en','reportReady'),
])
const withoutReportStatus=(messages:ConversationMessage[])=>messages.filter(item=>!reportStatusMessages.has(item.text))

export default function App(){
  const [settings,setSettings]=useState<Settings>(()=>({...defaults,...storage.settings.load(defaults),providerKey:''}));const [rates,setRates]=useState(loadRates);const [reports,setReports]=useState(storage.reports.load);const [view,setView]=useState<View>('welcome');const [privacy,setPrivacy]=useState(false);const [resetConfirm,setResetConfirm]=useState(false);const [refreshing,setRefreshing]=useState(false)
  const savedSession=useMemo(()=>storage.session.load(),[]);const initialProfile=hydrateProfile(savedSession?.profile);const savedQuestion=savedSession?.currentQuestionId?questions.find(q=>q.id===savedSession.currentQuestionId):undefined;const initialQuestion=savedQuestion&&initialProfile[savedQuestion.field].status==='unknown'&&(!savedQuestion.condition||savedQuestion.condition(initialProfile))?savedQuestion:engine.nextQuestion(initialProfile)
  const [profile,setProfile]=useState<StudentProfile>(initialProfile);const [messages,setMessages]=useState<ConversationMessage[]>(savedSession?.messages||[]);const [question,setQuestion]=useState<InterviewQuestion|null>(initialQuestion);const [report,setReport]=useState<PlanningReport|null>(null);const [generating,setGenerating]=useState(false);const [answering,setAnswering]=useState(false);const [providerKey,setProviderKey]=useState('')
  const generationInFlight=useRef(false)
  const locale=settings.locale;const isSaved=Boolean(report&&reports.some(r=>r.id===report.id));const displayedQuestion=courseOptionPresentation(budgetPresentation(question,locale,settings.currency,rates),profile)
  const changeSettings=(next:Settings)=>{setProviderKey(next.providerKey);setSettings({...next,providerKey:''})}

  useEffect(()=>{const root=document.documentElement;const dark=settings.theme==='dark'||(settings.theme==='system'&&matchMedia('(prefers-color-scheme: dark)').matches);root.classList.toggle('dark',dark);root.lang=locale;storage.settings.save(settings)},[settings,locale])
  useEffect(()=>{if(messages.length)storage.session.save({profile,messages,currentQuestionId:question?.id||null})},[profile,messages,question])
  useEffect(()=>{void refreshRates().then(setRates)},[])
  useEffect(()=>{if(view!=='workspace')window.scrollTo({top:0,behavior:'auto'})},[view])

  const start=(fresh=true)=>{const p=fresh?createProfile():profile;const q=engine.nextQuestion(p);setProfile(p);setReport(null);setQuestion(q);setMessages(q?[message('agent',engine.getPrompt(q,locale),q.id)]:[]);setView('workspace')}
  const answer=async(raw:string,values:string[])=>{if(!question||answering)return;const activeQuestion=displayedQuestion||question;const labels=values.length?values.map(v=>{const choice=activeQuestion.choices.find(c=>c.value===v);return choice?localize(choice.label,locale):v}).join(' · '):raw.trim();setAnswering(true);let evidence=raw;let modelReply='';let modelFailed=false;let modelInterpretation:null|Awaited<ReturnType<typeof interpretWithModel>>=null;if(settings.provider==='openai-compatible'&&raw.trim()&&!values.length){try{const interpreted=await interpretWithModel({endpoint:settings.providerEndpoint,apiKey:providerKey,model:settings.providerModel,profile,question:activeQuestion,raw,locale,history:messages});if(interpreted.answerOnly){setMessages(m=>[...m,message('student',labels),message('agent',interpreted.reply,activeQuestion.id)]);setAnswering(false);return}modelInterpretation=interpreted;evidence=validatedModelEvidence(interpreted,activeQuestion);modelReply=interpreted.reply}catch{modelFailed=true}}const parsed=parseAnswer(profile,activeQuestion,evidence,values,locale);const nextProfile=modelInterpretation?applyValidatedModelIntent(parsed.profile,modelInterpretation):parsed.profile;setProfile(nextProfile);const localAck=engine.acknowledgement(activeQuestion,locale,recognitionSummary(parsed,locale));const ack=modelReply?`${modelReply} ${recognitionSummary(parsed,locale)}`:modelFailed?(locale==='en'?`The model could not be reached, so I safely used the local planning engine. ${localAck}`:locale==='zh-TW'?`大模型暫時無法連線，已安全改用本機規劃引擎。${localAck}`:`大模型暂时无法连接，已安全改用本地规划引擎。${localAck}`):localAck;const clarification=clarificationQuestionFor(parsed.unresolved,locale);const next=clarification||engine.nextQuestion(nextProfile);const additions=[message('student',labels||text(locale,'unsure')),message('agent',ack)];if(next)additions.push(message('agent',engine.getPrompt(next,locale),next.id));setMessages(m=>[...m,...additions]);setQuestion(next);setAnswering(false)}
  const addEvidenceFiles=async(files:FileList)=>{
    const added:LocalEvidenceDocument[]=[]
    const extracted:string[]=[]
    for(const file of Array.from(files).slice(0,8)){
      const canRead=/^(text\/)|csv|json|markdown/i.test(file.type)||/\.(txt|csv|md)$/i.test(file.name)
      let extractedText:string|undefined
      if(canRead){try{extractedText=(await file.text()).slice(0,24000);if(extractedText.trim())extracted.push(extractedText)}catch{extractedText=undefined}}
      const lower=file.name.toLowerCase()
      const category:LocalEvidenceDocument['category']=/transcript|report card|成绩|成績/.test(lower)?'transcript':/teacher|recommend|老师|教師|评语|評語/.test(lower)?'teacher-assessment':/course|subject|选课|選課/.test(lower)?'course-options':/activity|competition|award|活动|活動|竞赛|競賽/.test(lower)?'activity-record':'other'
      added.push({id:crypto.randomUUID(),name:file.name,category,mimeType:file.type||'application/octet-stream',size:file.size,addedAt:new Date().toISOString(),extractedText,parseStatus:extractedText?'text-extracted':'metadata-only'})
    }
    let nextProfile=updateProfileField(profile,'evidenceDocuments',[...(profile.evidenceDocuments.value||[]),...added],'confirmed',{source:'choice',confidence:1,rawEvidence:added.map(item=>item.name).join(' · ')})
    if(added.some(item=>item.category==='transcript'))nextProfile=updateProfileField(nextProfile,'academicEvidence',[...new Set([...(nextProfile.academicEvidence.value||[]),'transcript'])],'confirmed',{source:'derived',confidence:.95})
    if(added.some(item=>item.category==='teacher-assessment'))nextProfile=updateProfileField(nextProfile,'academicEvidence',[...new Set([...(nextProfile.academicEvidence.value||[]),'teacher-comment'])],'confirmed',{source:'derived',confidence:.95})
    const teacherText=added.filter(item=>item.category==='teacher-assessment'&&item.extractedText?.trim()).map(item=>item.extractedText!.trim()).join('\n\n')
    if(teacherText)nextProfile=updateProfileField(nextProfile,'teacherAssessment',teacherText,'confirmed',{source:'derived',confidence:.9,rawEvidence:teacherText})
    const courseText=added.filter(item=>item.category==='course-options'&&item.extractedText?.trim()).map(item=>item.extractedText!.trim()).join('\n\n')
    if(courseText)nextProfile=updateProfileField(nextProfile,'nextYearCourseEvidence',courseText,'confirmed',{source:'derived',confidence:.88,rawEvidence:courseText})
    for(const content of extracted){
      nextProfile=parseSupportingEvidence(nextProfile,content,locale).profile
    }
    setProfile(nextProfile)
    setReport(null)
    setMessages(current=>[...current,message('agent',locale==='en'?`${added.length} local evidence file(s) added. ${extracted.length} text file(s) were read locally; opaque files remain explicitly marked for counselor review.`:locale==='zh-TW'?`已加入 ${added.length} 份本機材料；其中 ${extracted.length} 份文字材料已在本機讀取，其餘檔案明確標記為待升學指導審閱。`:`已添加 ${added.length} 份本地材料；其中 ${extracted.length} 份文本材料已在本地读取，其余文件明确标记为待升学指导审阅。` )])
  }
  const edit=(field:ProfileField)=>{const q=questions.find(item=>item.field===field&&(!item.condition||item.condition(profile)));if(!q)return;const nextProfile=updateProfileField(profile,field,null,'unknown',{rawEvidence:undefined,confidence:undefined,source:undefined,skipped:undefined});setProfile(nextProfile);setReport(null);setQuestion(q);setMessages(m=>[...m,message('agent',engine.getPrompt(q,locale),q.id)])}
  const generate=async()=>{
    const normalizedProfile=hydrateProfile(profile)
    if(!reportReadiness(normalizedProfile).ready||generationInFlight.current)return
    generationInFlight.current=true
    setGenerating(true)
    setMessages(withoutReportStatus)
    const localConverter=(amount:number,from:Currency,to:Currency)=>convertMoney(amount,from,to,rates)
    let localReport:PlanningReport
    try{
      // The report engine only needs full evidence for schools that can
      // plausibly match this profile. Loading every school in every selected
      // country made an unrelated shard a hard dependency of the whole report.
      const requiredSchoolIds=evidenceSchoolIdsForProfile(normalizedProfile)
      await loadEvidenceForSchools(requiredSchoolIds)
      localReport=engine.generateReport(normalizedProfile,locale,settings.currency,localConverter,rates)
    }catch(error){
      console.error('Local report generation failed',error)
      setMessages(m=>[...withoutReportStatus(m),message('agent',text(locale,'reportGenerationFailed'))])
      generationInFlight.current=false
      setGenerating(false)
      return
    }

    // The core report is local and must never wait for optional network enrichment.
    setReport(localReport)
    setMessages(m=>[...withoutReportStatus(m),message('agent',text(locale,'reportReady'))])
    setView('report')
    generationInFlight.current=false
    setGenerating(false)

    try{
      const currentRates=await refreshRates()
      setRates(currentRates)
      const converter=(amount:number,from:Currency,to:Currency)=>convertMoney(amount,from,to,currentRates)
      const refreshTargets=[
        ...localReport.recommendations.flatMap(item=>item.programRecord?[item.programRecord]:[]),
        ...(localReport.researchCandidates||[]).flatMap(item=>(item.exactPrograms||[]).slice(0,5)),
      ]
      const uniqueRefreshTargets=[...new Map(refreshTargets.map(item=>[item.id,item])).values()]
      const runtimeVerification=await refreshProgramsForReport(uniqueRefreshTargets,locale).catch(()=>[])
      const enrichedReport={...localReport,exchangeRates:currentRates,runtimeVerification}
      enrichedReport.markdown=engine.renderMarkdown(enrichedReport,settings.currency,converter)
      setReport(current=>current?.id===localReport.id?enrichedReport:current)
    }catch{
      // Keep the already-visible local report when rates or official pages are unavailable.
    }
  }
  const saveReport=()=>{if(!report||report.isSample||isSaved)return;const next=[report,...reports];setReports(next);storage.reports.save(next)}
  const deleteReport=(id:string)=>{const next=reports.filter(r=>r.id!==id);setReports(next);storage.reports.save(next)}
  const reset=()=>{setResetConfirm(false);storage.session.clear();start(true)}
  const openSaved=(r:PlanningReport)=>{
    const savedProfile=hydrateProfile(r.profile)
    const usesLegacyCoverageCopy=/核心证据完成度|核心證據完成度|Core evidence is/.test(r.diagnosis.summary)
    const legacyGradePlan=r.gradeSpecificPlan||{mode:['Grade 9','Grade 10'].includes(savedProfile.grade.value||'')?'early-exploration' as const:'application-execution' as const,headline:'',objective:'',inputsUsed:[],counselorChecks:[],evidenceAudit:[],nextDecisionGate:''}
    const normalizedCountryStrategy=(r.countryStrategy||[]).map(country=>{
      const counts=verifiedProgramsForDestination(r.recommendations||[],r.researchCandidates||[],country.country)
      return {...country,verifiedProgramCount:country.verifiedProgramCount??counts.verifiedProgramTotal,fullyComparedProgramCount:country.fullyComparedProgramCount??counts.comparisonCount}
    })
    const normalized:PlanningReport={...r,profile:savedProfile,diagnosis:usesLegacyCoverageCopy?engine.diagnose(savedProfile,r.locale):r.diagnosis,decisionSummary:r.decisionSummary||{headline:r.diagnosis.position,priorityLens:r.diagnosis.summary,portfolioLogic:'',decisiveEvidence:[]},countryStrategy:normalizedCountryStrategy,activityStrategy:r.activityStrategy||[],runtimeVerification:r.runtimeVerification||[],programAudit:r.programAudit||[],dataGaps:r.dataGaps||[],applicationPlan:(r.applicationPlan||[]).map(row=>({...row,materialChecklist:row.materialChecklist||[],officialMilestones:row.officialMilestones||[],executionSteps:row.executionSteps||[]})),gradeSpecificPlan:{...legacyGradePlan,evidenceAudit:legacyGradePlan.evidenceAudit||[],nextDecisionGate:legacyGradePlan.nextDecisionGate||''}}
    if(usesLegacyCoverageCopy){const converter=(amount:number,from:Currency,to:Currency)=>convertMoney(amount,from,to,rates);normalized.markdown=engine.renderMarkdown(normalized,settings.currency,converter)}
    setReport(normalized);setProfile(savedProfile);setView('report')
  }
  const openSample=()=>{const p=createProfile();let sample=p;const values:Partial<Record<ProfileField,unknown>>={grade:'Grade 11',entryYear:2027,curriculum:'IB',academicScore:'36–39',subjects:['humanities','arts'],academicTrend:'up',courseRigor:['research-writing','visual-arts'],subjectPerformance:'all-strong',subjectResults:[{subject:'English A',result:'6',scale:'IB 1–7',term:'current predicted',level:'HL',status:'predicted',rawEvidence:'IB English A HL predicted 6',confidence:.9},{subject:'Visual Arts',result:'6',scale:'IB 1–7',term:'current predicted',level:'HL',status:'predicted',rawEvidence:'IB Visual Arts HL predicted 6',confidence:.9}],assessmentConfidence:'predicted',academicEvidence:['transcript','predicted','teacher-comment'],teacherAssessment:'Teachers describe sustained writing, reliable project ownership and constructive collaboration.',counselorAssessment:'The counselor sees a credible communication and media direction with room to strengthen external evidence.',englishTest:{name:'IELTS',overall:7},englishDetails:'writing',highlights:['research','portfolio','leadership'],activityEvidence:[{id:'sample-media',type:'portfolio',officialName:'Student documentary and audience campaign',scope:'school',duration:'8 months',role:'producer and editor',outputs:['screen-work','audience-impact'],subjectTags:['media'],rawEvidence:'Produced a student documentary and managed its audience campaign over eight months.',confidence:.9}],activityDetails:'sustained-output',residency:'eastasia',residencyStatus:'international',budget:{amount:500000,currency:'CNY',period:'year',includesLiving:true},budgetScope:'all-in',budgetFlexibility:'five',fundingPlan:['family'],scholarshipNeed:'bonus',postStudyGoal:'work',priorities:['majorfit','employment','reputation'],priorityTradeoffs:'fit',majorStatus:'clear',majorInterests:['creative'],proposedMajors:['Digital and Social Media'],careerInterests:['creative-industry'],majorConstraints:['none'],workStyle:'hybrid',skillComfort:['writing','presentation','visual'],learningStyle:['project','coop','flexible'],learningConstraints:['constant-competition'],environment:['metro','industry','diverse'],countries:['Australia'],countryReasons:['employment','academic'],excludedCountries:['none'],locationConstraints:['none'],schoolPreferences:['coop','career','flexible-major'],targetInstitutions:['none'],riskLevel:'balanced',alternatePathways:['none'],timeline:'testing',applicationReadiness:['transcript','activities','portfolio'],decisionConcerns:['major','employment']};for(const [field,value] of Object.entries(values))sample=updateProfileField(sample,field as ProfileField,value as never);const r=engine.generateReport(sample,locale,settings.currency,(a,f,t)=>convertMoney(a,f,t,rates),rates);r.isSample=true;setReport(r);setView('report')}
  const refresh=async()=>{setRefreshing(true);setRates(await refreshRates());setRefreshing(false)}
  const back=()=>{if(report&&report.profile.id!==profile.id)setReport(null);setView(messages.length?'workspace':'welcome')}

  if(view==='welcome')return <><Welcome locale={locale} setLocale={v=>setSettings(s=>({...s,locale:v}))} onStart={()=>start(true)} onContinue={()=>{if(!messages.length)start(false);else setView('workspace')}} onSample={openSample} hasSession={Boolean(savedSession||messages.length)} onPrivacy={()=>setPrivacy(true)}/>{privacy&&<Modal onClose={()=>setPrivacy(false)} label={text(locale,'close')}><div className="-mt-4 px-2 pb-3"><h2 className="text-2xl font-semibold">{text(locale,'dataAndPrivacy')}</h2><p className="mt-4 text-sm leading-7 text-muted">{text(locale,'privacyBody')}</p></div></Modal>}</>
  if(view==='report'&&report)return <FullReport report={report} locale={locale} currency={settings.currency} rates={rates} onSave={saveReport} isSaved={isSaved} onBack={back}/>
  if(view==='schools')return <Suspense fallback={<ViewFallback locale={locale}/> }><SchoolExplorer locale={locale} onBack={back}/></Suspense>
  if(view==='history')return <Suspense fallback={<ViewFallback locale={locale}/> }><HistoryView reports={reports} locale={locale} onOpen={openSaved} onDelete={deleteReport} onBack={back}/></Suspense>
  if(view==='settings')return <Suspense fallback={<ViewFallback locale={locale}/> }><SettingsView settings={{...settings,providerKey}} rates={rates} onChange={changeSettings} onRefresh={refresh} onBack={back} refreshing={refreshing}/></Suspense>
  return <><Workspace profile={profile} locale={locale} messages={messages} question={displayedQuestion} report={report} currency={settings.currency} rates={rates} isSaved={isSaved} generating={generating} answering={answering} provider={settings.provider} onAnswer={answer} onEvidenceFiles={addEvidenceFiles} onGenerate={generate} onEdit={edit} onSave={saveReport} onReset={()=>setResetConfirm(true)} onNavigate={setView} onOpenReport={()=>report&&setView('report')}/>{resetConfirm&&<Modal onClose={()=>setResetConfirm(false)} label={text(locale,'close')}><div className="-mt-4 text-center"><h2 className="text-xl font-semibold">{text(locale,'resetConfirm')}</h2><div className="mt-6 flex justify-center gap-2"><button className="rounded-full px-4 py-2 text-sm" onClick={()=>setResetConfirm(false)}>{text(locale,'cancel')}</button><button className="rounded-full bg-pine-600 px-4 py-2 text-sm font-medium text-white" onClick={reset}>{text(locale,'confirm')}</button></div></div></Modal>}</>
}
