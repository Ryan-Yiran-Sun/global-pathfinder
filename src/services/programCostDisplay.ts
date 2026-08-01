import type { Locale, ProgramCostEvidence } from '../types'

const local=(locale:Locale,cn:string,tw:string,en:string)=>locale==='en'?en:locale==='zh-TW'?tw:cn
const amount=(evidence:ProgramCostEvidence)=>evidence.min===evidence.max?evidence.min?.toLocaleString():`${evidence.min?.toLocaleString()}–${evidence.max?.toLocaleString()}`

export const programCostEvidenceLabel=(locale:Locale,evidence?:ProgramCostEvidence,short=false)=>{
  if(!evidence)return local(locale,short?'项目费用待核验':'专业费用待核验',short?'項目費用待核驗':'專業費用待核驗',short?'program fee pending':'Program fee pending verification')
  if(evidence.status==='official-not-published')return local(locale,`${evidence.academicYear} 官方尚未公布`,`${evidence.academicYear} 官方尚未公布`,`${evidence.academicYear} not yet published by the university`)
  if(evidence.status==='not-applicable')return local(locale,short?'不适用统一年度费用':'该项目不适用统一年度学费',short?'不適用統一年度費用':'該項目不適用統一年度學費',short?'no single annual fee applies':'No single annual tuition applies')
  const displayedAmount=evidence.currency&&evidence.min!==undefined?`${evidence.currency} ${amount(evidence)}`:''
  if(evidence.status==='verified-variable')return `${displayedAmount}${displayedAmount?' · ':''}${evidence.academicYear} · ${local(locale,'官方年度收费结构不同，见费用依据','官方年度收費結構不同，見費用依據','official annual charges vary by fee structure; see fee basis')}`
  if(evidence.status==='verified-indicative')return `${displayedAmount}${displayedAmount?' · ':''}${evidence.academicYear} · ${local(locale,'官方指示金额，实际费用可能变化','官方指示金額，實際費用可能變化','official indicative amount; actual costs may vary')}`
  return `${displayedAmount} · ${evidence.academicYear}${short?'':` · ${local(locale,'国际学生','國際學生','international')}`}`
}
