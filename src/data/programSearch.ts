import indexJson from './generated/program-search-index.json'
import type { SchoolRecord, StudentProfile } from '../types'
import { allSchools } from './schools'

type SearchEntry={schoolId:string;programCount:number;terms:string[]}
const entries=indexJson.schools as SearchEntry[]
const entryBySchool=new Map(entries.map(entry=>[entry.schoolId,entry]))
const normalize=(value:string)=>value.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').replace(/\s+/g,' ').trim()
const expansions:Record<string,string[]>={
  lifescience:['biology','biomedical','health','medicine','medical','dental','dentistry','oral'],
  dentistry:['dentistry','dental','dentist','oral','odontology','stomatology','pre dental'],
  'dental surgery':['dentistry','dental','oral','surgery','bds','dds','dmd','odontology','stomatology'],
  engineering:['engineering'],computing:['computer','computing','software','data','artificial intelligence'],
  business:['business','economics','finance','management'],social:['psychology','policy','social'],
  creative:['design','media','communication','film'],humanities:['history','language','philosophy'],
}
const queryTerms=(profile:StudentProfile)=>{
  const raw=[...(profile.proposedMajors.value||[]),...(profile.majorInterests.value||[])]
  const terms=new Set<string>()
  for(const value of raw){const normalized=normalize(value);if(normalized)terms.add(normalized);for(const [key,aliases] of Object.entries(expansions))if(normalized.includes(key)||key.includes(normalized))aliases.forEach(alias=>terms.add(alias))}
  return [...terms].flatMap(term=>[term,...term.split(' ').filter(token=>token.length>2)])
}
const destinationMatches=(school:SchoolRecord,destination:string)=>destination==='Europe'?school.region==='Continental Europe':school.country===destination
const institutionName=(value:string)=>normalize(value).replace(/\b(?:the|university|college|institute|technology)\b/g,' ').replace(/\s+/g,' ').trim()
const isNamed=(profile:StudentProfile,school:SchoolRecord)=>{const names=[school.name,...school.aliases].map(institutionName);return (profile.targetInstitutions.value||[]).some(target=>{const value=institutionName(target);return value.length>2&&names.some(name=>name===value||name.includes(value)||value.includes(name))})}
const scoreEntry=(entry:SearchEntry|undefined,terms:string[])=>{
  if(!entry)return 0
  const offered=new Set(entry.terms)
  return terms.reduce((score,term)=>{const normalized=normalize(term);if(!normalized)return score;if(offered.has(normalized))return score+24;const tokens=normalized.split(' ').filter(Boolean);return score+tokens.filter(token=>offered.has(token)).length*7},0)
}

export const evidenceSchoolIdsForProfile=(profile:StudentProfile,perDestination=12)=>{
  const terms=queryTerms(profile)
  const destinations=(profile.countries.value||[]).filter(value=>value!=='unsure')
  const excluded=new Set((profile.excludedCountries.value||[]).filter(value=>value!=='none'))
  const selected:string[]=[]
  for(const destination of destinations){
    const schools=allSchools.filter(school=>destinationMatches(school,destination)&&![...excluded].some(value=>destinationMatches(school,value)))
    const ranked=schools.map(school=>({school,entry:entryBySchool.get(school.id),score:scoreEntry(entryBySchool.get(school.id),terms),named:isNamed(profile,school)}))
      .sort((a,b)=>Number(b.named)-Number(a.named)||b.score-a.score||(b.entry?.programCount||0)-(a.entry?.programCount||0)||a.school.name.localeCompare(b.school.name))
    const relevant=ranked.filter(item=>item.named||item.score>0)
    const fallback=ranked.filter(item=>!relevant.includes(item))
    ;[...relevant,...fallback].slice(0,Math.max(perDestination,relevant.filter(item=>item.named).length)).forEach(item=>selected.push(item.school.id))
  }
  return [...new Set(selected)]
}

export const programSearchIndexStats={schools:entries.length,terms:entries.reduce((sum,entry)=>sum+entry.terms.length,0)}
