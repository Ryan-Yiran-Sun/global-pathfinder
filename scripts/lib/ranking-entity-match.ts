type RankingSchool={id:string;name:string;aliases:string[];country:string}

const normalizedNameCache=new Map<string,string>()
export const normalizeRankingName=(value:string)=>{
  const cached=normalizedNameCache.get(value);if(cached!==undefined)return cached
  const normalized=value.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
    .replace(/&/g,'and').replace(/[’'`]/g,'').replace(/\bthe\b/g,' ').replace(/[^a-z0-9]+/g,' ').trim().replace(/\s+/g,' ')
  normalizedNameCache.set(value,normalized);return normalized
}

const ignoredTokens=new Set(['university','college','school','institute','institution'])
const tokenCache=new Map<string,Set<string>>()
const distinctiveTokens=(value:string)=>{
  const normalized=normalizeRankingName(value);const cached=tokenCache.get(normalized);if(cached)return cached
  const result=new Set(normalized.split(' ').filter(token=>token.length>1&&!ignoredTokens.has(token)));tokenCache.set(normalized,result);return result
}
const similarity=(left:string,right:string)=>{
  const a=distinctiveTokens(left);const b=distinctiveTokens(right)
  if(a.size<2||b.size<2)return 0
  return [...a].filter(token=>b.has(token)).length/Math.max(a.size,b.size)
}

const canonicalOwnerCache=new WeakMap<object,Map<string,Set<string>>>()
const canonicalOwnersFor=(schools:RankingSchool[])=>{
  const cached=canonicalOwnerCache.get(schools);if(cached)return cached
  const ownersByName=new Map<string,Set<string>>()
  for(const item of schools){
    const key=normalizeRankingName(item.name);const owners=ownersByName.get(key)||new Set<string>();owners.add(item.id);ownersByName.set(key,owners)
  }
  canonicalOwnerCache.set(schools,ownersByName);return ownersByName
}

const candidateNames=(school:RankingSchool,schools:RankingSchool[],publisherAliases:string[],excludedAliases:string[])=>{
  const excluded=new Set(excludedAliases.map(normalizeRankingName))
  const canonicalOwners=canonicalOwnersFor(schools)
  const safeStoredAliases=school.aliases.filter(alias=>{
    const key=normalizeRankingName(alias);const owners=canonicalOwners.get(key)
    return !excluded.has(key)&&(!owners||owners.has(school.id))
  })
  return [...new Set([school.name,...safeStoredAliases,...publisherAliases].filter(name=>!excluded.has(normalizeRankingName(name))))]
}

export const createRankingEntityMatcher=<TRow>(options:{
  schools:RankingSchool[]
  rows:TRow[]
  rowName:(row:TRow)=>string
  rowDestination:(row:TRow)=>string
  sameDestination:(schoolCountry:string,rowDestination:string)=>boolean
})=>{
  const eligibleByCountry=new Map<string,TRow[]>()
  const exactByCountry=new Map<string,Map<string,TRow>>()
  return (school:RankingSchool,publisherAliases:string[]=[],excludedAliases:string[]=[])=>{
    let eligible=eligibleByCountry.get(school.country)
    if(!eligible){
      eligible=options.rows.filter(row=>options.sameDestination(school.country,options.rowDestination(row)))
      eligibleByCountry.set(school.country,eligible)
      exactByCountry.set(school.country,new Map(eligible.map(row=>[normalizeRankingName(options.rowName(row)),row])))
    }
    const candidates=candidateNames(school,options.schools,publisherAliases,excludedAliases)
    const exactIndex=exactByCountry.get(school.country)!
    for(const candidate of candidates){const exact=exactIndex.get(normalizeRankingName(candidate));if(exact)return {row:exact,matchMethod:'publisher-entity-exact' as const,confidence:1}}
    const scored=eligible.map(row=>({row,score:Math.max(...candidates.map(candidate=>similarity(candidate,options.rowName(row))))})).sort((a,b)=>b.score-a.score)
    if(scored[0]?.score>=.92&&(scored[0].score-(scored[1]?.score||0)>=.08))return {row:scored[0].row,matchMethod:'publisher-entity-alias' as const,confidence:Number(scored[0].score.toFixed(3))}
    return null
  }
}

export const matchRankingEntity=<TRow>(options:{
  school:RankingSchool
  schools:RankingSchool[]
  rows:TRow[]
  rowName:(row:TRow)=>string
  rowDestination:(row:TRow)=>string
  sameDestination:(schoolCountry:string,rowDestination:string)=>boolean
  publisherAliases?:string[]
  excludedAliases?:string[]
})=>{
  const matcher=createRankingEntityMatcher({schools:options.schools,rows:options.rows,rowName:options.rowName,rowDestination:options.rowDestination,sameDestination:options.sameDestination})
  return matcher(options.school,options.publisherAliases,options.excludedAliases)
}
