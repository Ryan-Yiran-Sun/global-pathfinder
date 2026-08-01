import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { buildCuhkCatalog, parseCuhkDirectory, parseCuhkExactPage } from '../scripts/adapters/cuhk-official-undergraduate-catalog'

test('CUHK official catalogue closes all 84 canonical undergraduate programme identities',async()=>{const root=resolve(process.cwd(),'docs/catalog-evidence/hong-kong/cuhk'),rows=parseCuhkDirectory(await readFile(resolve(root,'programmes.official.html'),'utf8')),pages=new Map();for(const row of rows){const hash=createHash('sha1').update(row.programUrl).digest('hex').slice(0,12),html=await readFile(resolve(root,'programs',`${hash}.official.html`),'utf8');pages.set(row.programUrl,parseCuhkExactPage(html,row))}const catalog=buildCuhkCatalog(rows,pages,'2026-07-30');assert.equal(rows.length,84);assert.equal(catalog.discoveredCount,catalog.records.length+catalog.exclusions.length+catalog.unresolved.length);assert.equal(catalog.records.length,84);assert.equal(catalog.unresolved.length,0);assert.equal(new Set(catalog.records.map(record=>record.programUrl)).size,84);assert.ok(catalog.records.some(record=>record.officialName==='Chinese Language and Literature'));assert.ok(catalog.records.some(record=>record.officialName.includes('Interdisciplinary Data Analytics')));assert.ok(catalog.records.every(record=>record.note?.includes('open for')))} )
