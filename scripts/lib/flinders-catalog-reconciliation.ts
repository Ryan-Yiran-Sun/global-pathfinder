import { canonicalCatalogUrl, normalizeCatalogText } from './catalog-reconciliation'

export type FlindersCourseGroup={heading:string;items:Array<{url:string;title:string}>}
export type FlindersCourseEvidence={sourceUrl:string;checkedAt:string;groups:FlindersCourseGroup[]}

const namedMajorTitles=new Set([
  'Spanish',
  'TESOL (Teaching English to Speakers of Other Languages)',
])

export const flindersUndergraduateIdentityType=(title:string)=>{
  if(/^Major\b/i.test(title)||namedMajorTitles.has(title))return 'Undergraduate major' as const
  if(/\bBachelor\b/i.test(title)||title==='Medical Science / Engineering (Biomedical) (Honours)')return 'Bachelor degree' as const
  return null
}

export const canonicalFlindersProgramUrl=(value:string)=>{
  const url=new URL(canonicalCatalogUrl(value))
  url.hash=''
  url.hostname=url.hostname.replace(/^flinders\.edu\.au$/,'www.flinders.edu.au')
  return url.toString().replace(/\/$/,'')
}

export const reconcileFlindersCourseGroups=(evidence:FlindersCourseEvidence)=>{
  const expectedHeadings=['Undergraduate','Majors','Honours','Graduate','Postgraduate','Higher degree by research']
  if(evidence.groups.map(group=>group.heading).join('|')!==expectedHeadings.join('|'))throw new Error(`Flinders: official course-list groups changed: ${evidence.groups.map(group=>group.heading).join(', ')}`)
  const discoveredCount=evidence.groups.reduce((sum,group)=>sum+group.items.length,0)
  if(discoveredCount<400)throw new Error(`Flinders: official all-study-areas directory unexpectedly collapsed to ${discoveredCount} displayed rows.`)
  const rowKeys=new Set<string>()
  for(const group of evidence.groups)for(const item of group.items){
    const key=`${group.heading}::${normalizeCatalogText(item.title)}::${canonicalFlindersProgramUrl(item.url)}`
    if(rowKeys.has(key))throw new Error(`Flinders: duplicate official row inside ${group.heading}: ${item.title}`)
    rowKeys.add(key)
  }
  return {discoveredCount,groups:evidence.groups.map(group=>({...group,items:group.items.map(item=>({...item,url:canonicalFlindersProgramUrl(item.url)}))}))}
}
