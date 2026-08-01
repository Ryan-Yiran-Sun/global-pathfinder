import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { basename, dirname, resolve } from 'node:path'
import type { ProgramCatalogCoverage, UndergraduateProgramIdentity } from '../../src/types'
import { currentHongKongDate } from '../lib/catalog-reconciliation'

type IdentitySnapshot = { records: UndergraduateProgramIdentity[]; catalogs?: ProgramCatalogCoverage[] }
type AuditRecord = {
  officialName: string
  programUrl: string
  evidencePath: string
  academic: { status: 'resolved' | 'unresolved'; atar?: number; ib?: number; rawStatement: string }
  subjectPrerequisites: { status: 'published' | 'not-published'; rawStatement: string }
  selection: { status: 'candidate' | 'not-detected'; snippets: string[] }
  applicationRounds: { status: 'program-specific-candidate' | 'route-level'; snippets: string[] }
}

const schoolId = 'catalog-australia-0'
const schoolName = 'Australian National University'
const academicYear = '2026'
const root = process.cwd()
const evidenceDirectory = resolve(root, 'docs/catalog-evidence/anu')
const outputPath = resolve(root, 'docs/requirement-evidence/anu/2026-exact-program-field-audit.json')
const decodeHtml = (value: string) => value
  .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
  .replace(/&nbsp;|&#160;/g, ' ').replace(/&ndash;|&mdash;/g, '-')
  .replace(/&#(\d+);/g, (_match, code: string) => String.fromCodePoint(Number(code)))
const textFromHtml = (html: string) => decodeHtml(html
  .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
  .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
  .replace(/<svg\b[\s\S]*?<\/svg>/gi, ' ')
  .replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim()
const section = (html: string, id: string) => {
  const escaped = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const match = html.match(new RegExp(`<h2\\s+id=["']${escaped}["'][^>]*>[\\s\\S]*?<\\/h2>([\\s\\S]*?)(?=<h2\\s+id=|<\\/div>\\s*<\\/div>\\s*<\\/div>|$)`, 'i'))
  return match ? textFromHtml(match[1]) : ''
}
const score = (html: string, label: 'Australian Tertiary Admission Rank' | 'International Baccalaureate') => {
  const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const match = html.match(new RegExp(`<abbr[^>]+title=["']${escaped}["'][^>]*>[\\s\\S]*?<\\/abbr>\\s*(?:<[^>]+>\\s*)*([0-9.]+)`, 'i'))
  return match ? Number(match[1]) : undefined
}
const contextualSnippets = (text: string, pattern: RegExp, limit = 12) => {
  const hits: string[] = []
  let match: RegExpExecArray | null
  const global = new RegExp(pattern.source, pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`)
  while ((match = global.exec(text)) && hits.length < limit) {
    const start = Math.max(0, match.index - 260)
    const end = Math.min(text.length, match.index + match[0].length + 520)
    hits.push(text.slice(start, end).trim())
  }
  return [...new Set(hits)]
}
const codeFromUrl = (url: string) => url.split('/').filter(Boolean).at(-1)?.toLowerCase() || ''

const main = async () => {
  const snapshot = JSON.parse(await readFile(resolve(root, 'src/data/program-identities.verified.json'), 'utf8')) as IdentitySnapshot
  const identities = snapshot.records.filter(record => record.schoolId === schoolId)
  const catalog = snapshot.catalogs?.find(record => record.schoolId === schoolId)
  if (!catalog || catalog.status !== 'complete' || catalog.verifiedCount !== 96 || identities.length !== 96) throw new Error('ANU complete 96-program catalog is required before requirement audit.')
  const records: AuditRecord[] = []
  for (const identity of identities) {
    const code = codeFromUrl(identity.programUrl)
    const evidencePath = resolve(evidenceDirectory, `${code}.html`)
    const html = await readFile(evidencePath, 'utf8')
    const admission = section(html, 'admission-requirements')
    const prerequisites = section(html, 'prerequisites')
    const otherRequirements = section(html, 'other-requirements')
    const furtherInfo = section(html, 'further-info')
    const relevantText = [admission, prerequisites, otherRequirements, furtherInfo].filter(Boolean).join(' ')
    const atar = score(html, 'Australian Tertiary Admission Rank')
    const ib = score(html, 'International Baccalaureate')
    const selectionSnippets = contextualSnippets(relevantText, /\b(?:portfolio|audition|interview|supplementary form|statement of purpose|research proposal|honours supervisor|proposed supervisor|application materials|APAC accredited)\b/i)
    const roundSnippets = contextualSnippets(relevantText, /\b(?:application deadline|applications? (?:close|closing)|closing date|apply by)\b/i)
    records.push({
      officialName: identity.officialName,
      programUrl: identity.programUrl,
      evidencePath: `docs/catalog-evidence/anu/${basename(evidencePath)}`,
      academic: { status: admission ? 'resolved' : 'unresolved', atar, ib, rawStatement: admission },
      subjectPrerequisites: { status: prerequisites ? 'published' : 'not-published', rawStatement: prerequisites || 'The exact current program page does not publish a dedicated Prerequisites section.' },
      selection: { status: selectionSnippets.length ? 'candidate' : 'not-detected', snippets: selectionSnippets },
      applicationRounds: { status: roundSnippets.length ? 'program-specific-candidate' : 'route-level', snippets: roundSnippets },
    })
  }
  const audit = {
    schoolId, schoolName, academicYear, checkedAt: currentHongKongDate(), expectedProgramCount: identities.length,
    methodology: 'Parsed the 96 already-cached exact official 2026 program pages without refetching them. Extracted admission and prerequisite sections, exact displayed ATAR/IB scores, and surfaced selection/date keywords only as review candidates. Keyword hits never become requirements automatically.',
    counts: {
      resolvedAcademic: records.filter(record => record.academic.status === 'resolved').length,
      withAtar: records.filter(record => record.academic.atar !== undefined).length,
      withIb: records.filter(record => record.academic.ib !== undefined).length,
      publishedPrerequisites: records.filter(record => record.subjectPrerequisites.status === 'published').length,
      selectionCandidates: records.filter(record => record.selection.status === 'candidate').length,
      programSpecificRoundCandidates: records.filter(record => record.applicationRounds.status === 'program-specific-candidate').length,
      unresolvedAcademic: records.filter(record => record.academic.status === 'unresolved').length,
    },
    invariant: { discovered: identities.length, audited: records.length, unresolvedPages: 0 },
    records,
  }
  if (audit.invariant.discovered !== audit.invariant.audited + audit.invariant.unresolvedPages) throw new Error('ANU requirement audit coverage invariant failed.')
  await mkdir(dirname(outputPath), { recursive: true })
  await writeFile(outputPath, `${JSON.stringify(audit, null, 2)}\n`, 'utf8')
  process.stdout.write(`${schoolName} field audit: ${JSON.stringify(audit.counts)}\n`)
}

await main()
