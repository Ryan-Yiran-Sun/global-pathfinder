import { mkdir, readFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { createHash } from 'node:crypto'
import { writeJsonAtomic } from '../lib/atomic-json'
import { currentHongKongDate, readOfficialOrEvidence, type CatalogReconciliation } from '../lib/catalog-reconciliation'
import { parseMcMasterDirectory, parseQueensDirectory, parseWesternDirectory, parseWindsorDirectory } from './ontario-public-program-directories'

const root = process.cwd()
const configs = {
  mcmaster: { evidence: 'docs/catalog-evidence/mcmaster/undergraduate-programs.official.html', parse: parseMcMasterDirectory },
  queens: { evidence: 'docs/catalog-evidence/queens/all-programs.official.html', parse: parseQueensDirectory },
  western: { evidence: 'docs/catalog-evidence/western/program-finder.official.json', parse: parseWesternDirectory },
  windsor: { evidence: 'docs/catalog-evidence/windsor/all-programs.official.html', parse: parseWindsorDirectory },
} as const
const hash = (value: string) => createHash('sha1').update(value).digest('hex').slice(0, 16)
const title = (html: string) => html.match(/<title[^>]*>([\s\S]*?)<\/title\s*>/i)?.[1].replace(/<[^>]+>/g, ' ').replace(/&amp;/gi, '&').replace(/\s+/g, ' ').trim() || ''
const valid = (html: string, pageTitle: string) => html.length >= 2_000 && !/page not found|404 not found|access denied|just a moment/i.test(pageTitle) && !/x-amzn-waf-action/i.test(html)

const loadReconciliation = async (key: keyof typeof configs): Promise<CatalogReconciliation> => { const config = configs[key]; return config.parse(await readFile(resolve(root, config.evidence), 'utf8')) }

const main = async () => {
  const only = process.argv.find((arg) => arg.startsWith('--school='))?.split('=')[1] as keyof typeof configs | undefined
  const keys = only ? [only] : Object.keys(configs) as Array<keyof typeof configs>
  if (keys.some((key) => !configs[key])) throw new Error(`Unknown Ontario cache key: ${only}`)
  await Promise.all(keys.map(async (key) => {
    const result = await loadReconciliation(key), outputPath = resolve(root, `docs/requirement-evidence/${key}/program-pages/exact-program-pages.official.json`)
    const pages = new Map<string, { programUrl: string; evidencePath: string; title: string; identityConfirmed: boolean }>(), failures: Array<{ officialName: string; programUrl: string; error: string }> = []
    try { const previous = JSON.parse(await readFile(outputPath, 'utf8')) as { records?: Array<{ programUrl: string; evidencePath: string; title: string; identityConfirmed: boolean }> }; for (const page of previous.records || []) pages.set(page.programUrl, { programUrl: page.programUrl, evidencePath: page.evidencePath, title: page.title, identityConfirmed: page.identityConfirmed }) } catch { /* first run */ }
    const uniqueRecords = [...new Map(result.records.map((record) => [record.programUrl, record])).values()]
    let cursor = 0, writeChain = Promise.resolve()
    const persist = () => { const resolvedIdentities = result.records.filter((record) => pages.has(record.programUrl)).length; writeChain = writeChain.then(() => writeJsonAtomic(outputPath, { schoolId: result.schoolId, checkedAt: currentHongKongDate(), expectedProgramCount: result.records.length, uniquePageCount: uniqueRecords.length, resolvedCount: resolvedIdentities, unresolvedCount: result.records.length - resolvedIdentities, records: result.records.filter((record) => pages.has(record.programUrl)).map((record) => ({ ...pages.get(record.programUrl)!, officialName: record.officialName, canonicalProgramKey: record.canonicalProgramKey })).sort((a, b) => a.officialName.localeCompare(b.officialName)), failures })); return writeChain }
    await mkdir(dirname(outputPath), { recursive: true })
    await Promise.all(Array.from({ length: key === 'western' ? 8 : 12 }, async () => {
      while (true) {
        const index = cursor++; if (index >= uniqueRecords.length) return
        const record = uniqueRecords[index], evidencePath = `docs/requirement-evidence/${key}/program-pages/pages/${hash(record.programUrl)}.html`
        if (!process.argv.includes('--refresh') && pages.has(record.programUrl)) continue
        try {
          if (key === 'western' && !process.argv.includes('--refresh')) {
            const secure = new URL(record.programUrl)
            const legacyUrls = [`http://${secure.host}${secure.pathname}${secure.search}`, `http://${secure.host.replace(/^www\./, '')}${secure.pathname}${secure.search}`, `http://www.${secure.host.replace(/^www\./, '')}${secure.pathname}${secure.search}`]
            for (const legacyUrl of [...new Set(legacyUrls)]) {
              const legacyEvidencePath = `docs/requirement-evidence/${key}/program-pages/pages/${hash(legacyUrl)}.html`
              try {
                const html = await readFile(resolve(root, legacyEvidencePath), 'utf8'), pageTitle = title(html)
                if (valid(html, pageTitle)) { pages.set(record.programUrl, { programUrl: record.programUrl, evidencePath: legacyEvidencePath, title: pageTitle, identityConfirmed: true }); await persist(); break }
              } catch { /* Try the next historical HTTP mirror before any network request. */ }
            }
            if (pages.has(record.programUrl)) continue
          }
          const html = await readOfficialOrEvidence(record.programUrl, resolve(root, evidencePath), process.argv.includes('--refresh'), { minLength: 2_000, timeoutMs: 90_000, maxAttempts: 3, headers: { 'Accept-Language': 'en-CA,en;q=0.9' } })
          const pageTitle = title(html); if (!valid(html, pageTitle)) throw new Error(`invalid/challenge page: ${pageTitle || 'missing title'} (${html.length} bytes)`)
          pages.set(record.programUrl, { programUrl: record.programUrl, evidencePath, title: pageTitle, identityConfirmed: true }); await persist()
        } catch (error) { failures.push({ officialName: record.officialName, programUrl: record.programUrl, error: error instanceof Error ? error.message : String(error) }); await persist() }
      }
    }))
    await persist()
    await writeChain
    const resolvedIdentities = result.records.filter((record) => pages.has(record.programUrl)).length
    process.stdout.write(`${result.schoolName}: exact identities ${resolvedIdentities}/${result.records.length} across ${pages.size}/${uniqueRecords.length} unique pages; failures ${failures.length}.\n`)
    if (resolvedIdentities !== result.records.length) process.exitCode = 2
  }))
}

await main()
