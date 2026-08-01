export type WordPressProgramRow={
  id:number
  slug:string
  type:string
  link:string
  title:{rendered:string}
  degrees?:number[]
  majors?:number[]
  faculty?:number[]
  class_list?:string[]
}
export type WordPressEnvelope={body:WordPressProgramRow[];status:number;headers:Record<string,string|number>}
export type WordPressTaxonomyRow={id:number;name:string;slug:string;count:number}
export type WordPressTaxonomyEnvelope={body:WordPressTaxonomyRow[];status:number;headers:Record<string,string|number>}

const entityMap:Record<string,string>={'&amp;':'&','&#038;':'&','&#8211;':'–','&#8212;':'—','&#8217;':'’','&quot;':'"','&#039;':"'",'&apos;':"'"}
export const decodeWordPressTitle=(value:string)=>value.replace(/&(?:amp|quot|apos|#038|#039|#8211|#8212|#8217);/g,match=>entityMap[match]||match).replace(/<[^>]+>/g,'').trim()
export const wordPressTotal=(envelope:Pick<WordPressEnvelope,'headers'>)=>Number(envelope.headers['X-WP-Total']||envelope.headers['x-wp-total']||0)
export const wordPressTotalPages=(envelope:Pick<WordPressEnvelope,'headers'>)=>Number(envelope.headers['X-WP-TotalPages']||envelope.headers['x-wp-totalpages']||0)

const assertEnvelopeBasics=(envelope:Pick<WordPressEnvelope,'status'|'headers'|'body'>)=>{
  if(envelope.status!==200)throw new Error(`WordPress REST envelope returned status ${envelope.status}.`)
  const total=wordPressTotal(envelope)
  const pages=wordPressTotalPages(envelope)
  if(!Number.isInteger(total)||total<=0||!Number.isInteger(pages)||pages<=0)throw new Error(`WordPress REST response has an invalid denominator (${total} total, ${pages} pages).`)
  if(!Array.isArray(envelope.body))throw new Error('WordPress REST response body is not an array.')
}

export const assertCompleteWordPressEnvelope=(envelope:WordPressEnvelope)=>{
  assertEnvelopeBasics(envelope)
  const total=wordPressTotal(envelope)
  const pages=wordPressTotalPages(envelope)
  if(pages!==1)throw new Error(`WordPress REST response does not prove a one-page complete denominator (${total} total, ${pages} pages).`)
  if(!Array.isArray(envelope.body)||envelope.body.length!==total)throw new Error(`WordPress REST response contains ${envelope.body?.length||0} rows but declares ${total}.`)
  if(new Set(envelope.body.map(row=>row.id)).size!==total)throw new Error('WordPress REST response contains duplicate post IDs.')
}

export const assertCompleteWordPressEnvelopes=(envelopes:WordPressEnvelope[])=>{
  if(!envelopes.length)throw new Error('WordPress REST collection has no pages.')
  envelopes.forEach(assertEnvelopeBasics)
  const total=wordPressTotal(envelopes[0])
  const pages=wordPressTotalPages(envelopes[0])
  if(envelopes.length!==pages)throw new Error(`WordPress REST collection contains ${envelopes.length} page envelopes but declares ${pages}.`)
  for(const envelope of envelopes){
    if(wordPressTotal(envelope)!==total||wordPressTotalPages(envelope)!==pages)throw new Error('WordPress REST pagination denominator changed between pages.')
  }
  const rows=envelopes.flatMap(envelope=>envelope.body)
  if(rows.length!==total)throw new Error(`WordPress REST paginated collection contains ${rows.length} rows but declares ${total}.`)
  if(new Set(rows.map(row=>row.id)).size!==total)throw new Error('WordPress REST paginated collection contains duplicate post IDs.')
  return rows
}
