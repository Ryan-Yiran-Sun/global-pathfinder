import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'

type ProgramSnapshot = { records: Array<{ programUrl?: string }> }

const root = process.cwd()
const snapshot = JSON.parse(await readFile(resolve(root, 'src/data/program-identities.verified.json'), 'utf8')) as ProgramSnapshot
const manualHosts = [
  'www.qut.edu.au', 'www.uts.edu.au', 'www.rmit.edu.au', 'www.deakin.edu.au',
  'www.mq.edu.au', 'study.unimelb.edu.au',
]
const blockedHost = /^(?:localhost|0\.0\.0\.0|127(?:\.\d+){3}|10(?:\.\d+){3}|192\.168(?:\.\d+){2}|169\.254(?:\.\d+){2}|\[?::1\]?)$/i

const hosts = new Set(manualHosts)
for (const record of snapshot.records) {
  if (!record.programUrl) continue
  const url = new URL(record.programUrl)
  if (url.protocol !== 'https:' || url.username || url.password || url.port || blockedHost.test(url.hostname)) {
    throw new Error(`Unsafe verified program URL cannot enter the runtime allowlist: ${record.programUrl}`)
  }
  hosts.add(url.hostname.toLowerCase())
}

const output = {
  generatedAt: new Date().toISOString(),
  source: 'Verified exact undergraduate program URLs',
  hosts: [...hosts].sort(),
}
await writeFile(resolve(root, 'electron/official-source-hosts.json'), `${JSON.stringify(output, null, 2)}\n`)
process.stdout.write(`Generated ${output.hosts.length} exact runtime source hosts.\n`)
