import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import {
  catalogSlug,
  catalogSubjectAreas,
  importCatalogReconciliation,
  type CatalogExclusion,
  type CatalogReconciliation,
} from '../lib/catalog-reconciliation'
import type { UndergraduateProgramIdentity } from '../../src/types'

type BrowserRecord={
  name:string
  links:Array<{text:string;href:string}>
  text:string
}

type BrowserEvidence={
  sourceUrl:string
  checkedAt:string
  filter:string
  page:number
  cumulativeRenderedCount:number
  records:BrowserRecord[]
}

const root=process.cwd()
const schoolId='catalog-united-states-26'
const schoolName='University of Massachusetts Amherst'
const catalogUrl='https://www.umass.edu/gateway/academics/explore-our-programs'
const evidencePath=resolve(root,'docs/catalog-evidence/united-states/umass-amherst/undergraduate-programs.browser.json')
const bachelorDegrees=new Set(['B.A.','B.B.A.','B.F.A.','B.Mus.','B.S.'])
const explicitExclusions:Record<string,string>={
  'Arboriculture and Community Forest Management':'Associate degree only in the official filtered card.',
  'Landscape Contracting':'Associate degree only in the official filtered card.',
  'Pre-Medical, Pre-Health':'Pre-professional advising pathway, not a standalone bachelor award.',
  'Sustainable Horticulture':'Associate degree only in the official filtered card.',
  'Turfgrass Management':'Associate degree only in the official filtered card.',
}
const correctedProgramUrls:Record<string,string>={
  'Electrical and Computer Engineering':'https://www.umass.edu/engineering/academics/programs',
}

const extract=(text:string,label:string,nextLabel?:string)=>{
  const end=nextLabel?`\\s+${nextLabel}\\s+`:'$'
  return (text.match(new RegExp(`${label}\\s+(.+?)${end}`))||[])[1]?.trim()||''
}

const evidence=JSON.parse(await readFile(evidencePath,'utf8')) as BrowserEvidence
if(evidence.filter!=='Level of Study = Undergraduate')throw new Error(`${schoolId}: browser evidence did not use the official Undergraduate filter.`)
if(evidence.cumulativeRenderedCount!==evidence.records.length)throw new Error(`${schoolId}: rendered count differs from evidence records.`)

const records:UndergraduateProgramIdentity[]=[]
const exclusions:CatalogExclusion[]=[]
for(const card of evidence.records){
  const rawUrl=correctedProgramUrls[card.name]||card.links.find(link=>link.text==='Visit Site')?.href
  const url=rawUrl?.replace(/^http:\/\//,'https://')
  if(!url)throw new Error(`${schoolId}: ${card.name} has no official detail link.`)
  const degreeTypes=extract(card.text,'Degree Type','Method').split(',').map(value=>value.trim()).filter(Boolean)
  const delivery=extract(card.text,'Method').split(',').map(value=>value.trim()).filter(Boolean)
  if(explicitExclusions[card.name]){
    exclusions.push({officialName:card.name,url,reason:explicitExclusions[card.name]})
    continue
  }
  const applicableDegrees=degreeTypes.filter(degree=>bachelorDegrees.has(degree))
  // These two live cards omit the degree label, but their exact official URLs and
  // titles explicitly identify the current bachelor's major/BS award.
  if(card.name==='Film Studies'&&!applicableDegrees.length)applicableDegrees.push('Bachelor major')
  if(card.name==='Statistics and Data Science'&&!applicableDegrees.length)applicableDegrees.push('B.S.')
  if(!applicableDegrees.length)throw new Error(`${schoolId}: unresolved degree semantics for ${card.name}: ${degreeTypes.join(', ')||'none'}`)
  for(const degree of applicableDegrees){
    const suffix=applicableDegrees.length>1?` (${degree})`:''
    const officialName=`${card.name}${suffix}`
    const keyUrl=new URL(url)
    keyUrl.searchParams.set('pathfinderProgram',card.name)
    keyUrl.searchParams.set('pathfinderDegree',degree)
    const key=keyUrl.toString()
    records.push({
      id:`program-${schoolId}-${catalogSlug(`${card.name}-${degree}`)}`,
      schoolId,
      officialName,
      degreeType:degree,
      subjectAreas:catalogSubjectAreas(card.name),
      programUrl:url,
      sourceUrl:evidence.sourceUrl,
      sourceName:'UMass Amherst official Explore Our Programs directory',
      checkedAt:evidence.checkedAt,
      status:'verified-identity',
      discoveryMethod:'official-course-catalog',
      confidence:correctedProgramUrls[card.name]?0.98:degreeTypes.length?0.995:0.98,
      note:`Official Undergraduate-filtered card. Delivery: ${delivery.join(', ')||'not stated in card'}.${correctedProgramUrls[card.name]?' The rendered card carried a stale external link; programUrl was corrected to the current official college programme directory.':''}`,
      canonicalProgramKey:key,
      catalogAcademicYear:'Current official catalog',
      catalogSourceUrl:catalogUrl,
      campus:'Amherst',
      attendanceMode:'full-time',
      deliveryMode:delivery.some(value=>value==='Online')&&!delivery.some(value=>value==='On-Campus')?'online':'on-campus',
      currentStatus:'current',
    })
  }
}

const result:CatalogReconciliation={
  schoolId,
  schoolName,
  catalogUrl,
  expectedDomains:['umass.edu','isenberg.umass.edu','cics.umass.edu','geo.umass.edu','abet.org'],
  catalogAcademicYear:'Current official catalog',
  platform:'UMass Amherst official cumulative Drupal programme directory',
  sourceUrls:[evidence.sourceUrl,...evidence.records.flatMap(card=>card.links.map(link=>link.href))],
  checkedAt:evidence.checkedAt,
  discoveredCount:records.length+exclusions.length,
  records,
  exclusions,
  unresolved:[],
  methodology:'Applied the official Level of Study = Undergraduate filter, advanced to the final cumulative page, and reconciled every rendered card. Multi-degree cards are represented as exact bachelor-award variants; associate-only and non-award advising paths are explicitly excluded.',
  note:`${evidence.records.length} official filtered cards reconciled to ${records.length} bachelor identities and ${exclusions.length} explicit exclusions with zero unresolved.`,
}

await importCatalogReconciliation(result)
process.stdout.write(`${schoolId}: ${result.discoveredCount} discovered = ${records.length} verified + ${exclusions.length} excluded + 0 unresolved.\n`)
