import type { Locale, ProgramRecord, ProgramRuntimeVerification } from '../types'

export type ProgramRefreshTarget = Pick<ProgramRecord,'id'|'officialName'|'programUrl'> & Partial<Pick<ProgramRecord,'degreeType'|'focusProfiles'|'tuition'|'languageRequirements'|'duration'|'intake'>>

const localized = (locale:Locale,cn:string,tw:string,en:string)=>locale==='en'?en:locale==='zh-TW'?tw:cn
export const isRefreshableProgramUrl=(value:string)=>{
  try{return Boolean(value)&&new URL(value).protocol==='https:'}
  catch{return false}
}

const textIncludesAny = (text:string,values:string[]) => values.some(value=>value && text.toLowerCase().includes(value.toLowerCase()))

const inspectProgramPage = (program:ProgramRefreshTarget,text:string,locale:Locale,fetchedAt:string,status:number):ProgramRuntimeVerification => {
  const normalized=text.replace(/\s+/g,' ')
  const tuitionTokens=program.tuition?[String(Math.round(program.tuition.min)),String(Math.round(program.tuition.max)),program.tuition.academicYear]:[]
  const languageTokens=program.languageRequirements?.flatMap(requirement=>[requirement.label,requirement.minimumOverall?String(requirement.minimumOverall):'']).filter(Boolean)||[]
  const fields:ProgramRuntimeVerification['fields']={
    identity:textIncludesAny(normalized,[program.officialName]) || (program.degreeType&&program.focusProfiles&&textIncludesAny(normalized,[program.degreeType])&&textIncludesAny(normalized,program.focusProfiles.map(focus=>focus.officialLabel)))?'confirmed':'not-detected',
    ...(tuitionTokens.length?{tuition:textIncludesAny(normalized,tuitionTokens)?'confirmed' as const:'not-detected' as const}:{}),
    ...(languageTokens.length?{language:textIncludesAny(normalized,languageTokens)?'confirmed' as const:'not-detected' as const}:{}),
    ...(program.duration?{duration:textIncludesAny(normalized,[program.duration])?'confirmed' as const:'not-detected' as const}:{}),
    ...(program.intake?.length?{intake:textIncludesAny(normalized,program.intake)?'confirmed' as const:'not-detected' as const}:{}),
  }
  const statusValue=status>=200&&status<300&&fields.identity==='confirmed'?'current':status>=200&&status<300?'changed':'unavailable'
  return { programId:program.id,status:statusValue,fetchedAt,sourceUrl:program.programUrl,httpStatus:status,fields,note:statusValue==='current'?localized(locale,'生成报告前已重新访问官方项目页；只有可可靠识别的字段会标为确认。','生成報告前已重新訪問官方項目頁；只有可可靠識別的欄位會標為確認。','The official program page was fetched before report generation; only reliably detected fields are marked confirmed.'):localized(locale,'官方页面可访问但结构或内容与本地核验记录不完全对应；系统保留最后核验值并标记人工复核。','官方頁面可訪問但結構或內容與本地核驗記錄不完全對應；系統保留最後核驗值並標記人工複核。','The official page was reachable but its structure or content did not fully match the reviewed record; the last verified value is retained for manual review.') }
}

export const refreshProgramsForReport = async (programs:ProgramRefreshTarget[],locale:Locale):Promise<ProgramRuntimeVerification[]> => {
  const refreshablePrograms=programs.filter(program=>isRefreshableProgramUrl(program.programUrl))
  if(!refreshablePrograms.length)return []
  const fetchSource = window.pathfinderDesktop?.fetchOfficialSource || (async (url:string) => {
    const response=await fetch(`/__official-source?url=${encodeURIComponent(url)}`)
    if(!response.ok)throw new Error('Official source unavailable')
    return response.json() as Promise<{url:string;status:number;fetchedAt:string;text:string;lastModified?:string;etag?:string}>
  })
  return Promise.all(refreshablePrograms.map(async program=>{
    try{const response=await fetchSource(program.programUrl);return inspectProgramPage(program,response.text,locale,response.fetchedAt,response.status)}
    catch{return {programId:program.id,status:'unavailable',sourceUrl:program.programUrl,fields:{},note:localized(locale,'本次无法读取官方页面；继续使用带核验日期的本地记录，并明确显示未刷新。','本次無法讀取官方頁面；繼續使用帶核驗日期的本地記錄，並明確顯示未更新。','The official page could not be read this time; the dated reviewed record remains in use and is visibly marked unrefreshed.')}}
  }))
}
