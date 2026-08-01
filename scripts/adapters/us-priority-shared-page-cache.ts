import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'

const root=process.cwd(),refresh=process.argv.includes('--refresh')
const pages=[
  ['indiana','fees','https://academics.iu.edu/fees/index.html'],
  ['indiana','freshman','https://bloomington.iu.edu/admissions/apply/freshman/'],
  ['indiana','admission-standards','https://bloomington.iu.edu/admissions/apply/freshman/admission-standards.html'],
  ['indiana','deadlines','https://bloomington.iu.edu/admissions/apply/freshman/deadlines.html'],
  ['indiana','international','https://bloomington.iu.edu/admissions/apply/international/'],
  ['indiana','international-english','https://bloomington.iu.edu/admissions/apply/international/english-proficiency.html'],
  ['indiana','international-deadlines','https://bloomington.iu.edu/admissions/apply/international/deadlines.html'],
  ['penn-state','eligibility','https://www.psu.edu/resources/first-year-students/eligibility'],
  ['penn-state','deadlines','https://www.psu.edu/resources/first-year-students/deadlines'],
  ['penn-state','international','https://www.psu.edu/resources/international-students'],
  ['penn-state','international-admission-requirements','https://www.psu.edu/resources/international-students/admission-requirements'],
  ['penn-state','international-deadlines','https://www.psu.edu/resources/international-students/deadlines'],
  ['northeastern','day-admission','https://catalog.northeastern.edu/undergraduate/admission/admission-policy-entrance-requirements/'],
  ['northeastern','day-fees','https://catalog.northeastern.edu/undergraduate/expenses/tuition-room-board-fees-per-semester/'],
  ['northeastern','cps-admission','https://catalog.northeastern.edu/professional-studies/general-admission-transfer-credit/admission/'],
  ['northeastern','cps-fees','https://catalog.northeastern.edu/professional-studies/expenses/tuition-fees/'],
] as const
for(const [slug,name,url] of pages){const path=resolve(root,`docs/requirement-evidence/${slug}/shared/${name}.official.html`);if(!refresh)try{const text=await readFile(path,'utf8');if(text.length>10_000){process.stdout.write(`${slug}/${name}: cached ${text.length}\n`);continue}}catch(error){if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error}const response=await fetch(url,{headers:{'User-Agent':'GlobalPathFinderCatalogMaintainer/1.0','Accept':'text/html,application/xhtml+xml'},redirect:'follow',signal:AbortSignal.timeout(90_000)}),text=await response.text();if(!response.ok||text.length<10_000)throw new Error(`${url}: HTTP ${response.status}, ${text.length} bytes`);await mkdir(resolve(path,'..'),{recursive:true});await writeFile(path,text);process.stdout.write(`${slug}/${name}: ${text.length}\n`)}
