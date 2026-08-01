import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import type { ProgramCatalogCoverage, UndergraduateProgramIdentity } from '../../src/types'
import { currentHongKongDate } from '../lib/catalog-reconciliation'

type IdentitySnapshot = { records: UndergraduateProgramIdentity[]; catalogs?: ProgramCatalogCoverage[] }
type AuditRecord = {
  officialName: string
  programUrl: string
  evidencePath: string
  pageIdentityConfirmed: boolean
  requirementsSection: { status: 'published' | 'official-not-published'; rawStatement: string }
  academic: { status: 'published' | 'official-not-published'; atar?: number; rawStatement: string }
  subjects: { status: 'published' | 'official-not-published'; rawStatement: string }
  language: { status: 'published' | 'official-not-published'; rawStatement: string }
  selection: { status: 'candidate' | 'not-detected'; snippets: string[] }
  rounds: { status: 'candidate' | 'route-level'; snippets: string[] }
}

const schoolId = 'qut'
const root = process.cwd()
const cacheDirectory = resolve(root, 'docs/fee-evidence/qut')
const outputPath = resolve(root, 'docs/requirement-evidence/qut/2026-27-exact-program-field-audit.json')
const canonical = (value: string) => {
  const url = new URL(value)
  if (url.hostname === 'www.qut.edu.au') url.protocol = 'https:'
  url.hash = ''
  url.search = ''
  return url.toString().replace(/\/$/, '')
}
const pageUrl = (page: string) => page.match(/^URL Source:\s*(https?:\/\/www\.qut\.edu\.au\/courses\/\S+)$/mi)?.[1]
const pageTitle = (page: string) => page.match(/^Title:\s*(.+)$/mi)?.[1]?.trim() || ''
const section = (page: string, heading: string, nextLevel: 2 | 3 = 3) => {
  const lines = page.split(/\r?\n/)
  const marker = '#'.repeat(nextLevel)
  const matches: string[] = []
  for (let index = 0; index < lines.length; index += 1) {
    if (lines[index].trim().toLowerCase() !== `${marker} ${heading}`.toLowerCase()) continue
    const body: string[] = []
    for (let cursor = index + 1; cursor < lines.length; cursor += 1) {
      const nextHeading = lines[cursor].match(/^(#+)\s+/)
      if (nextHeading && nextHeading[1].length <= nextLevel) break
      body.push(lines[cursor])
    }
    matches.push(body.join('\n').replace(/\s+/g, ' ').trim())
  }
  return matches.sort((left, right) => right.length - left.length)[0] || ''
}
const requirementsSection = (page: string) => {
  return section(page, 'Requirements', 2)
}
const snippets = (text: string, pattern: RegExp, limit = 16) => {
  const hits: string[] = []
  const global = new RegExp(pattern.source, pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`)
  let match: RegExpExecArray | null
  while ((match = global.exec(text)) && hits.length < limit) {
    const start = Math.max(0, match.index - 220)
    const end = Math.min(text.length, match.index + match[0].length + 520)
    hits.push(text.slice(start, end).replace(/\s+/g, ' ').trim())
  }
  return [...new Set(hits)]
}

const main = async () => {
  const snapshot = JSON.parse(await readFile(resolve(root, 'src/data/program-identities.verified.json'), 'utf8')) as IdentitySnapshot
  const identities = snapshot.records.filter(record => record.schoolId === schoolId)
  const catalog = snapshot.catalogs?.find(record => record.schoolId === schoolId)
  if (!catalog || catalog.status !== 'complete' || catalog.verifiedCount !== identities.length || catalog.discoveredCount !== catalog.verifiedCount + catalog.excludedCount) throw new Error('QUT complete fixed-point catalog ledger is required.')
  const pages = new Map<string, { page: string; evidencePath: string }>()
  for (const filename of await readdir(cacheDirectory)) {
    if (!filename.endsWith('.md')) continue
    const page = await readFile(resolve(cacheDirectory, filename), 'utf8')
    const source = pageUrl(page)
    if (source) pages.set(canonical(source).toLowerCase(), { page, evidencePath: `docs/fee-evidence/qut/${filename}` })
  }
  const records: AuditRecord[] = []
  const unresolvedPages: Array<{ officialName: string; programUrl: string; reason: string }> = []
  for (const identity of identities) {
    const cached = pages.get(canonical(identity.programUrl).toLowerCase())
    if (!cached) {
      unresolvedPages.push({ officialName: identity.officialName, programUrl: identity.programUrl, reason: 'No cached exact official international course page.' })
      continue
    }
    const identityConfirmed = /\bbachelor\b/i.test(pageTitle(cached.page)) && !/page not found|match\.adsrvr\.org/i.test(pageTitle(cached.page))
    if (!identityConfirmed) {
      unresolvedPages.push({ officialName: identity.officialName, programUrl: identity.programUrl, reason: `Cached exact URL failed page identity validation: ${pageTitle(cached.page)}` })
      continue
    }
    const requirements = requirementsSection(cached.page)
    const atar = requirements.match(/ATAR\/selection rank threshold\s+([0-9.]+)/i)?.[1]
    const assumed = section(cached.page, 'Assumed knowledge') || section(cached.page, 'Assumed Knowledge')
    const prerequisites = section(cached.page, 'Prerequisites') || section(cached.page, 'Prerequisites/additional entry requirements')
    const entry = section(cached.page, 'Entry requirements')
    const language = [section(cached.page, 'Minimum English language requirements'), section(cached.page, 'English language proficiency')].sort((left, right) => right.length - left.length)[0]
    const selectionSnippets = snippets(requirements, /\b(?:audition|interview|portfolio|personal statement|statement of purpose|research proposal|proposed (?:honours )?supervisor|suitable honours topic|referee reports?|non-academic requirements?|additional entry requirements?|selection is based on additional|supporting documentation|Acceptd)\b/i)
    const dateSnippets = snippets(requirements, /\b(?:application dates?|application closing date|applications? (?:open|close)|audition submissions? (?:open|close)|closing date|final date to apply|specific closing dates?)\b/i)
    records.push({
      officialName: identity.officialName,
      programUrl: canonical(identity.programUrl),
      evidencePath: cached.evidencePath,
      pageIdentityConfirmed: identityConfirmed,
      requirementsSection: { status: requirements ? 'published' : 'official-not-published', rawStatement: requirements || 'The exact current international course page publishes the program identity and course structure but no Requirements section.' },
      academic: { status: requirements ? 'published' : 'official-not-published', atar: atar ? Number(atar) : undefined, rawStatement: atar ? `ATAR/selection rank threshold ${atar}. ${entry}`.trim() : entry || requirements || 'No academic threshold is published on the exact current international course page.' },
      subjects: { status: assumed || prerequisites ? 'published' : 'official-not-published', rawStatement: [assumed, prerequisites].filter(Boolean).join(' ') || 'No assumed-knowledge or prerequisite section is published on the exact current international course page.' },
      language: { status: language ? 'published' : 'official-not-published', rawStatement: language || 'No program-specific English score table is published on the exact current international course page.' },
      selection: { status: selectionSnippets.length ? 'candidate' : 'not-detected', snippets: selectionSnippets },
      rounds: { status: dateSnippets.length ? 'candidate' : 'route-level', snippets: dateSnippets },
    })
  }
  const audit = {
    schoolId,
    checkedAt: currentHongKongDate(),
    academicYear: 'Current QUT international application route and 2026-27 course pages',
    discoveredCatalogRows: catalog.discoveredCount,
    expectedCurrentProgramCount: identities.length,
    excludedCatalogRows: catalog.excludedCount,
    methodology: 'Parsed all cached exact official QUT international course pages offline. Field extraction is restricted to the page Requirements section. Scholarship dates, graduate/project references, career portfolios and testimonial interviews outside that section are excluded. Selection and date keywords become manual-review candidates only.',
    counts: {
      auditedCurrentPages: records.length,
      publishedRequirementsSections: records.filter(record => record.requirementsSection.status === 'published').length,
      officiallyUnpublishedRequirementsSections: records.filter(record => record.requirementsSection.status === 'official-not-published').length,
      withAtar: records.filter(record => record.academic.atar !== undefined).length,
      publishedSubjects: records.filter(record => record.subjects.status === 'published').length,
      publishedLanguage: records.filter(record => record.language.status === 'published').length,
      selectionCandidates: records.filter(record => record.selection.status === 'candidate').length,
      dateCandidates: records.filter(record => record.rounds.status === 'candidate').length,
      unresolvedPages: unresolvedPages.length,
    },
    invariant: { discovered: catalog.discoveredCount, verifiedCurrent: records.length, excluded: catalog.excludedCount, unresolved: unresolvedPages.length },
    unresolvedPages,
    exceptionQueue: records.filter(record => record.selection.status === 'candidate' || record.rounds.status === 'candidate').map(record => ({ officialName: record.officialName, programUrl: record.programUrl, selection: record.selection.snippets, rounds: record.rounds.snippets })),
    records,
  }
  if (audit.invariant.discovered !== audit.invariant.verifiedCurrent + audit.invariant.excluded + audit.invariant.unresolved) throw new Error('QUT requirement audit invariant failed.')
  await mkdir(dirname(outputPath), { recursive: true })
  await writeFile(outputPath, `${JSON.stringify(audit, null, 2)}\n`, 'utf8')
  process.stdout.write(`QUT field audit: ${JSON.stringify(audit.counts)}\n`)
}

await main()
