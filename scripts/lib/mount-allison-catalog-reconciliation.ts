import { canonicalCatalogUrl } from './catalog-reconciliation'

export type MountAllisonDirectoryRow={officialName:string;programUrl:string;description:string}
const decode=(value:string)=>value.replace(/&nbsp;|&#160;/gi,' ').replace(/&amp;/gi,'&').replace(/&quot;/gi,'"').replace(/&#0*39;|&apos;/gi,"'").replace(/&rsquo;|&#8217;/gi,'’')
const text=(value:string)=>decode(value.replace(/<script\b[\s\S]*?<\/script>/gi,' ').replace(/<style\b[\s\S]*?<\/style>/gi,' ').replace(/<[^>]+>/g,' ')).replace(/\s+/g,' ').trim()

export const parseMountAllisonDirectory=(html:string,catalogUrl:string)=>{
  const byUrl=new Map<string,MountAllisonDirectoryRow>()
  for(const match of html.matchAll(/<div class=["']flip-card__back["']>[\s\S]*?<div class=["']flip-card__title["']>([\s\S]*?)<\/div>[\s\S]*?<div class=["']flip-card__content["']>([\s\S]*?)<\/div>[\s\S]*?<a class=["']flip-card__link["'] href=["']([^"']+)["']/gi)){
    const row={officialName:text(match[1]),description:text(match[2]),programUrl:canonicalCatalogUrl(new URL(decode(match[3]),catalogUrl).toString())}
    byUrl.set(row.programUrl,row)
  }
  if(byUrl.size!==54)throw new Error(`Mount Allison: complete official directory yielded ${byUrl.size} unique program cards; expected the confirmed 54-card denominator.`)
  return [...byUrl.values()]
}

export const parseMountAllisonDegreeOptions=(html:string)=>{
  const title=text(html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1]||'')
  const start=html.search(/field--name-field-degree-options-list/i)
  const end=start<0?-1:html.indexOf('</div>\n\n  </div>',start)
  const block=start<0?'':html.slice(start,end>start?end:start+4_000)
  const options=[...block.matchAll(/<div class=["']field__item["']>([\s\S]*?)<\/div>/gi)].map(match=>text(match[1])).filter(Boolean)
  return {title,options}
}
