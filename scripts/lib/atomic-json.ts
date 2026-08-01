import { mkdir, open, readFile, rename, stat, unlink, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'

const delay = (milliseconds: number) => new Promise(resolve => setTimeout(resolve, milliseconds))

export const writeJsonAtomic = async (path: string, value: unknown) => {
  await mkdir(dirname(path), { recursive: true })
  const temporaryPath = `${path}.${process.pid}.${Date.now()}.tmp`
  await writeFile(temporaryPath, `${JSON.stringify(value, null, 2)}\n`, 'utf8')
  await rename(temporaryPath, path)
}

export const updateJsonAtomic = async <T>(path: string, update: (current: T) => T | Promise<T>, options: { timeoutMs?: number; staleLockMs?: number } = {}) => {
  const lockPath = `${path}.lock`
  const timeoutMs = options.timeoutMs ?? 120_000
  const staleLockMs = options.staleLockMs ?? 300_000
  const startedAt = Date.now()
  await mkdir(dirname(path), { recursive: true })

  while (true) {
    try {
      const handle = await open(lockPath, 'wx')
      try {
        await handle.writeFile(`${JSON.stringify({ pid: process.pid, acquiredAt: new Date().toISOString() })}\n`, 'utf8')
        const current = JSON.parse(await readFile(path, 'utf8')) as T
        const next = await update(current)
        await writeJsonAtomic(path, next)
        return next
      } finally {
        await handle.close()
        await unlink(lockPath).catch(() => undefined)
      }
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code
      if (code !== 'EEXIST') throw error
      const age = await stat(lockPath).then(value => Date.now() - value.mtimeMs).catch(() => 0)
      if (age > staleLockMs) {
        await unlink(lockPath).catch(() => undefined)
        continue
      }
      if (Date.now() - startedAt > timeoutMs) throw new Error(`Timed out waiting for JSON transaction lock: ${lockPath}`, { cause: error })
      await delay(75 + Math.floor(Math.random() * 125))
    }
  }
}
