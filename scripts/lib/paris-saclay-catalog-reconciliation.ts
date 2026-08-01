export type SaclayLicence={officialName:string;programUrl:string;degreeType:'Licence'}
const decode=(value:string)=>value.replace(/&nbsp;/g,' ').replace(/&amp;/g,'&').replace(/&#039;/g,"'").replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim()
export const parseParisSaclayLicenceDirectory=(html:string):SaclayLicence[]=>{
  const rows=[...html.matchAll(/<article class="licence">([\s\S]*?)<\/article>/g)].map(match=>{
    const href=match[1].match(/<a href="(\/formation\/licence\/[^"]+)"/)?.[1]
    const title=match[1].match(/<h3 class="licence__head__title">([\s\S]*?)<\/h3>/)?.[1]
    const degree=decode(match[1].match(/<p class="licence__head__diplome">([\s\S]*?)<\/p>/)?.[1]||'')
    if(!href||!title||degree!=='Licence')throw new Error('Paris-Saclay official Licence card was malformed.')
    return {officialName:decode(title),programUrl:new URL(href,'https://www.universite-paris-saclay.fr').toString(),degreeType:'Licence' as const}
  })
  if(rows.length!==19)throw new Error(`Paris-Saclay official Licence directory expected 19 cards, found ${rows.length}.`)
  return rows
}
