import { ArrowUp, Bot, Check, ChevronDown, FileText, LockKeyhole, Paperclip, Plus, RotateCcw, UploadCloud } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { ConversationMessage, InterviewQuestion, Locale, StudentProfile } from '../../types'
import { localize } from '../../data/questions'
import { Button } from '../../components/ui'
import { text } from '../../i18n'
import { profileCoverage } from '../../services/profile'

export function Conversation({ locale,messages,question,onAnswer,onEvidenceFiles,onGenerate,ready,generating,answering,provider,onReset,profile }:{locale:Locale;messages:ConversationMessage[];question:InterviewQuestion|null;onAnswer:(raw:string,values:string[])=>void;onEvidenceFiles:(files:FileList)=>void;onGenerate:()=>void;ready:boolean;generating:boolean;answering:boolean;provider:'local'|'codebuddy'|'openai-compatible';onReset:()=>void;profile:StudentProfile}) {
  const [input,setInput]=useState(''); const [selected,setSelected]=useState<string[]>([]); const [draggingEvidence,setDraggingEvidence]=useState(false); const [evidenceOpen,setEvidenceOpen]=useState(false); const end=useRef<HTMLDivElement>(null)
  const evidenceCount=(profile.evidenceDocuments.value||[]).length
  const coverage=profileCoverage(profile)
  const stageLabel=question?.stage==='budget'?(locale==='en'?'Budget and goals':locale==='zh-TW'?'正在了解預算與長期目標':'正在了解预算与长期目标'):question?.stage==='major'?(locale==='en'?'Subject and learning fit':locale==='zh-TW'?'正在了解專業方向與學習方式':'正在了解专业方向与学习方式'):question?.stage==='preference'?(locale==='en'?'Environment and application strategy':locale==='zh-TW'?'正在了解環境偏好與申請策略':'正在了解环境偏好与申请策略'):locale==='en'?'Academic background and preparation':locale==='zh-TW'?'正在了解學術背景與準備狀態':'正在了解学术背景与准备状态'
  useEffect(()=>{setTimeout(()=>end.current?.scrollIntoView({behavior:'smooth'}),60)},[question?.id,messages.length])
  const submit=()=>{if(!input.trim()&&!selected.length)return;onAnswer(input,selected);setSelected([]);setInput('')}
  const toggle=(value:string)=>{if(question?.kind==='multi')setSelected(v=>value==='unsure'?['unsure']:v.includes(value)?v.filter(x=>x!==value):[...v.filter(x=>x!=='unsure'),value]);else{onAnswer('',[value]);setSelected([]);setInput('')}}
  return <section className="flex h-full min-h-0 flex-col">
    <div className="mb-3 flex items-center justify-between gap-3"><div><h2 className="text-sm font-semibold">{text(locale,'conversation')}</h2><p className="text-xs text-muted">{stageLabel}</p></div><div className="conversation-tools"><button onClick={()=>setEvidenceOpen(value=>!value)} className={`conversation-evidence-toggle ${evidenceOpen?'active':''}`} aria-expanded={evidenceOpen}><Paperclip size={13}/><span>{locale==='en'?'Add evidence':locale==='zh-TW'?'加入材料':'添加材料'}</span>{evidenceCount>0&&<b>{evidenceCount}</b>}<ChevronDown size={12}/></button><button onClick={onReset} className="focus-ring flex items-center gap-1.5 rounded-full px-2 py-1 text-[11px] text-muted hover:bg-pine-600/6"><RotateCcw size={12}/>{text(locale,'reset')}</button></div></div>
    <p className="conversation-progress">{locale==='en'?`Core evidence ${coverage.coreAnswered}/${coverage.coreRequired} · ${provider==='openai-compatible'?'AI-assisted · key held for this tab only':'local engine'}`:locale==='zh-TW'?`核心證據 ${coverage.coreAnswered}/${coverage.coreRequired} · ${provider==='openai-compatible'?'大模型輔助 · Key 僅保留於目前分頁':'本機規劃引擎'}`:`核心证据 ${coverage.coreAnswered}/${coverage.coreRequired} · ${provider==='openai-compatible'?'大模型辅助 · Key 仅保留在当前标签页':'本地规划引擎'}`}</p>
    {evidenceOpen&&<div className="conversation-evidence-drawer">
      <div className={`evidence-dropzone ${draggingEvidence?'is-dragging':''}`} onDragEnter={event=>{event.preventDefault();setDraggingEvidence(true)}} onDragOver={event=>event.preventDefault()} onDragLeave={event=>{if(!event.currentTarget.contains(event.relatedTarget as Node))setDraggingEvidence(false)}} onDrop={event=>{event.preventDefault();setDraggingEvidence(false);if(event.dataTransfer.files.length)onEvidenceFiles(event.dataTransfer.files)}}>
        <div className="evidence-desk-copy"><span className="evidence-desk-icon"><UploadCloud size={19}/></span><div><div className="evidence-desk-title"><strong>{locale==='en'?'Add planning evidence':locale==='zh-TW'?'加入規劃材料':'添加规划材料'}</strong><span><LockKeyhole size={10}/>{locale==='en'?'On-device only':locale==='zh-TW'?'僅儲存於本機':'仅存于本机'}</span></div><p>{locale==='en'?'Transcripts, teacher assessments, course-option sheets and activity records make the plan more precise.':locale==='zh-TW'?'成績單、教師評估、選課表和活動記錄，會讓規劃判斷更精準。':'成绩单、教师评估、选课表和活动记录，会让规划判断更精准。'}</p><div className="evidence-format-row"><span>{locale==='en'?'Text / CSV · read locally':locale==='zh-TW'?'文字／CSV · 本機讀取':'文本 / CSV · 本地读取'}</span><span>{locale==='en'?'PDF / images · counselor review':locale==='zh-TW'?'PDF／圖片 · 指導審閱':'PDF / 图片 · 指导审阅'}</span></div></div></div>
        <label className="evidence-add-action"><input type="file" multiple accept=".pdf,.csv,.txt,.md,image/*" onChange={event=>{if(event.target.files?.length)onEvidenceFiles(event.target.files);event.currentTarget.value=''}}/><span className="evidence-add-icon"><Plus size={15}/></span><span><b>{locale==='en'?'Choose files':locale==='zh-TW'?'選擇檔案':'选择文件'}</b><small>{locale==='en'?'or drag them here':locale==='zh-TW'?'或拖放至此':'或拖放到这里'}</small></span></label>
        {evidenceCount>0&&<div className="evidence-file-list">{(profile.evidenceDocuments.value||[]).map(file=><span key={file.id}><FileText size={11}/>{file.name}<small>{file.parseStatus==='text-extracted'?(locale==='en'?'locally read':locale==='zh-TW'?'本機已讀取':'本地已读取'):(locale==='en'?'counselor review':locale==='zh-TW'?'待指導審閱':'待指导审阅')}</small></span>)}</div>}
      </div>
    </div>}
    <div className="min-h-0 flex-1 overflow-y-auto px-1 py-3 sm:px-4">
      <div className="mx-auto max-w-2xl space-y-6">
        {messages.map((m,i)=><div key={m.id} className={`animate-fade-up flex gap-3 ${m.role==='student'?'justify-end':''}`}>
          {m.role==='agent'&&<span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-xl bg-pine-600 text-white"><Bot size={14}/></span>}
          <div className={`max-w-[86%] text-sm leading-6 ${m.role==='student'?'rounded-[20px] rounded-br-md bg-pine-600 px-4 py-2.5 text-white':'pt-0.5'}`}><p>{m.text}</p>{m.role==='agent'&&i===messages.length-1&&question?.context&&<p className="mt-2 text-xs leading-5 text-muted">{localize(question.context,locale)}</p>}</div>
        </div>)}
        {question&&<div className="ml-0 animate-fade-up sm:ml-10">
          <div className="flex flex-wrap gap-2">{question.choices.map(choice=>{const active=selected.includes(choice.value);return <button key={choice.id} onClick={()=>toggle(choice.value)} className={`focus-ring inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs transition ${active?'border-pine-600 bg-pine-600 text-white':'hairline bg-white/45 hover:border-pine-500/40 hover:bg-pine-600/5 dark:bg-white/5'}`}>{active&&<Check size={12}/>} {localize(choice.label,locale)}</button>})}</div>
          {question.kind==='multi'&&selected.length>0&&<Button onClick={submit} className="mt-3 py-2 text-xs">{text(locale,'confirmSelection')}</Button>}
          {question.kind==='multi'&&<p className="mt-2 text-[11px] text-muted">{text(locale,'selectMultiple')}</p>}
        </div>}
        {ready&&<div className="ml-0 animate-fade-up rounded-2xl border border-gold-400/35 bg-gold-200/10 p-4 sm:ml-10"><p className="text-sm leading-6">{text(locale,'reportReady')}</p><Button onClick={onGenerate} loading={generating} className="mt-3">{generating?text(locale,'generating'):text(locale,'generate')}</Button></div>}
        <div ref={end}/>
      </div>
    </div>
    {question&&<div className="mt-3 border-t hairline pt-3"><div className="mx-auto flex max-w-2xl items-end gap-2 rounded-[22px] border hairline bg-white/55 p-2 pl-4 shadow-soft transition focus-within:border-pine-500/35 dark:bg-white/5"><textarea value={input} onChange={e=>setInput(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();submit()}}} rows={1} disabled={answering} className="max-h-28 min-h-10 flex-1 resize-none bg-transparent py-2 text-sm outline-none placeholder:text-black/30 disabled:opacity-60 dark:placeholder:text-white/25" placeholder={answering?(locale==='en'?'Understanding your answer…':locale==='zh-TW'?'正在理解你的回答…':'正在理解你的回答…'):text(locale,'inputHint')}/><button onClick={submit} disabled={answering||(!input.trim()&&!selected.length)} aria-label={text(locale,'send')} className="focus-ring grid h-10 w-10 shrink-0 place-items-center rounded-full bg-pine-600 text-white transition hover:bg-pine-700 disabled:opacity-30"><ArrowUp size={17}/></button></div></div>}
  </section>
}
