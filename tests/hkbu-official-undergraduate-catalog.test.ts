import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { buildHkbuCatalog, parseHkbuDirectory, parseHkbuExactPage } from '../scripts/adapters/hkbu-official-undergraduate-catalog'
test('HKBU official AEM catalogue closes all 88 admissions-route identities',async()=>{const root=resolve(process.cwd(),'docs/catalog-evidence/hong-kong/hkbu'),rows=parseHkbuDirectory(await readFile(resolve(root,'programmesearch.official.json'),'utf8')),pages=new Map();for(const row of rows){const hash=createHash('sha1').update(row.programUrl).digest('hex').slice(0,12),html=await readFile(resolve(root,'programs',`${hash}.official.html`),'utf8');pages.set(row.programUrl,parseHkbuExactPage(html,row))}const catalog=buildHkbuCatalog(rows,pages,'2026-07-30');assert.equal(rows.length,88);assert.equal(catalog.records.length,88);assert.equal(catalog.exclusions.length,0);assert.equal(catalog.unresolved.length,0);assert.equal(new Set(catalog.records.map(record=>record.programUrl)).size,88);assert.ok(catalog.records.some(record=>record.officialName.includes('Religion, Philosophy and Ethics')));assert.ok(catalog.records.some(record=>/Senior Year/i.test(record.officialName)))})
