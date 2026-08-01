import { Check, CircleDotDashed, Pencil, UserRound } from 'lucide-react'
import type { Locale, ProfileField, StudentProfile } from '../../types'
import { fieldLabels, text } from '../../i18n'
import { profileCoverage, reportReadiness } from '../../services/profile'
import { StatusDot } from '../../components/ui'
import { localize, questions } from '../../data/questions'
import { curriculumLabel } from '../../services/display'

const fields: ProfileField[] = ['grade','curriculum','academicScore','academicTrend','englishTest','budget','budgetFlexibility','postStudyGoal','majorInterests','skillComfort','learningStyle','countries','riskLevel','timeline']
const valueText = (profile:StudentProfile,field:ProfileField,locale:Locale) => {
  const value = profile[field].value
  if(value===null) return text(locale,'unknown')
  if(field==='budget' && typeof value==='object' && 'amount' in value) return `${value.currency} ${value.amount.toLocaleString()}`
  if(field==='englishTest' && typeof value==='object' && 'name' in value) return `${value.name}${value.overall?` ${value.overall}`:''}`
  if(field==='curriculum' && typeof value==='string') return curriculumLabel(value,locale)
  const labels=(Array.isArray(value)?value.map(item=>typeof item==='object'&&item&&'name' in item?item.name:String(item)):[String(value)]).map(item=>questions.find(q=>q.field===field)?.choices.find(c=>c.value===item)).map((choice,index)=>choice?localize(choice.label,locale):(Array.isArray(value)?(typeof value[index]==='object'&&value[index]&&'name' in value[index]?value[index].name:String(value[index])):String(value)))
  if(Array.isArray(value)) return labels.length ? labels.slice(0,2).join(' · ')+(labels.length>2?` +${labels.length-2}`:'') : text(locale,'unknown')
  if(labels[0]!==String(value)) return labels[0]
  return String(value)
}

export function ProfileRadar({ profile,locale,onEdit }:{profile:StudentProfile;locale:Locale;onEdit:(field:ProfileField)=>void}) {
  const coverage=profileCoverage(profile); const complete=coverage.corePercent; const labels=fieldLabels(locale); const readiness=reportReadiness(profile)
  return <aside className="flex h-full min-h-0 flex-col">
    <div className="mb-5 flex items-center gap-3"><div className="grid h-9 w-9 place-items-center rounded-2xl bg-pine-600/9 text-pine-600 dark:text-pine-300"><UserRound size={17}/></div><div><h2 className="text-sm font-semibold">{text(locale,'profile')}</h2><p className="text-xs text-muted">{locale==='en'?'Live profile radar':locale==='zh-TW'?'動態學生畫像':'动态学生画像'}</p></div></div>
    <div className="surface mb-4 rounded-2xl p-4">
      <div className="flex items-center gap-4"><div className="relative grid h-16 w-16 shrink-0 place-items-center rounded-full" style={{background:`conic-gradient(#355b4b ${complete}%, rgba(53,91,75,.1) 0)`}}><div className="grid h-[52px] w-[52px] place-items-center rounded-full bg-[var(--surface-solid)] text-sm font-semibold">{complete}%</div></div><div className="min-w-0"><p className="text-xs font-medium">{locale==='en'?'Core evidence readiness':locale==='zh-TW'?'核心證據完成度':'核心证据完成度'}</p><p className="mt-1 text-sm leading-5">{coverage.coreAnswered}/{coverage.coreRequired}</p><p className="mt-1 text-[10px] leading-4 text-muted">{locale==='en'?`Deep profile ${coverage.depthAnswered}/${coverage.depthTotal} · ${coverage.depthPercent}%`:locale==='zh-TW'?`深度畫像 ${coverage.depthAnswered}/${coverage.depthTotal} · ${coverage.depthPercent}%`:`深度画像 ${coverage.depthAnswered}/${coverage.depthTotal} · ${coverage.depthPercent}%`}</p></div></div>
    </div>
    <div className="min-h-0 flex-1 space-y-1 overflow-y-auto pr-1">
      {fields.map(field=>{const tracked=profile[field];const questionLabel=questions.find(item=>item.field===field)?.prompt;const label=labels[field as keyof typeof labels]||(questionLabel?localize(questionLabel,locale):field);return <button key={field} onClick={()=>onEdit(field)} className="focus-ring group flex w-full items-center gap-3 rounded-xl px-2.5 py-2.5 text-left transition hover:bg-pine-600/6">
        <StatusDot status={tracked.status}/><div className="min-w-0 flex-1"><div className="flex items-center justify-between"><span className="truncate text-[11px] text-muted">{label}</span><Pencil size={11} className="opacity-0 transition group-hover:opacity-60"/></div><p className={`mt-0.5 truncate text-xs ${tracked.value===null?'text-muted':'font-medium'}`}>{valueText(profile,field,locale)}</p></div>
      </button>})}
    </div>
    <div className="mt-4 flex items-center gap-2 border-t hairline pt-4 text-[11px] text-muted">{readiness.ready?<Check size={13} className="text-pine-500"/>:<CircleDotDashed size={13}/>} {readiness.ready?text(locale,'ready'):text(locale,'privacyShort')}</div>
  </aside>
}
