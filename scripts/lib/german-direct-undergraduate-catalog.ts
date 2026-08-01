import { canonicalCatalogUrl } from './catalog-reconciliation'

export type GermanDirectInstitution='kit'|'potsdam'
export type GermanDirectRow={officialName:string;programUrl:string;routeType:string}

const decode=(value:string)=>value.replace(/&amp;/gi,'&').replace(/&nbsp;|&#160;/gi,' ').replace(/&auml;/gi,'ä').replace(/&ouml;/gi,'ö').replace(/&uuml;/gi,'ü').replace(/&Auml;/g,'Ä').replace(/&Ouml;/g,'Ö').replace(/&Uuml;/g,'Ü').replace(/&szlig;/gi,'ß').replace(/&#39;|&apos;/gi,"'").replace(/&quot;/gi,'"').replace(/&#(\d+);/g,(_match,code:string)=>String.fromCodePoint(Number(code)))
export const germanCatalogText=(value:string)=>decode(value.replace(/<script\b[\s\S]*?<\/script>/gi,' ').replace(/<style\b[\s\S]*?<\/style>/gi,' ').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim())

export const parseGermanDirectDirectory=(institution:GermanDirectInstitution,html:string,catalogUrl:string):GermanDirectRow[]=>{
  const rows:GermanDirectRow[]=[]
  for(const match of html.matchAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)){
    const programUrl=canonicalCatalogUrl(new URL(decode(match[1]),catalogUrl).toString())
    const path=new URL(programUrl).pathname
    if(institution==='kit'){
      if(!/\/vorstudium\/bachelor-[^/]+\.php$/.test(path)||/\/bachelor-bereich\d+\.php$/.test(path))continue
      rows.push({officialName:germanCatalogText(match[2]),programUrl,routeType:'Bachelor'})
      continue
    }
    const route=path.match(/\/studium\/studienangebot\/(bachelor\/(ein-fach-bachelor|zwei-fach-bachelor)|lehramt\/bachelor)\//)
    if(!route)continue
    rows.push({officialName:germanCatalogText(match[2]),programUrl,routeType:route[1]==='lehramt/bachelor'?'Bachelor of Education':route[2]==='zwei-fach-bachelor'?'Two-subject bachelor':'Single-subject bachelor'})
  }
  const byUrl=new Map<string,GermanDirectRow>()
  for(const row of rows){
    if(!row.officialName)continue
    const prior=byUrl.get(row.programUrl)
    if(prior&&prior.officialName!==row.officialName){
      const normalizeDegreeSuffix=(value:string)=>value.replace(/\s+(?:B\.?Sc\.?|B\.?A\.?)$/i,'').trim()
      if(normalizeDegreeSuffix(prior.officialName)!==normalizeDegreeSuffix(row.officialName))throw new Error(`Conflicting official names for ${row.programUrl}`)
      byUrl.set(row.programUrl,prior.officialName.length>=row.officialName.length?prior:row)
    }else byUrl.set(row.programUrl,row)
  }
  return [...byUrl.values()]
}

const capture=(plain:string,label:string,nextLabels:string[])=>{
  const stop=nextLabels.map(value=>value.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('|')
  return plain.match(new RegExp(`${label}\\s*:?\\s*(.+?)(?=\\s+(?:${stop})(?:\\s*:|\\s)|$)`,'i'))?.[1]?.trim()||''
}

export const parseGermanDirectProgram=(html:string)=>{
  const plain=germanCatalogText(html)
  const labels=['Abschlussart','Abschluss','Regelstudienzeit','Leistungspunkte','Unterrichtssprache','Lehrsprache','Zulassungsbeschränkung','Studienbeginn','Bewerbungsfrist','Besondere Zugangsvoraussetzungen','Campus','Zulassungsinformation','Gebühren & Beiträge','Semestergebühren und -beiträge','Studiengebühren','BEWERBUNG & IMMATRIKULATION','Inhalt des Studiums']
  const degree=capture(plain,'(?:Abschlussart|Abschluss)',labels.filter(value=>!['Abschlussart','Abschluss'].includes(value)))
  const teachingLanguage=capture(plain,'(?:Unterrichtssprache|Lehrsprache)',labels.filter(value=>!['Unterrichtssprache','Lehrsprache'].includes(value)))
  const duration=capture(plain,'Regelstudienzeit',labels.filter(value=>value!=='Regelstudienzeit'))
  const specialAccess=capture(plain,'Besondere Zugangsvoraussetzungen',labels.filter(value=>value!=='Besondere Zugangsvoraussetzungen'))
  const tuitionStatement=plain.match(/Studiengebühren\s*:\s*(ja|nein|[^.]{1,120})/i)?.[1]?.trim()||''
  if(!/Bachelor|Staatsexamen|Erste Juristische Prüfung/i.test(degree))throw new Error(`Exact page does not publish an undergraduate credential: ${degree||'missing degree'}`)
  return {plain,degree,teachingLanguage,duration,specialAccess,tuitionStatement}
}
