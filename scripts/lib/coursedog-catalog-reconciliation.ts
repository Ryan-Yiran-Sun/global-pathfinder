export type CoursedogBootstrap={
  apiBaseUrl:string
  activeCatalog:string
  catalogDisplayName:string
  school:string
  schoolDisplayName:string
  programsFilters:Record<string,unknown>
  effectiveDatesRange:string
}

export type CoursedogProgramRow={
  programGroupId:string
  catalogDisplayName?:string
  longName?:string
  transcriptDescription?:string
  name?:string
  code?:string
  type?:string
  level?:string
  degreeDesignation?:string
}

export type CoursedogProgramClassification=
  | {kind:'bachelor';officialName:string;degreeType:string}
  | {kind:'exclude';reason:string}
  | {kind:'unresolved';reason:string}

const nuxtDataExpression=/<script[^>]+id=["']__NUXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i

const decodeNuxtPayload=(flat:unknown[])=>{
  const memo=new Map<number,unknown>()
  const decode=(reference:unknown):unknown=>{
    if(typeof reference!=='number')return reference
    if(reference===-1)return undefined
    if(reference===-2)return Number.NaN
    if(reference===-3)return Number.POSITIVE_INFINITY
    if(reference===-4)return Number.NEGATIVE_INFINITY
    if(reference===-5)return -0
    if(reference<0||reference>=flat.length)throw new Error(`Coursedog Nuxt payload contains an invalid reference: ${reference}`)
    if(memo.has(reference))return memo.get(reference)
    const value=flat[reference]
    if(value===null||typeof value!=='object'){memo.set(reference,value);return value}
    if(Array.isArray(value)){
      const tag=value[0]
      if(tag==='Reactive'||tag==='ShallowReactive'){const decoded=decode(value[1]);memo.set(reference,decoded);return decoded}
      if(tag==='Set'){const decoded=new Set(value.slice(1).map(decode));memo.set(reference,decoded);return decoded}
      if(tag==='Map'){
        const decoded=new Map<unknown,unknown>()
        memo.set(reference,decoded)
        for(let index=1;index<value.length;index+=2)decoded.set(decode(value[index]),decode(value[index+1]))
        return decoded
      }
      const decoded:unknown[]=[]
      memo.set(reference,decoded)
      decoded.push(...value.map(decode))
      return decoded
    }
    const decoded:Record<string,unknown>={}
    memo.set(reference,decoded)
    for(const [key,item] of Object.entries(value))decoded[key]=decode(item)
    return decoded
  }
  return {decode}
}

const stringField=(record:Record<string,unknown>,key:string)=>typeof record[key]==='string'?record[key] as string:''
const objectField=(record:Record<string,unknown>,key:string)=>record[key]&&typeof record[key]==='object'&&!Array.isArray(record[key])?record[key] as Record<string,unknown>:{}

export const parseCoursedogBootstrap=(html:string):CoursedogBootstrap=>{
  const match=html.match(nuxtDataExpression)
  if(!match)throw new Error('Coursedog page no longer exposes the official __NUXT_DATA__ bootstrap payload.')
  let flat:unknown
  try{flat=JSON.parse(match[1])}catch{throw new Error('Coursedog __NUXT_DATA__ payload is not valid JSON.')}
  if(!Array.isArray(flat))throw new Error('Coursedog __NUXT_DATA__ payload is not the expected flattened array.')
  const settingsIndex=flat.findIndex(value=>Boolean(value)&&typeof value==='object'&&!Array.isArray(value)&&['activeCatalog','catalogDisplayName','school','schoolDisplayName','programsFilters','effectiveDatesRange'].every(key=>key in value))
  if(settingsIndex<0)throw new Error('Coursedog catalog settings were not found in the official bootstrap payload.')
  const {decode}=decodeNuxtPayload(flat)
  const settings=decode(settingsIndex) as Record<string,unknown>
  const configMatch=html.match(/window\.__NUXT__\.config=\{public:\{[\s\S]*?BASE_URL:["']([^"']+)["']/)
  const apiBaseUrl=configMatch?.[1]||'https://app.coursedog.com'
  const effective=objectField(settings,'effectiveDatesRange')
  const effectiveDatesRange=[stringField(effective,'effectiveStartDate'),stringField(effective,'effectiveEndDate')].filter(Boolean).join(',')
  const result:CoursedogBootstrap={
    apiBaseUrl,
    activeCatalog:stringField(settings,'activeCatalog'),
    catalogDisplayName:stringField(settings,'catalogDisplayName'),
    school:stringField(settings,'school'),
    schoolDisplayName:stringField(settings,'schoolDisplayName'),
    programsFilters:objectField(settings,'programsFilters'),
    effectiveDatesRange,
  }
  // Some institution-scoped catalog hosts (for example a dedicated undergraduate
  // catalog) intentionally publish an empty filter object because the host itself
  // is the level boundary. Preserve that official empty filter instead of treating
  // it as a missing bootstrap value.
  if(!result.activeCatalog||!result.school||!result.schoolDisplayName)throw new Error('Coursedog bootstrap is missing current catalog identity.')
  return result
}

export const coursedogProgramName=(row:CoursedogProgramRow)=>[row.catalogDisplayName,row.longName,row.transcriptDescription,row.name].find(value=>value?.trim())?.trim()||''

const bachelorDesignation=/^(?:Bachelor(?:'s)?(?:\s+of\s+[A-Za-z &/.-]+)?|B\.?\s*(?:A|A\.E\.M|A\.Sc|Arch|B\.A|Bm\.E|C\.E|Ch\.E|Comp\.E|D\.A|E\.E|Env\.E|F\.A|GeoE|I\.D|I\.S|I\.Sy\.E|L\.A|L\.S|M\.E|Mat\.S\.E|Mus|N|S|S\.Astrop|S\.B|S\.Chem|S\.D\.H|S\.Math|S\.N|S\.W)(?:\.|\b))/i
const bachelorTitle=/^(?:Bachelor(?:'s)?\s+of\s+|Bachelor\s+in\s+)/i
const bachelorSuffix=/\b(?:B\.?A\.?|B\.?Arch\.?|B\.?B\.?A\.?|B\.?E\.?|B\.?F\.?A\.?|B\.?L\.?A\.?|B\.?Mus\.?|B\.?S\.?|B\.?S\.?E\.?|B\.?S\.?N\.?|B\.?S\.?W\.?)$/i

export const classifyCoursedogProgram=(row:CoursedogProgramRow):CoursedogProgramClassification=>{
  const officialName=coursedogProgramName(row)
  if(!officialName||!row.programGroupId)return {kind:'unresolved',reason:'Official search row is missing a stable programGroupId or display name.'}
  const designation=(row.degreeDesignation||'').trim()
  const level=(row.level||'').trim()
  const type=(row.type||'').trim()
  const combined=`${officialName} ${designation} ${level} ${type}`
  if(/undergraduate certificate/i.test(`${level} ${type}`))return {kind:'exclude',reason:'Undergraduate certificate; not a standalone bachelor application identity.'}
  if(/^Bachelor(?:'s)?\b/i.test(level)||bachelorTitle.test(officialName)||bachelorDesignation.test(designation)||(/undergraduate/i.test(level)&&bachelorSuffix.test(officialName))){
    const titleCredential=officialName.match(/^Bachelor(?:'s)?(?:\s+of\s+[^-–—,(]+)?/i)?.[0]
    return {kind:'bachelor',officialName,degreeType:(bachelorDesignation.test(designation)?designation:/^Bachelor(?:'s)?\b/i.test(level)?level:titleCredential||'Bachelor degree').trim()}
  }
  if(/\b(?:minor|concentration|certificate|microcredential|non[- ]degree|undecided|pre[- ]professional|auxiliary)\b/i.test(combined))return {kind:'exclude',reason:'Minor, concentration, certificate, non-degree or advisory route; not a standalone bachelor application identity.'}
  if(/\b(?:master|graduate|doctoral|doctorate|ph\.?d|d\.eng|engineer degree|degree of engineer|post[- ]baccalaureate|professional)\b/i.test(combined)||/^(?:M\.?[A-Z]|Ph\.?D|D\.?[A-Z])/i.test(designation))return {kind:'exclude',reason:'Graduate, doctoral, professional or post-baccalaureate program; not a bachelor degree identity.'}
  if(/undergraduate/i.test(level)||/undergraduate/i.test(type))return {kind:'unresolved',reason:'Current undergraduate row does not publish an explicit bachelor credential in the searchable official metadata.'}
  return {kind:'exclude',reason:'Official current catalog row does not publish a bachelor-level credential.'}
}

export const coursedogSearchUrl=(bootstrap:CoursedogBootstrap,limit=500,skip=0)=>{
  const url=new URL(`/api/v1/cm/${encodeURIComponent(bootstrap.school)}/programs/search/%24filters`,bootstrap.apiBaseUrl)
  url.searchParams.set('catalogId',bootstrap.activeCatalog)
  url.searchParams.set('skip',String(skip))
  url.searchParams.set('limit',String(limit))
  url.searchParams.set('sortBy','catalogDisplayName')
  if(bootstrap.effectiveDatesRange)url.searchParams.set('effectiveDatesRange',bootstrap.effectiveDatesRange)
  url.searchParams.set('columns','code,name,longName,type,level,degreeDesignation,transcriptDescription,catalogDisplayName,programGroupId')
  return url.toString()
}
