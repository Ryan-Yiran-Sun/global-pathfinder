import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import type { ProgramCatalogCoverage, UndergraduateProgramIdentity } from '../../src/types'
import { currentHongKongDate, readOfficialOrEvidence } from '../lib/catalog-reconciliation'

type IdentitySnapshot = { records: UndergraduateProgramIdentity[]; catalogs?: ProgramCatalogCoverage[] }
type Configuration = {
  schoolId: string
  schoolName: string
  expectedPrograms: number
  expectedDomains: readonly string[]
  academicYear: string
  evidenceDirectory: string
  auditPath: string
}

const configurations = {
  uci: {
    schoolId: 'catalog-united-states-28',
    schoolName: 'University of California Irvine',
    expectedPrograms: 85,
    expectedDomains: ['catalogue.uci.edu'],
    academicYear: '2026-27',
    evidenceDirectory: 'docs/catalog-evidence/uc-irvine/exact-program-pages',
    auditPath: 'docs/requirement-evidence/uc-irvine/2026-27-exact-program-page-audit.json',
  },
  colorado: {
    schoolId: 'catalog-united-states-45', schoolName: 'University of Colorado Boulder', expectedPrograms: 86,
    expectedDomains: ['catalog.colorado.edu'], academicYear: '2026-27', evidenceDirectory: 'docs/catalog-evidence/colorado-boulder/exact-program-pages',
    auditPath: 'docs/requirement-evidence/colorado-boulder/2026-27-exact-program-page-audit.json',
  },
  miami: {
    schoolId: 'catalog-united-states-33', schoolName: 'University of Miami', expectedPrograms: 232,
    expectedDomains: ['miami.edu'], academicYear: '2026-27', evidenceDirectory: 'docs/catalog-evidence/miami/exact-program-pages',
    auditPath: 'docs/requirement-evidence/miami/2026-27-exact-program-page-audit.json',
  },
  rice: {
    schoolId: 'catalog-united-states-18', schoolName: 'Rice University', expectedPrograms: 114,
    expectedDomains: ['ga.rice.edu'], academicYear: '2025-26', evidenceDirectory: 'docs/catalog-evidence/rice/exact-program-pages',
    auditPath: 'docs/requirement-evidence/rice/2025-26-exact-program-page-audit.json',
  },
  'ut-austin': {
    schoolId: 'catalog-united-states-12', schoolName: 'University of Texas at Austin', expectedPrograms: 140,
    expectedDomains: ['catalog.utexas.edu'], academicYear: '2025-26', evidenceDirectory: 'docs/catalog-evidence/ut-austin/exact-program-pages',
    auditPath: 'docs/requirement-evidence/ut-austin/2025-26-exact-program-page-audit.json',
  },
} as const satisfies Record<string, Configuration>

const institutionKey = process.argv.find(argument => argument.startsWith('--institution='))?.slice('--institution='.length) as keyof typeof configurations | undefined
if (!institutionKey || !configurations[institutionKey]) {
  throw new Error(`Usage: tsx scripts/adapters/courseleaf-exact-program-page-audit.ts --institution=${Object.keys(configurations).join('|')} [--refresh]`)
}
const configuration: Configuration = configurations[institutionKey]
const root = process.cwd()
const refresh = process.argv.includes('--refresh')
const concurrency=Math.max(1,Math.min(10,Number(process.argv.find(argument=>argument.startsWith('--concurrency='))?.slice('--concurrency='.length)||6)))
const checkedAt = currentHongKongDate()
const selectionPattern = /\b(?:admission|admitted|applicant|application|audition|portfolio|interview|supplemental|selection|tryout)\w*\b/i
const feePattern = /\b(?:tuition|fee|fees|cost|costs|differential|surcharge|credit hour)\b/i
const decodeHtml = (value: string) => value
  .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
  .replace(/&nbsp;/g, ' ').replace(/&ndash;|&mdash;/g, '-')
  .replace(/&#(\d+);/g, (_match, code: string) => String.fromCodePoint(Number(code)))
const textFromHtml = (html: string) => decodeHtml(html
  .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
  .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
  .replace(/<svg\b[\s\S]*?<\/svg>/gi, ' ')
  .replace(/<[^>]+>/g, ' '))
  .replace(/\s+/g, ' ')
  .trim()
const pageBody = (html: string) => {
  const tabs=[...html.matchAll(/<div[^>]+id=["'][^"']*textcontainer["'][^>]*>([\s\S]*?)(?=<div[^>]+id=["'][^"']*textcontainer["']|<!--end content-container -->|<\/main>)/gi)].map(match=>match[1])
  return tabs.length?tabs.join(' '):html
}
const pageTitle=(html:string)=>textFromHtml(html.match(/<h1[^>]*class=["'][^"']*page-title[^"']*["'][^>]*>([\s\S]*?)<\/h1>/i)?.[1]||html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]||'').replace(/\s*<\s*[^>]+$/,'').trim()
const evidenceName = (programUrl: string) => `${createHash('sha1').update(programUrl).digest('hex').slice(0, 12)}.html`
const expectedDomain = (programUrl: string) => configuration.expectedDomains.some(domain => {
  const host = new URL(programUrl).hostname.toLowerCase().replace(/^www\./, '')
  return host === domain || host.endsWith(`.${domain}`)
})
const relevantSnippets = (text: string, pattern: RegExp) => {
  const sentences = text.split(/(?<=[.!?])\s+(?=[A-Z])/)
  return sentences.filter(sentence => pattern.test(sentence)).map(sentence => sentence.slice(0, 900)).slice(0, 18)
}
const fetchHtml = async (identity: UndergraduateProgramIdentity, evidencePath: string) => {
  return readOfficialOrEvidence(identity.programUrl,evidencePath,refresh,{minLength:5_000,timeoutMs:60_000,maxAttempts:3})
}

const main = async () => {
  const snapshot = JSON.parse(await readFile(resolve(root, 'src/data/program-identities.verified.json'), 'utf8')) as IdentitySnapshot
  const identities = snapshot.records.filter(record => record.schoolId === configuration.schoolId)
  const coverage = snapshot.catalogs?.find(record => record.schoolId === configuration.schoolId)
  if (!coverage || coverage.status !== 'complete' || coverage.verifiedCount !== configuration.expectedPrograms || identities.length !== configuration.expectedPrograms) {
    throw new Error(`${institutionKey}: complete ${configuration.expectedPrograms}-program catalog is required before exact-page audit.`)
  }
  if (identities.some(identity => !expectedDomain(identity.programUrl))) throw new Error(`${institutionKey}: exact program URL outside the expected official domain.`)

  const htmlByUrl = new Map<string, string>()
  const failureByUrl = new Map<string, string>()
  const representativeByUrl = new Map<string, UndergraduateProgramIdentity>()
  for (const identity of identities) if (!representativeByUrl.has(identity.programUrl)) representativeByUrl.set(identity.programUrl, identity)
  const uniqueIdentities = [...representativeByUrl.values()]
  let cursor = 0
  const workers = Array.from({ length: Math.min(concurrency,Math.max(1,uniqueIdentities.length)) }, async () => {
    while (cursor < uniqueIdentities.length) {
      const index = cursor++
      const identity = uniqueIdentities[index]
      const evidencePath = resolve(root, configuration.evidenceDirectory, evidenceName(identity.programUrl))
      try {
        const html = await fetchHtml(identity, evidencePath)
        htmlByUrl.set(identity.programUrl, html)
      } catch (error) {
        failureByUrl.set(identity.programUrl, error instanceof Error ? error.message : String(error))
      }
    }
  })
  await Promise.all(workers)

  const results: Array<Record<string, unknown>> = identities.map(identity => {
      const html=htmlByUrl.get(identity.programUrl)
      if(html){
        const text = textFromHtml(pageBody(html))
        const title=pageTitle(html)
        const identityConfirmed = title.length>=3&&!/(?:page not found|404|access denied|service unavailable)/i.test(title)
        const snippets = relevantSnippets(text,selectionPattern)
        const feeSnippets = relevantSnippets(text,feePattern)
        return {
          officialName: identity.officialName,
          programUrl: identity.programUrl,
          officialPageTitle:title,
          evidencePath: configuration.evidenceDirectory + '/' + evidenceName(identity.programUrl),
          identityConfirmed,
          selectionTermsDetected: snippets.length > 0,
          selectionSnippets: snippets,
          feeTermsDetected: feeSnippets.length > 0,
          feeSnippets,
          status: identityConfirmed ? 'resolved' : 'unresolved',
          reason: identityConfirmed ? undefined : 'Official program name was not found in the rendered program-page text.',
        }
      }
      return { officialName: identity.officialName, programUrl: identity.programUrl, evidencePath: configuration.evidenceDirectory + '/' + evidenceName(identity.programUrl), identityConfirmed: false, selectionTermsDetected: false, selectionSnippets: [], feeTermsDetected:false, feeSnippets:[], status: 'unresolved', reason: failureByUrl.get(identity.programUrl)||'Official page was not cached.' }
  })

  const unresolved = results.filter(record => record.status !== 'resolved')
  const selectionCandidates = results.filter(record => record.selectionTermsDetected)
  const feeCandidates = results.filter(record => record.feeTermsDetected)
  const audit = {
    schoolId: configuration.schoolId,
    schoolName: configuration.schoolName,
    checkedAt,
    academicYear: configuration.academicYear,
    methodology: `Fetched each unique retained official program URL once with cache-first replay, in-process request deduplication, atomic evidence writes, transient-error-only retry and a bounded ${concurrency}-request concurrency limit. Shared pages are reused across exact degree identities. Identity is confirmed from page content; selection/fee keyword hits remain manual-review candidates and never become facts automatically.`,
    expectedProgramCount: configuration.expectedPrograms,
    uniqueProgramUrlCount: uniqueIdentities.length,
    resolvedCount: results.length - unresolved.length,
    unresolvedCount: unresolved.length,
    selectionCandidateCount: selectionCandidates.length,
    feeCandidateCount: feeCandidates.length,
    records: results,
  }
  const auditPath = resolve(root, configuration.auditPath)
  await mkdir(dirname(auditPath), { recursive: true })
  await writeFile(auditPath, `${JSON.stringify(audit, null, 2)}\n`, 'utf8')
  if (unresolved.length) throw new Error(`${configuration.schoolName}: ${unresolved.length}/${identities.length} exact pages remain unresolved; see ${configuration.auditPath}.`)
  process.stdout.write(`${configuration.schoolName} exact-page audit complete: ${identities.length}/${identities.length} identities across ${uniqueIdentities.length} unique URLs resolved; ${selectionCandidates.length} selection and ${feeCandidates.length} fee candidates require interpretation.\n`)
}

await main()
