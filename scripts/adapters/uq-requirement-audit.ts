import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import type { ProgramCatalogCoverage, UndergraduateProgramIdentity } from '../../src/types'
import { currentHongKongDate } from '../lib/catalog-reconciliation'

type IdentitySnapshot = { records: UndergraduateProgramIdentity[]; catalogs?: ProgramCatalogCoverage[] }
type OfficialSettings = {
  uqGtmInitial?: { program_code?: string }
  programRequirements?: {
    domestic?: Record<string, Array<{ data?: Array<{ label?: string; score?: string }> }>>
    international?: { requestUrl?: string; countries?: string[] }
  }
}
type AuditRecord = {
  officialName: string
  programUrl: string
  evidencePath: string
  programCode: string
  academic: {
    status: 'resolved' | 'unresolved'
    atar?: string
    ib?: string
    internationalApiUrl?: string
    rawStatement: string
  }
  subjectPrerequisites: { status: 'published' | 'official-empty' | 'unresolved'; rawStatement: string }
  language: { status: 'published' | 'unresolved'; rawStatement: string }
  selection: { status: 'candidate' | 'not-detected'; snippets: string[]; scopedText: string }
  applicationRounds: { status: 'published' | 'unresolved'; rawStatement: string }
  applicationRoute: { status: 'published' | 'unresolved'; rawStatement: string }
  availability: { status: 'candidate' | 'ordinary'; snippets: string[] }
}

const schoolId = 'catalog-australia-2'
const schoolName = 'The University of Queensland'
const academicYear = '2027'
const root = process.cwd()
const evidenceDirectory = resolve(root, 'docs/fee-evidence/uq')
const outputPath = resolve(root, 'docs/requirement-evidence/uq/2027-exact-program-field-audit.json')
const canonical = (value: string) => {
  const url = new URL(value)
  url.hash = ''
  url.search = ''
  return url.toString().replace(/\/$/, '')
}
const decodeHtml = (value: string) => value
  .replace(/&amp;/g, '&').replace(/&quot;|&#34;|&#x22;/gi, '"')
  .replace(/&#39;|&apos;|&#x27;/gi, "'").replace(/&nbsp;|&#160;/gi, ' ')
  .replace(/&ndash;|&mdash;/gi, '-').replace(/&rsquo;/gi, "'")
  .replace(/&ldquo;|&rdquo;/gi, '"').replace(/&ge;/gi, '>=').replace(/&le;/gi, '<=')
  .replace(/&#(\d+);/g, (_match, code: string) => String.fromCodePoint(Number(code)))
const textFromHtml = (html: string) => decodeHtml(html
  .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
  .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
  .replace(/<svg\b[\s\S]*?<\/svg>/gi, ' ')
  .replace(/<br\s*\/?>/gi, ' ')
  .replace(/<\/p>|<\/li>|<\/h[1-6]>|<\/tr>/gi, ' ')
  .replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim()
const tab = (html: string, id: 'entry-requirements' | 'how-to-apply') => {
  const start = html.search(new RegExp(`<div\\s+[^>]*id=["']${id}["']`, 'i'))
  if (start < 0) return ''
  const nextTab = html.slice(start + 1).search(/<div\s+[^>]*class=["'][^"']*js-tabs__content[^"']*["'][^>]*id=/i)
  return nextTab < 0 ? html.slice(start) : html.slice(start, start + 1 + nextTab)
}
const internationalSections = (html: string) => [...html.matchAll(/<section\b(?=[^>]*data-student-type=["']international["'])[^>]*>([\s\S]*?)<\/section>/gi)].map(match => match[1])
const sectionByHeading = (html: string, heading: RegExp) => internationalSections(html).find(section => heading.test(textFromHtml(section))) || ''
const settingsFromHtml = (html: string): OfficialSettings => {
  for (const match of html.matchAll(/<script\b[^>]*type=["']application\/json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const parsed = JSON.parse(match[1]) as OfficialSettings
      if (parsed.programRequirements) return parsed
    } catch {
      // Other JSON script blocks are unrelated page metadata.
    }
  }
  return {}
}
const contextualSnippets = (text: string, pattern: RegExp, limit = 20) => {
  const hits: string[] = []
  const global = new RegExp(pattern.source, pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`)
  let match: RegExpExecArray | null
  while ((match = global.exec(text)) && hits.length < limit) {
    const start = Math.max(0, match.index - 260)
    const end = Math.min(text.length, match.index + match[0].length + 620)
    hits.push(text.slice(start, end).trim())
  }
  return [...new Set(hits)]
}

const main = async () => {
  const snapshot = JSON.parse(await readFile(resolve(root, 'src/data/program-identities.verified.json'), 'utf8')) as IdentitySnapshot
  const identities = snapshot.records.filter(record => record.schoolId === schoolId)
  const catalog = snapshot.catalogs?.find(record => record.schoolId === schoolId)
  if (!catalog || catalog.status !== 'complete' || catalog.verifiedCount !== 157 || identities.length !== 157) throw new Error('UQ complete 157-program 2027 international catalog is required before requirement audit.')

  const pages = new Map<string, { html: string; evidencePath: string }>()
  for (const filename of await readdir(evidenceDirectory)) {
    if (!filename.endsWith('.html')) continue
    const html = await readFile(resolve(evidenceDirectory, filename), 'utf8')
    const url = html.match(/^<!-- URL: (https:\/\/[^ ]+) -->/m)?.[1]
    if (url) pages.set(canonical(url).toLowerCase(), { html, evidencePath: `docs/fee-evidence/uq/${filename}` })
  }

  const records: AuditRecord[] = []
  const unresolvedPages: Array<{ officialName: string; programUrl: string; reason: string }> = []
  for (const identity of identities) {
    const page = pages.get(canonical(identity.programUrl).toLowerCase())
    if (!page) {
      unresolvedPages.push({ officialName: identity.officialName, programUrl: identity.programUrl, reason: 'No cached exact official program page.' })
      continue
    }
    const entry = tab(page.html, 'entry-requirements')
    const apply = tab(page.html, 'how-to-apply')
    const prerequisitesSection = sectionByHeading(entry, /^Prerequisites\b/i)
    const languageSection = sectionByHeading(entry, /^English language requirements\b/i)
    const roundsSection = sectionByHeading(apply, /^Important dates\b/i)
    const routeSection = sectionByHeading(apply, /^Applying online\b/i)
    const prerequisiteText = textFromHtml(prerequisitesSection).replace(/^Prerequisites\s*/i, '').trim()
    const languageText = textFromHtml(languageSection).replace(/^English language requirements\s*/i, '').trim()
    const roundsText = textFromHtml(roundsSection).replace(/^Important dates\s*/i, '').trim()
    const routeText = textFromHtml(routeSection).replace(/^Applying online\s*/i, '').trim()
    const scopedEntryText = internationalSections(entry).map(textFromHtml).join(' ')
    const scopedApplyText = internationalSections(apply).map(textFromHtml).join(' ')
    const settings = settingsFromHtml(page.html)
    const scoreRows = settings.programRequirements?.domestic?.[academicYear]?.flatMap(row => row.data || []) || []
    const atar = scoreRows.find(row => /ATAR/i.test(row.label || ''))?.score
    const ib = scoreRows.find(row => /^IB$/i.test(row.label || ''))?.score
    const requestUrl = settings.programRequirements?.international?.requestUrl
    const programCode = settings.uqGtmInitial?.program_code || requestUrl?.match(/program-requirements\/(\d+)-/)?.[1] || ''
    const selectionSnippets = contextualSnippets(scopedEntryText, /\b(?:audition|portfolio|interview|Casper(?: Test)?|UCAT(?: ANZ)?|ISAT|GAMSAT|MMI|multiple mini interview|additional selection criteria|additional criteria|applicant selection|selection of applicants|non-academic performance|written application|personal statement|supporting statement)\b/i)
    const availabilitySnippets = contextualSnippets(`${scopedEntryText} ${scopedApplyText}`, /\b(?:not available to international|not eligible to apply|international students will be eligible|CRICOS registration|exit award|only available as a dual|cannot be studied as a single|not open for application|applications are not open|application is approved)\b/i)
    const academicStatement = [
      atar ? `Published 2027 Australian Year 12 selection benchmark: ATAR / Rank ${atar}.` : '',
      ib ? `Published 2027 IB selection benchmark: ${ib}.` : '',
      requestUrl ? `The exact page supplies the official international qualification service ${requestUrl}; country and qualification must be selected before a minimum score is returned.` : '',
    ].filter(Boolean).join(' ')
    records.push({
      officialName: identity.officialName,
      programUrl: canonical(identity.programUrl),
      evidencePath: page.evidencePath,
      programCode,
      academic: { status: academicStatement ? 'resolved' : 'unresolved', atar, ib, internationalApiUrl: requestUrl ? new URL(requestUrl, identity.programUrl).toString() : undefined, rawStatement: academicStatement },
      subjectPrerequisites: {
        status: !prerequisitesSection ? 'unresolved' : prerequisiteText ? 'published' : 'official-empty',
        rawStatement: prerequisiteText || (prerequisitesSection ? 'The exact international Prerequisites section is present but contains no published prerequisite text.' : ''),
      },
      language: { status: languageText ? 'published' : 'unresolved', rawStatement: languageText },
      selection: { status: selectionSnippets.length ? 'candidate' : 'not-detected', snippets: selectionSnippets, scopedText: scopedEntryText },
      applicationRounds: { status: roundsText ? 'published' : 'unresolved', rawStatement: roundsText },
      applicationRoute: { status: routeText ? 'published' : 'unresolved', rawStatement: routeText },
      availability: { status: availabilitySnippets.length ? 'candidate' : 'ordinary', snippets: availabilitySnippets },
    })
  }

  const audit = {
    schoolId, schoolName, academicYear, checkedAt: currentHongKongDate(), expectedProgramCount: identities.length,
    methodology: 'Parsed the 157 already-cached exact official UQ 2027 international program pages without refetching. Extraction is restricted to the Entry requirements and How to apply tabs and then to sections explicitly marked data-student-type=international. Domestic panels, global navigation, related-program cards, testimonials and footer content are excluded. Selection and availability keyword hits are review candidates only and never become requirements automatically.',
    counts: {
      auditedPages: records.length,
      resolvedAcademic: records.filter(record => record.academic.status === 'resolved').length,
      withAtar: records.filter(record => record.academic.atar).length,
      withIb: records.filter(record => record.academic.ib).length,
      withInternationalApi: records.filter(record => record.academic.internationalApiUrl).length,
      publishedPrerequisites: records.filter(record => record.subjectPrerequisites.status === 'published').length,
      emptyPrerequisites: records.filter(record => record.subjectPrerequisites.status === 'official-empty').length,
      publishedLanguage: records.filter(record => record.language.status === 'published').length,
      selectionCandidates: records.filter(record => record.selection.status === 'candidate').length,
      publishedApplicationRounds: records.filter(record => record.applicationRounds.status === 'published').length,
      publishedApplicationRoutes: records.filter(record => record.applicationRoute.status === 'published').length,
      availabilityCandidates: records.filter(record => record.availability.status === 'candidate').length,
      unresolvedFieldPages: records.filter(record => record.academic.status === 'unresolved' || record.subjectPrerequisites.status === 'unresolved' || record.language.status === 'unresolved' || record.applicationRounds.status === 'unresolved' || record.applicationRoute.status === 'unresolved').length,
      unresolvedPages: unresolvedPages.length,
    },
    invariant: { discovered: identities.length, audited: records.length, unresolvedPages: unresolvedPages.length },
    unresolvedPages,
    exceptionQueue: records.filter(record => record.selection.status === 'candidate' || record.availability.status === 'candidate').map(record => ({ officialName: record.officialName, programUrl: record.programUrl, selection: record.selection.snippets, availability: record.availability.snippets })),
    records,
  }
  if (audit.invariant.discovered !== audit.invariant.audited + audit.invariant.unresolvedPages) throw new Error('UQ requirement page invariant failed.')
  await mkdir(dirname(outputPath), { recursive: true })
  await writeFile(outputPath, `${JSON.stringify(audit, null, 2)}\n`, 'utf8')
  process.stdout.write(`${schoolName} field audit: ${JSON.stringify(audit.counts)}\n`)
}

await main()
