export type ParisCiteFacet='Licence'|'Double licence'|'Licence Bidisciplinaire'|'Bachelor Universitaire de Technologie'|'PASS / LAS'|'Diplôme de formation générale santé'|'Diplôme d’État'
export type ParisCiteCatalogRow={officialName:string;programUrl:string;degreeType:string;facet:ParisCiteFacet}

const entities:Record<string,string>={amp:'&',apos:"'",quot:'"',nbsp:' ',eacute:'é',Eacute:'É',egrave:'è',Egrave:'È',ecirc:'ê',agrave:'à',acirc:'â',ocirc:'ô',ouml:'ö',ugrave:'ù',ucirc:'û',ccedil:'ç',iuml:'ï',rsquo:"'",laquo:'«',raquo:'»'}
const decode=(value:string)=>value.replace(/&#(x?[0-9a-f]+);/gi,(_,code)=>String.fromCodePoint(code[0].toLowerCase()==='x'?Number.parseInt(code.slice(1),16):Number(code))).replace(/&([a-z]+);/gi,(whole,name)=>entities[name]??whole).replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim()

const exactTotals:Record<Exclude<ParisCiteFacet,'Diplôme d’État'>,number>={
  'Licence':32,'Double licence':16,'Licence Bidisciplinaire':6,'Bachelor Universitaire de Technologie':7,'PASS / LAS':2,'Diplôme de formation générale santé':1,
}

export const parseParisCiteFacetPages=(facet:Exclude<ParisCiteFacet,'Diplôme d’État'>,pages:string[]):ParisCiteCatalogRow[]=>{
  const rows=pages.flatMap(html=>[...html.matchAll(/class="ametys-search-results__item-title"[^>]*>\s*<a href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)].map(match=>({officialName:decode(match[2]),programUrl:new URL(match[1],'https://odf.u-paris.fr').toString(),degreeType:facet,facet})))
  if(rows.length!==exactTotals[facet])throw new Error(`Paris Cité ${facet} expected ${exactTotals[facet]} official results, found ${rows.length}.`)
  if(new Set(rows.map(row=>row.programUrl)).size!==rows.length)throw new Error(`Paris Cité ${facet} contains duplicate result URLs.`)
  return rows
}

export const parseParisCiteStateDiplomaPages=(pages:string[])=>{
  const rows=pages.flatMap(html=>[...html.matchAll(/class="ametys-search-results__item-title"[^>]*>\s*<a href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)].map(match=>({officialName:decode(match[2]),programUrl:new URL(match[1],'https://odf.u-paris.fr').toString(),degreeType:"Diplôme d'État",facet:'Diplôme d’État' as const})))
  if(rows.length!==13)throw new Error(`Paris Cité Diplôme d’État expected 13 official results, found ${rows.length}.`)
  if(new Set(rows.map(row=>row.programUrl)).size!==13)throw new Error('Paris Cité Diplôme d’État contains duplicate result URLs.')
  return rows
}
