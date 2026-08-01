const decode=(value:string)=>value
  .replace(/&amp;/g,'&')
  .replace(/&#039;|&apos;/g,"'")
  .replace(/&quot;/g,'"')
  .replace(/&nbsp;/g,' ')

export type FranceBusinessProgram={officialName:string;degreeType:string;programUrl:string}

export const parseHecBachelorDirectory=(html:string):FranceBusinessProgram[]=>{
  if(!/(?:Bachelor of Arts (?:&amp;|&) Science|Bachelor in Data),?\s+Society/i.test(html)||!/Bocconi/i.test(html))throw new Error('HEC official BaSc identity markers were not found.')
  return [{
    officialName:'Bachelor of Arts and Sciences in Data, Society & Organisations',
    degreeType:'Bachelor of Arts and Sciences (BaSc)',
    programUrl:'https://www.hec.edu/en/basc-data-society-organisations',
  }]
}

export const parseEmlyonBachelorDirectory=(html:string):FranceBusinessProgram[]=>{
  const links=[...html.matchAll(/href="([^"]+)"[^>]*>([\s\S]{0,220}?)<\/a>/gi)]
    .map(match=>({url:new URL(decode(match[1]),'https://em-lyon.com').toString(),label:decode(match[2].replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim())}))
  const expected=[
    {path:'/en/student/bachelor/global-bba',officialName:'Global Bachelor in Business Administration',degreeType:'Global BBA'},
    {path:'/en/student/bachelor/bsc-data-science',officialName:'Bachelor of Science in Data Science for Responsible Business',degreeType:'Bachelor of Science (BSc)'},
  ]
  return expected.map(program=>{
    const link=links.find(item=>new URL(item.url).pathname.replace(/\/$/,'')===program.path)
    if(!link)throw new Error(`emlyon directory is missing current program link ${program.path}.`)
    return {...program,programUrl:link.url.replace(/\/$/,'')}
  })
}

export const parseEssecBachelorDirectory=(html:string):FranceBusinessProgram[]=>{
  const required:[string,string,string][]=[
    ['ESSEC Global BBA','Global BBA','https://essec.edu/en/program/global-bba-international/'],
    ['Bachelor ACT','Bachelor','https://essec.edu/fr/programme/bachelor-act/'],
    ['Bachelor HEPTA','Bachelor','https://essec.edu/fr/programme/bachelor-hepta/'],
    ['BSc in Artificial Intelligence, Data & Management Sciences','Bachelor of Science (BSc)','https://essec.edu/en/program/bsc-artificial-intelligence-data-management-sciences-international/'],
    ['International Program in Business Administration (IPBA)','Bachelor double-degree pathway','https://essec.edu/en/program/international-program-in-business-administration-ipba/'],
  ]
  return required.map(([officialName,degreeType,programUrl])=>{
    const marker=officialName.replace(/&/g,'(?:&|\\u0026|&amp;)')
    if(!new RegExp(marker.replace(/[()]/g,'\\$&'),'i').test(html))throw new Error(`ESSEC official Bachelor directory is missing ${officialName}.`)
    return {officialName,degreeType,programUrl}
  })
}

export const parseSkemaUndergraduateDirectory=(markdown:string):FranceBusinessProgram[]=>{
  const section=markdown.match(/## \[Undergraduate programmes\][\s\S]+?(?=\n## \[Grande Ecole)/)?.[0]
  if(!section)throw new Error('SKEMA official undergraduate directory section was not found.')
  const rows=[...section.matchAll(/^\*\s+### \[([^\]]+)\]\((https?:\/\/www\.skema\.edu\/en\/programmes\/[^)]+)\)/gm)]
  if(rows.length!==6)throw new Error(`SKEMA undergraduate directory expected 6 official rows, found ${rows.length}.`)
  const degreeTypes:Record<string,string>={
    'ESDHEM':'Undergraduate Licence/preparatory pathway',
    'Global BBA - Bachelor in Management':'Global BBA',
    'Global BBA - Bachelor in Management in Dubai':'Global BBA (Dubai route)',
    'Graduação em Relações Internacionais':'Bachelor degree',
    'Bachelor in Management and Engineering Sciences':'Bachelor, Grade de Licence',
    'BBA in International Business':'Bachelor of Business Administration (BBA)',
  }
  return rows.map(row=>({officialName:row[1].trim(),degreeType:degreeTypes[row[1].trim()]||'Bachelor degree',programUrl:row[2].replace(/^http:/,'https:')}))
}
