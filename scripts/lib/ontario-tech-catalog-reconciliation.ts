import { canonicalCatalogUrl } from './catalog-reconciliation'

export type OntarioTechDirectoryRecord={index:number;type:string;name:string;url:string;route:string;description:string;details:string[];text?:string}
type OntarioTechDirectorySnapshot={sourceUrl?:string;renderedAtUrl?:string;dataProgramTypes?:string;records:OntarioTechDirectoryRecord[]}

export const ontarioTechCatalogUrl='https://ontariotechu.ca/programs/undergraduate/index.php'
export const ontarioTechDataUrl='https://ontariotechu.ca/programs/programs.json'
const clean=(value:string)=>value.replace(/\s+/g,' ').trim()
export const ontarioTechOfficialName=(value:string)=>clean(value).replace(/\*+$/,'').trim()

export const parseOntarioTechDirectorySnapshot=(raw:string):OntarioTechDirectoryRecord[]=>{
  const payload=JSON.parse(raw) as OntarioTechDirectorySnapshot
  if(!Array.isArray(payload.records))throw new Error('Ontario Tech: official rendered directory snapshot has no records array.')
  if(payload.sourceUrl&&canonicalCatalogUrl(payload.sourceUrl)!==canonicalCatalogUrl(ontarioTechDataUrl))throw new Error('Ontario Tech: directory snapshot source URL changed.')
  if(payload.renderedAtUrl&&canonicalCatalogUrl(payload.renderedAtUrl)!==canonicalCatalogUrl(ontarioTechCatalogUrl))throw new Error('Ontario Tech: directory snapshot render URL changed.')
  if(payload.dataProgramTypes&&payload.dataProgramTypes!=='1,3')throw new Error(`Ontario Tech: expected program types 1,3; found ${payload.dataProgramTypes}.`)
  const records=payload.records.map((record,index)=>({index:Number.isInteger(record.index)?record.index:index,type:clean(record.type||''),name:clean(record.name||''),url:canonicalCatalogUrl(record.url),route:clean(record.route||''),description:clean(record.description||''),details:(record.details||[]).map(clean).filter(Boolean),text:clean(record.text||'')}))
  if(records.length!==147)throw new Error(`Ontario Tech: official programs.json undergraduate view changed (${records.length}; expected 147).`)
  if(new Set(records.map(record=>record.url.toLowerCase())).size!==records.length)throw new Error('Ontario Tech: official undergraduate view contains duplicate exact URLs.')
  if(records.some(record=>!record.name||!record.description||!record.details.length))throw new Error('Ontario Tech: rendered directory row is missing its official name, description or detail fields.')
  if(records.some(record=>!['1','1,3'].includes(record.type)))throw new Error('Ontario Tech: unexpected program type outside the official 1/1,3 undergraduate view.')
  if(records.some(record=>record.type==='1'&&record.route!=='Undergraduate'))throw new Error('Ontario Tech: type 1 row no longer maps to Undergraduate.')
  if(records.some(record=>record.type==='1,3'&&record.route!=='College-to-university transfer'))throw new Error('Ontario Tech: type 1,3 row no longer maps to College-to-university transfer.')
  return records
}

export const ontarioTechDegreeType=(record:OntarioTechDirectoryRecord)=>record.details.find(detail=>/\bBachelor\b/i.test(detail))
export const ontarioTechExclusionReason=(record:OntarioTechDirectoryRecord)=>{
  if(/Undergraduate Diploma/i.test(record.name)||record.details.some(detail=>/^Undergraduate Diploma$/i.test(detail)))return'Undergraduate diploma, not a bachelor degree identity'
  if(/^Pre-Engineering$/i.test(record.name))return'One-semester pre-engineering transition program, not a bachelor degree identity'
  if(/\*$/.test(record.name))return'Official directory marks this future program with an asterisk; the exact page states that ministry approval is pending, so it is not imported as an approved current bachelor identity'
  if(!ontarioTechDegreeType(record))return'Official directory row does not publish a bachelor award'
  return null
}
export const ontarioTechCampus=(details:string[])=>{
  const delivery=details.find(detail=>/In-class|Online|Hybrid/i.test(detail))||''
  const campuses=[...delivery.matchAll(/Ontario Tech University, ([^) ,]+(?: [^) ,]+)*)/g)].map(match=>match[1].trim())
  if(/Off-site/i.test(delivery))campuses.push('Off-site')
  return [...new Set(campuses)].join('; ')||'Official directory did not publish a campus'
}
export const ontarioTechDeliveryMode=(details:string[])=>{
  const value=details.find(detail=>/In-class|Online|Hybrid/i.test(detail))||''
  if(/Hybrid/i.test(value)||(/In-class/i.test(value)&&/Online/i.test(value)))return'hybrid' as const
  if(/Online/i.test(value)&&!/In-class/i.test(value))return'online' as const
  if(/In-class/i.test(value))return'on-campus' as const
  return'unknown' as const
}
