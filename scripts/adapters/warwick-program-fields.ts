import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ProgramRequirementEvidence, UndergraduateProgramIdentity } from '../../src/types'
import { currentHongKongDate } from '../lib/catalog-reconciliation'
import { importRequirementReconciliation } from '../lib/requirement-reconciliation'

type Snapshot = { records: UndergraduateProgramIdentity[]; catalogs?: Array<{ schoolId: string; status: string; verifiedCount: number }> }
type PageIndex = { records: Array<{ programUrl: string; path: string }> }
const schoolId = 'warwick'
const schoolName = 'University of Warwick'
const root = process.cwd()
const checkedAt = currentHongKongDate()
const fields: ProgramRequirementEvidence['field'][] = ['academic', 'subject-prerequisites', 'language', 'portfolio-interview', 'application-rounds']
const hash = (value: string) => createHash('sha1').update(value).digest('hex').slice(0, 12)

const text = (value: string) => value
  .replace(/<script[\s\S]*?<\/script>/gi, ' ')
  .replace(/<style[\s\S]*?<\/style>/gi, ' ')
  .replace(/&nbsp;|&#160;/g, ' ')
  .replace(/&amp;/g, '&')
  .replace(/&#39;|&apos;/g, "'")
  .replace(/<[^>]+>/g, ' ')
  .replace(/\s+/g, ' ')
  .trim()

const section = (html: string, id: string) => html.match(new RegExp(`<section[^>]*id=["']${id}["'][^>]*>([\\s\\S]*?)<\\/section>`, 'i'))?.[1] || ''
const headingSection = (html: string, id: string) => html.match(new RegExp(`<h2[^>]*id=["']${id}["'][^>]*>[\\s\\S]*?<\\/h2>([\\s\\S]*?)(?=<h2\\b|$)`, 'i'))?.[1] || ''
const firstParagraphAfter = (html: string, heading: RegExp) => {
  const start = html.search(heading)
  if (start < 0) return ''
  for (const match of html.slice(start).matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)) {
    const value = text(match[1])
    if (value) return value
  }
  return ''
}

export type WarwickCourseFields = {
  standard: boolean
  aLevel: string
  ib: string
  languageBand: string
  entryText: string
  selection: 'portfolio' | 'selection-day' | 'interview' | 'none' | 'not-published'
  selectionDetail: string
  applicationRoute: 'UCAS' | 'direct' | 'not-published'
}

export const parseWarwickCourseFields = (html: string): WarwickCourseFields => {
  const aLevelPanel = section(html, 'alevel-reqs-tab')
  const ibPanel = section(html, 'ib-reqs-tab')
  const languagePanel = section(html, 'language-reqs-tab')
  const faqPanel = section(html, 'faq-reqs-tab')
  const entryText = text(headingSection(html, 'entry-requirements'))
  const pageText = text(html)
  const aLevel = firstParagraphAfter(aLevelPanel, /A level typical offer/i)
  const ib = firstParagraphAfter(ibPanel, /International Baccalaureate \(IB\) typical offer/i)
  const languageBand = text(languagePanel).match(/This course requires:\s*Band\s*([A-C])/i)?.[1] || ''
  let selection: WarwickCourseFields['selection'] = 'not-published'
  let selectionDetail = 'The exact course page does not publish a portfolio, audition or interview statement.'
  if (/request a Portfolio from you, consisting of creative work, a video and a written answer/i.test(pageText)) {
    selection = 'portfolio'; selectionDetail = 'Applicants meeting the initial requirements are asked for a portfolio consisting of creative work, a video and a written response to a set question; the decision uses the portfolio and the other UCAS evidence.'
  } else if (/shortlisted applicants will be invited to a Selection Day[\s\S]{0,240}group task and interview/i.test(pageText)) {
    selection = 'selection-day'; selectionDetail = 'Shortlisted applicants must attend a Selection Day including a group task and interview; it is a compulsory part of final selection.'
  } else {
    const interviewMatch = pageText.match(/Applicants are normally interviewed by the course selector[^.]*\./i)
      || pageText.match(/application will be reviewed[^.]*interview[^.]*\.[\s\S]{0,180}interview will consist of[^.]*\./i)
      || pageText.match(/if invited to interview, you will be assessed in a group discussion exercise and a written task/i)
    if (interviewMatch) {
      selection = 'interview'; selectionDetail = interviewMatch[0]
    } else if (/does not typically interview applicants/i.test(text(faqPanel)) || /no requirement to provide a portfolio as part of your UCAS application/i.test(pageText)) {
      selection = 'none'; selectionDetail = /no requirement to provide a portfolio/i.test(pageText) ? 'The exact course page explicitly states that no portfolio is required as part of the UCAS application, and it publishes no separate audition requirement.' : 'The exact course page states that Warwick does not typically interview applicants; offers use the UCAS application, predicted/achieved grades, personal statement and school reference.'
    }
  }
  const applicationRoute = /Apply via UCAS|apply for undergraduate courses through[^.]*UCAS/i.test(pageText) ? 'UCAS' : /How to apply\s+Apply online/i.test(pageText) ? 'direct' : 'not-published'
  return { standard: Boolean(aLevel && ib && languageBand), aLevel, ib, languageBand, entryText, selection, selectionDetail, applicationRoute }
}

const hasSubjectPrerequisite = (offer: string) => /including|in (?:Higher Level )?(?:Mathematics|Maths|Physics|Chemistry|Biology|English|French|German|Italian|Spanish|Latin|Greek)|with (?:Mathematics|Maths|Physics|Chemistry|Biology)/i.test(offer)

const main = async () => {
  const snapshot = JSON.parse(await readFile(resolve(root, 'src/data/program-identities.verified.json'), 'utf8')) as Snapshot
  const identities = snapshot.records.filter((record) => record.schoolId === schoolId)
  const catalog = snapshot.catalogs?.find((record) => record.schoolId === schoolId)
  if (!catalog || catalog.status !== 'complete' || catalog.verifiedCount !== 192 || identities.length !== 192) throw new Error(`${schoolName}: complete 192-record catalogue required.`)
  const index = JSON.parse(await readFile(resolve(root, 'docs/requirement-evidence/warwick/index.json'), 'utf8')) as PageIndex
  const pages = new Map(await Promise.all(index.records.map(async (record) => [record.programUrl, await readFile(resolve(root, record.path), 'utf8')] as const)))
  const records: ProgramRequirementEvidence[] = []
  let standardIdentities = 0
  let nonStandardIdentities = 0
  for (const identity of identities) {
    const html = pages.get(identity.programUrl)
    if (!html) throw new Error(`${schoolName}: cached exact page missing for ${identity.officialName}.`)
    const parsed = parseWarwickCourseFields(html)
    if (parsed.standard) standardIdentities += 1
    else nonStandardIdentities += 1
    const common = { schoolId, officialName: identity.officialName, programUrl: identity.programUrl, canonicalProgramKey: identity.canonicalProgramKey || identity.programUrl, audience: 'international' as const, academicYear: '2027 entry course information', checkedAt, accessMethod: 'direct-official-page' as const }
    const add = (field: ProgramRequirementEvidence['field'], status: ProgramRequirementEvidence['status'], detail: string, note: string) => records.push({ id: `requirement-warwick-${hash(identity.canonicalProgramKey || identity.programUrl)}-${field}`, ...common, field, status, detail, rawStatement: detail, sourceUrl: identity.programUrl, sourceName: `University of Warwick official 2027 course page — ${identity.officialName}`, confidence: 0.99, note })

    if (parsed.standard) {
      add('academic', 'verified-applicable', `Published typical offers — A level: ${parsed.aLevel} International Baccalaureate: ${parsed.ib}`, 'Exact course-page offers are retained without converting them into an admission probability. Country-specific equivalents remain subject to Warwick’s international qualification table.')
      if (hasSubjectPrerequisite(`${parsed.aLevel} ${parsed.ib}`)) add('subject-prerequisites', 'verified-applicable', `The exact published offers include a subject condition. A level: ${parsed.aLevel} IB: ${parsed.ib}`, 'Subject requirements are taken only from the exact course offer text.')
      else add('subject-prerequisites', 'verified-not-applicable', `The exact A-level and IB typical-offer text does not specify an additional named subject requirement beyond the published grades. A level: ${parsed.aLevel} IB: ${parsed.ib}`, 'General GCSE/equivalent requirements still apply and are not misrepresented as a programme-specific A-level subject prerequisite.')
      add('language', 'verified-applicable', `This exact course is assigned Warwick English Language Band ${parsed.languageBand}. Accepted tests, component thresholds, exemptions and validity windows must be checked against Warwick’s current Band ${parsed.languageBand} table.`, 'The course-level band is stored rather than applying one university-wide IELTS score to every programme.')
    } else {
      add('academic', parsed.entryText ? 'verified-applicable' : 'official-not-published', parsed.entryText ? `The course publishes a flexible or route-specific entry section: ${parsed.entryText.slice(0, 900)}` : 'The exact course page does not publish a structured academic offer for international first-year applicants.', 'This non-standard, part-time, apprenticeship or lifelong-learning route is not forced into the standard A-level/IB template.')
      add('subject-prerequisites', 'official-not-published', 'The exact course page does not publish a structured international subject-prerequisite matrix for this route.', 'No subject requirement is inferred from the course title or neighbouring standard courses.')
      add('language', 'official-not-published', 'The exact course page does not assign one of Warwick’s standard undergraduate English Bands to this route.', 'Language evidence remains unresolved by publication, not by guessing a university-wide default.')
    }

    add('portfolio-interview', parsed.selection === 'not-published' ? 'official-not-published' : parsed.selection === 'none' ? 'verified-not-applicable' : 'verified-applicable', parsed.selectionDetail, 'Portfolio/interview status is parsed from the exact course page; career workshops and in-course assessment portfolios are excluded from admissions requirements.')
    if (parsed.applicationRoute === 'UCAS') add('application-rounds', 'official-not-published', 'The exact 2027 course page routes undergraduate applications through UCAS. Warwick’s currently published central deadline page still describes the 2026-entry cycle, so no 2027 equal-consideration date is asserted yet.', 'Application route is verified; the next-cycle deadline remains official-not-published until Warwick or UCAS publishes the applicable 2027 date.')
    else if (parsed.applicationRoute === 'direct') add('application-rounds', 'official-not-published', 'The exact course page directs applicants to an online application and does not publish a fixed 2027 deadline in the captured page.', 'This non-standard route is not assigned the central UCAS deadline.')
    else add('application-rounds', 'official-not-published', 'The exact course page does not publish a complete 2027 application route and deadline.', 'No central deadline is applied to a route whose page does not confirm it.')
  }
  if (standardIdentities !== 183 || nonStandardIdentities !== 9 || records.length !== 960) throw new Error(`${schoolName}: expected 183 standard + 9 non-standard identities and 960 fields; found ${standardIdentities} + ${nonStandardIdentities} and ${records.length}.`)
  await importRequirementReconciliation({ schoolId, records, unresolved: [], catalogProgramCount: 192, applicableProgramCount: 192, notApplicableProgramCount: 0, requiredFields: fields, checkedAt, methodology: 'Parsed every exact 2027 course page. Standard pages retain their own A-level offer, IB offer and English Band; named subject conditions are detected only inside those exact offers. Non-standard part-time, foundation, apprenticeship and lifelong-learning routes preserve their own flexible-entry and interview language. Current-cycle deadlines are not copied into the 2027 cycle.', note: '192 programmes × 5 fields = 960 evidence slots; 0 unresolved. Fields not yet published by Warwick are explicitly official-not-published.' }, resolve(root, 'src/data/program-requirement-evidence.verified.json'))
  process.stdout.write(`${schoolName}: 960 exact application evidence slots complete; 0 unresolved.\n`)
}

if (process.argv[1]?.endsWith('warwick-program-fields.ts')) await main()
