import { canonicalCatalogUrl } from './catalog-reconciliation'

export type EpflBachelorRow={officialName:string;programUrl:string}

const decode=(value:string)=>value.replace(/&nbsp;|&#160;/gi,' ').replace(/&amp;/gi,'&').replace(/&quot;/gi,'"').replace(/&#0*39;|&apos;/gi,"'").replace(/&#8217;|&rsquo;/gi,'’')
const text=(value:string)=>decode(value.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim())

export const parseEpflBachelorPrograms=(html:string,catalogUrl:string)=>{
  const heading=html.search(/<h1[^>]*>[\s\S]*?Bachelor(?:&#8217;|’|'|&rsquo;)?s programs[\s\S]*?<\/h1>/i)
  if(heading<0)throw new Error('EPFL: official Bachelor’s programs heading was not found.')
  const footer=html.indexOf('<footer',heading)
  const scope=html.slice(heading,footer>heading?footer:undefined)
  const rows=new Map<string,EpflBachelorRow>()
  for(const match of scope.matchAll(/<a[^>]+href=["']([^"']*\/education\/bachelor\/programs\/([^"'#?]+)\/?)['"][^>]*>([\s\S]*?)<\/a>/gi)){
    const url=canonicalCatalogUrl(new URL(decode(match[1]),catalogUrl).toString())
    if(url===canonicalCatalogUrl(catalogUrl))continue
    const officialName=text(match[3])
    if(!officialName)continue
    const current=rows.get(url)
    if(current&&current.officialName!==officialName)throw new Error(`EPFL: conflicting names for ${url}: ${current.officialName} / ${officialName}.`)
    rows.set(url,{officialName,programUrl:url})
  }
  const result=[...rows.values()]
  if(result.length!==13)throw new Error(`EPFL: Bachelor’s programs list changed (${result.length}; expected 13).`)
  return result
}
