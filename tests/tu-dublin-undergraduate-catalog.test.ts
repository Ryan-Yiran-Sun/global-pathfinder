import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { parseTuDublinProgramPage, parseTuDublinUndergraduateDirectory } from '../scripts/lib/tu-dublin-catalog-reconciliation'
import { createHash } from 'node:crypto'
import { canonicalCatalogUrl } from '../scripts/lib/catalog-reconciliation'

test('TU Dublin exact pages classify NFQ 6 exclusions and NFQ 7/8 bachelor routes',async()=>{
  const root=process.cwd();const rows=parseTuDublinUndergraduateDirectory(await readFile(resolve(root,'docs/catalog-evidence/tu-dublin/a-z-courses.html'),'utf8'),'https://www.tudublin.ie/study/a-z-courses/')
  const pick=(name:string)=>rows.find(row=>row.officialName===name)!
  const page=(url:string)=>readFile(resolve(root,'docs/catalog-evidence/tu-dublin/program-pages',`${createHash('sha1').update(canonicalCatalogUrl(url)).digest('hex').slice(0,12)}.html`),'utf8').then(html=>parseTuDublinProgramPage(html,url))
  assert.equal((await page(pick('Extended International Foundation (TU695)').programUrl)).nfqLevel,6)
  assert.equal((await page(pick('Architecture (TU832)').programUrl)).nfqLevel,8)
  assert.equal((await page(pick('Accounting & Finance (TU785)').programUrl)).nfqLevel,7)
})
