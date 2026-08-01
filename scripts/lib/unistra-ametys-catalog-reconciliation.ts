export type UnistraLicence={officialName:string;programUrl:string;degreeType:'Licence'}
const decode=(value:string)=>value.replace(/&eacute;/g,'é').replace(/&Eacute;/g,'É').replace(/&agrave;/g,'à').replace(/&ocirc;/g,'ô').replace(/&iuml;/g,'ï').replace(/&ccedil;/g,'ç').replace(/&rsquo;|&#039;/g,"'").replace(/&amp;/g,'&').replace(/&nbsp;/g,' ').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim()
export const parseUnistraLicencePages=(pages:string[]):UnistraLicence[]=>{
 const rows=pages.flatMap(html=>[...html.matchAll(/<article>([\s\S]*?)<\/article>/g)].map(match=>{
  const head=match[1].match(/<h3><a href="([^"]+)"[^>]*>([\s\S]*?)<\/a><\/h3>/)
  const degree=match[1].match(/class="degree"[\s\S]*?<a[^>]*>([\s\S]*?)<\/a>/)?.[1]
  if(!head||decode(degree||'')!=='Licence')throw new Error('Unistra Licence result card malformed or facet leakage detected.')
  return {officialName:decode(head[2]),programUrl:new URL(head[1],'https://formations.unistra.fr').toString(),degreeType:'Licence' as const}
 }))
 if(rows.length!==41)throw new Error(`Unistra official Licence facet expected 41 results, found ${rows.length}.`)
 if(new Set(rows.map(row=>row.programUrl)).size!==rows.length)throw new Error('Unistra Licence result pages contain duplicate identities.')
 return rows
}
