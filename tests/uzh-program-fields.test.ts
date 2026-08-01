import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { parseUzhGeneralFields } from '../scripts/adapters/uzh-program-fields'
test('UZH official fees and admissions retain exact international Bachelor rules',async()=>{const dir=resolve(process.cwd(),'docs/requirement-evidence'),html=await Promise.all(['uzh-fees.html','uzh-bachelor-application.html','uzh-deadlines.html'].map(file=>readFile(resolve(dir,file),'utf8'))),p=parseUzhGeneralFields(...html as [string,string,string]);assert.deepEqual([p.baseFee,p.foreignSurcharge,p.mandatory],[720,500,59]);assert.equal(p.germanC1,true);assert.equal(p.sixSubjects,true);assert.equal(p.fall,true);assert.equal(p.visa,true);assert.equal(p.medicine,true)})
