import { canonicalCatalogUrl } from './catalog-reconciliation'

export type DcuUndergraduateRow={officialName:string;programUrl:string;school:string}

const decode=(value:string)=>value.replace(/&nbsp;|&#160;/gi,' ').replace(/&amp;/gi,'&').replace(/&quot;/gi,'"').replace(/&#0*39;|&apos;/gi,"'").replace(/&gt;/gi,'>').replace(/&lt;/gi,'<')
const text=(value:string)=>decode(value.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim())

export const parseDcuUndergraduateRows=(html:string,catalogUrl:string)=>{
  const start=html.search(/id=["']tab-99371-1["']/i)
  const end=html.search(/id=["']tab-99371-2["']/i)
  if(start<0||end<=start)throw new Error('DCU: undergraduate course-list tab boundaries were not found.')
  const scope=html.slice(start,end)
  const markers=[...scope.matchAll(/<div\s+class=["'][^"']*\bviews-row\b[^"']*["'][^>]*>/gi)]
  const rows:DcuUndergraduateRow[]=[]
  for(const [index,marker] of markers.entries()){
    const body=scope.slice(marker.index!,markers[index+1]?.index??scope.length)
    if(!/views-field-field-undergraduate-postgraduate[\s\S]*?>\s*Undergraduate\s*</i.test(body))continue
    const anchor=body.match(/views-field-title[\s\S]*?<a\s+[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/i)
    const school=body.match(/views-field-field-school[\s\S]*?<div\s+class=["']field-content["'][^>]*>([\s\S]*?)<\/div>/i)?.[1]
    if(!anchor||!school)throw new Error('DCU: one undergraduate course card lacks its official title, URL or school.')
    rows.push({officialName:text(anchor[2]),programUrl:canonicalCatalogUrl(new URL(decode(anchor[1]),catalogUrl).toString()),school:text(school)})
  }
  if(rows.length!==86)throw new Error(`DCU: undergraduate directory changed (${rows.length} cards; expected 86).`)
  return rows
}
