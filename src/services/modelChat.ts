import type { ConversationMessage, InterviewQuestion, Locale, ProfileField, StudentProfile } from '../types'
import { localize } from '../data/questions'
import { updateProfileField } from './profile'

export interface ModelFieldUpdate { field:ProfileField; value:unknown; confidence:number }
export interface ModelInterpretation { normalizedEvidence:string; reply:string; answerOnly:boolean; updates:ModelFieldUpdate[] }
export interface ModelChatRequest { endpoint:string; apiKey:string; model:string; profile:StudentProfile; question:InterviewQuestion; raw:string; locale:Locale; history?:ConversationMessage[] }

export const modelEndpointFor=(raw:string)=>{
  const trimmed=raw.trim().replace(/\/$/,'')
  if(!trimmed)throw new Error('Missing endpoint')
  return /\/chat\/completions$/i.test(trimmed)?trimmed:`${trimmed}/chat/completions`
}

export const validatedModelEvidence=(interpretation:ModelInterpretation,question:InterviewQuestion):string=>{
  const update=interpretation.updates.find(item=>item.field===question.field&&item.confidence>=.7)
  if(question.field==='entryYear'&&update){
    const year=Number(update.value)
    const currentYear=new Date().getFullYear()
    if(Number.isInteger(year)&&year>=currentYear&&year<=currentYear+12)return String(year)
  }
  return interpretation.normalizedEvidence
}

const safeModelStrings=(value:unknown)=>Array.isArray(value)
  ? value.filter((item):item is string=>typeof item==='string'&&item.trim().length>1&&item.trim().length<=100).map(item=>item.trim()).slice(0,6)
  : []

export const applyValidatedModelIntent=(profile:StudentProfile,interpretation:ModelInterpretation):StudentProfile=>{
  let next=profile
  const proposed=interpretation.updates.find(item=>item.field==='proposedMajors'&&item.confidence>=.78)
  const proposedValues=safeModelStrings(proposed?.value)
  if(proposed&&proposedValues.length){
    const explicitReplacement=/改成|换成|換成|不考虑|不要|instead|switch to|no longer/i.test(interpretation.normalizedEvidence)
    const professional=proposedValues.some(value=>/dentistry|dental surgery|\bBDS\b|\bDDS\b|\bDMD\b|medicine|veterinary|law|architecture|nursing|pharmacy/i.test(value))
    const current=explicitReplacement||professional?[]:(next.proposedMajors.value||[])
    next=updateProfileField(next,'proposedMajors',[...new Set([...current,...proposedValues])],'confirmed',{rawEvidence:interpretation.normalizedEvidence,confidence:proposed.confidence,source:'free-text'})
  }
  const broad=interpretation.updates.find(item=>item.field==='majorInterests'&&item.confidence>=.78)
  const broadValues=safeModelStrings(broad?.value).filter(value=>['engineering','computing','business','lifescience','social','creative','humanities'].includes(value))
  if(broad&&broadValues.length)next=updateProfileField(next,'majorInterests',[...new Set([...(next.majorInterests.value||[]),...broadValues])],'confirmed',{rawEvidence:interpretation.normalizedEvidence,confidence:broad.confidence,source:'free-text'})
  return next
}

const extractJson=(value:string)=>{
  const fenced=value.match(/```(?:json)?\s*([\s\S]*?)```/i)?.[1]
  const candidate=fenced||value.slice(value.indexOf('{'),value.lastIndexOf('}')+1)
  return JSON.parse(candidate) as Partial<ModelInterpretation>
}

export const interpretWithModel=async({endpoint,apiKey,model,profile,question,raw,locale,history=[]}:ModelChatRequest):Promise<ModelInterpretation>=>{
  if(!apiKey.trim())throw new Error('Model provider is not configured')
  const response=await fetch(modelEndpointFor(endpoint),{
    method:'POST',
    headers:{'content-type':'application/json',authorization:`Bearer ${apiKey.trim()}`},
    body:JSON.stringify({
      model:model.trim(),temperature:0,response_format:{type:'json_object'},
      messages:[
        {role:'system',content:`You are the natural conversational and structured-understanding layer of an international university planning interview. Today is ${new Date().toISOString().slice(0,10)}. Return JSON only with normalizedEvidence (string), reply (string), answerOnly (boolean), and updates (array of {field,value,confidence}).

Understand ordinary conversational Chinese, implicit references, and corrections. When the active question asks when university begins, “明年开始”, “我说了明年开始啊”, or “next year” unambiguously means the next calendar year from today. Output the concrete four-digit entryYear in updates. The deterministic layer will validate it; do not leave an already-resolved relative date as raw text only.

If the user is merely greeting, asking why something is needed, challenging the assistant, or chatting without supplying an answer, set answerOnly=true, reply naturally, normalizedEvidence="", updates=[]. Do not lecture them or mechanically repeat the question. If a correction also contains the answer, answerOnly=false and extract it.

Only use valid profile fields. For the active question, prefer its field. An explicit named degree, profession or specialisation must also produce a proposedMajors string-array update using the user's most exact wording; broad taxonomy belongs separately in majorInterests. Never dilute Dentistry into biology/biomedical science, Journalism into general communication, Architecture into creative studies, or AI into generic computing. Never invent currency, score scale, destination intent, duration unit, budget period/scope, official/predicted status, or certainty. Ambiguous decision facts remain in normalizedEvidence with no update so the safety parser can clarify. reply must sound like an experienced human counselor and must not mention parsers, JSON, direct evidence, or internal profile fields. Do not ask the next interview question; the local interview engine controls progression. Use ${locale}.`},
        {role:'user',content:JSON.stringify({activeQuestion:{field:question.field,text:localize(question.prompt,locale)},answer:raw,recentConversation:history.slice(-8).map(item=>({role:item.role,text:item.text})),knownProfile:Object.fromEntries(Object.entries(profile).filter(([,tracked])=>tracked.value!==null).map(([field,tracked])=>[field,tracked.value]))})},
      ],
    }),
  })
  if(!response.ok)throw new Error(`Model request failed: ${response.status}`)
  const json=await response.json() as {choices?:Array<{message?:{content?:string}}>}
  const parsed=extractJson(json.choices?.[0]?.message?.content||'')
  const updates=Array.isArray(parsed.updates)?parsed.updates.filter((item):item is ModelFieldUpdate=>Boolean(item)&&typeof item==='object'&&typeof item.field==='string'&&typeof item.confidence==='number'):[]
  if(!parsed.reply?.trim()||typeof parsed.answerOnly!=='boolean'||(!parsed.answerOnly&&!parsed.normalizedEvidence?.trim()&&!updates.length))throw new Error('Invalid model response')
  return {normalizedEvidence:parsed.normalizedEvidence?.trim()||'',reply:parsed.reply.trim(),answerOnly:parsed.answerOnly,updates}
}
