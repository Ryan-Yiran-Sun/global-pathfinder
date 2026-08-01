import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { spawn } from 'node:child_process'
import { updateJsonAtomic } from './lib/atomic-json'
import { importCatalogReconciliations, type CatalogReconciliation } from './lib/catalog-reconciliation'

type InstitutionState={adapter:string;platform:string;catalogUrl:string;status:'complete'|'partial'|'failed'|'not-started';officialTotal?:number;verifiedCount:number;explicitExclusionCount:number;lastCompletedPage?:number;nextPage?:number;failedUrls?:string[];failureReason?:string;checkedAt:string}
type BatchState={generatedAt:string;methodology:string;institutions:Record<string,InstitutionState>}
type AdapterDefinition={schoolId:string;command:string[];country:string;platform:string}
type ProgramIdentitySnapshot={catalogs?:Array<{schoolId:string;status:'complete'|'partial'|'failed'|'not-started'}>}

const root=process.cwd()
const statePath=resolve(root,'docs/catalog-ingestion-state.json')
const identitySnapshotPath=resolve(root,'src/data/program-identities.verified.json')
const node=process.execPath
const registry:AdapterDefinition[]=[
  {schoolId:'catalog-nordic-europe-0',country:'Nordic Europe',platform:'official-typo3-bachelor-study-filter-api',command:[node,'--import','tsx','scripts/adapters/copenhagen-undergraduate-catalog.ts']},
  {schoolId:'mcgill',country:'Canada',platform:'complete-courseleaf-undergraduate-navigation',command:[node,'--import','tsx','scripts/adapters/mcgill-undergraduate-catalog.ts']},
  {schoolId:'nus',country:'Singapore',platform:'oam-a-z-plus-official-college-leaf-directories',command:[node,'--import','tsx','scripts/adapters/nus-undergraduate-catalog.ts']},
  {schoolId:'catalog-australia-22',country:'Australia',platform:'official-interactive-undergraduate-course-filter',command:[node,'--import','tsx','scripts/adapters/murdoch-undergraduate-catalog.ts']},
  {schoolId:'catalog-canada-4',country:'Canada',platform:'courseleaf-complete-undergraduate-index',command:[node,'--import','tsx','scripts/adapters/uottawa-undergraduate-catalog.ts']},
  {schoolId:'catalog-germany-16',country:'Germany',platform:'official-sitemap-degree-programs-a-z',command:[node,'--import','tsx','scripts/adapters/bonn-official-undergraduate-catalog.ts','--import-catalog']},
  {schoolId:'catalog-germany-8',country:'Germany',platform:'official-paginated-course-directory',command:[node,'--import','tsx','scripts/adapters/tuebingen-undergraduate-catalog.ts']},
  {schoolId:'catalog-nordic-europe-12',country:'Sweden',platform:'official-international-bachelor-directory',command:[node,'--import','tsx','scripts/adapters/gothenburg-undergraduate-catalog.ts']},
  {schoolId:'sciences-po',country:'France',platform:'official-single-bachelor-degree',command:[node,'--import','tsx','scripts/adapters/sciences-po-undergraduate-catalog.ts']},
  {schoolId:'catalog-nordic-europe-14',country:'Denmark',platform:'official-english-bachelor-finder',command:[node,'--import','tsx','scripts/adapters/sdu-undergraduate-catalog.ts']},
  {schoolId:'catalog-nordic-europe-13',country:'Denmark',platform:'official-international-bachelor-directory',command:[node,'--import','tsx','scripts/adapters/aalborg-undergraduate-catalog.ts']},
  {schoolId:'catalog-nordic-europe-1',country:'Denmark',platform:'official-complete-bachelor-directions',command:[node,'--import','tsx','scripts/adapters/dtu-undergraduate-catalog.ts']},
  {schoolId:'catalog-germany-7',country:'Germany',platform:'official-complete-programme-card-directory',command:[node,'--import','tsx','scripts/adapters/mannheim-undergraduate-catalog.ts']},
  {schoolId:'catalog-switzerland-4',country:'Switzerland',platform:'official-filtered-degree-program-finder',command:[node,'--import','tsx','scripts/adapters/basel-undergraduate-catalog.ts']},
  {schoolId:'catalog-switzerland-2',country:'Switzerland',platform:'official-complete-bachelor-portfolio',command:[node,'--import','tsx','scripts/adapters/st-gallen-undergraduate-catalog.ts']},
  {schoolId:'catalog-canada-14',country:'Canada',platform:'official-multi-campus-directories',command:[node,'--import','tsx','scripts/adapters/memorial-undergraduate-catalog.ts']},
  {schoolId:'catalog-singapore-2',country:'Singapore',platform:'official-sitefinity-sitemap-exact-pages',command:[node,'--import','tsx','scripts/adapters/suss-undergraduate-catalog.ts']},
  {schoolId:'catalog-canada-18',country:'Canada',platform:'official-wordpress-directory-sitemap-outcome-taxonomy',command:[node,'--import','tsx','scripts/adapters/brock-undergraduate-catalog.ts']},
  {schoolId:'catalog-canada-13',country:'Canada',platform:'nextjs-structured-undergraduate-directory',command:[node,'--import','tsx','scripts/adapters/guelph-undergraduate-catalog.ts']},
  {schoolId:'catalog-canada-7',country:'Canada',platform:'official-complete-programs-a-z',command:[node,'--import','tsx','scripts/adapters/victoria-undergraduate-catalog.ts']},
  {schoolId:'ubc',country:'Canada',platform:'wordpress-embedded-directory-plus-cpt-sitemap',command:[node,'--import','tsx','scripts/adapters/ubc-undergraduate-catalog.ts']},
  {schoolId:'toronto',country:'Canada',platform:'first-party-unpaginated-program-listing-api',command:[node,'--import','tsx','scripts/adapters/toronto-undergraduate-catalog.ts']},
  {schoolId:'alberta',country:'Canada',platform:'official-undergraduate-sitemap-plus-coveo-denominator',command:[node,'--import','tsx','scripts/adapters/alberta-undergraduate-catalog.ts']},
  {schoolId:'uiuc',country:'United States',platform:'uiuc-complete-undergraduate-admissions-majors',command:[node,'--import','tsx','scripts/adapters/uiuc-undergraduate-catalog.ts']},
  {schoolId:'catalog-united-states-23',country:'United States',platform:'ohio-state-complete-majors-api',command:[node,'--import','tsx','scripts/adapters/ohio-state-undergraduate-catalog.ts']},
  {schoolId:'asu',country:'United States',platform:'asu-complete-undergraduate-degree-search',command:[node,'--import','tsx','scripts/adapters/asu-undergraduate-catalog.ts']},
  {schoolId:'catalog-united-states-46',country:'United States',platform:'arizona-complete-degree-search-api',command:[node,'--import','tsx','scripts/adapters/university-arizona-undergraduate-catalog.ts']},
  {schoolId:'ntu-sg',country:'Singapore',platform:'sitefinity-official-undergraduate-programmes-api',command:[node,'--import','tsx','scripts/adapters/ntu-singapore-undergraduate-catalog.ts']},
  {schoolId:'catalog-japan-4',country:'Japan',platform:'official-undergraduate-organisation-hierarchy',command:[node,'--import','tsx','scripts/adapters/japan-official-undergraduate-hierarchy.ts','--institution=nagoya']},
  {schoolId:'catalog-japan-6',country:'Japan',platform:'official-undergraduate-organisation-hierarchy',command:[node,'--import','tsx','scripts/adapters/japan-official-undergraduate-hierarchy.ts','--institution=hokkaido']},
  {schoolId:'catalog-japan-10',country:'Japan',platform:'official-undergraduate-organisation-hierarchy',command:[node,'--import','tsx','scripts/adapters/japan-official-undergraduate-hierarchy.ts','--institution=hiroshima']},
  {schoolId:'catalog-japan-12',country:'Japan',platform:'official-undergraduate-organisation-hierarchy',command:[node,'--import','tsx','scripts/adapters/japan-official-undergraduate-hierarchy.ts','--institution=waseda']},
  {schoolId:'catalog-japan-14',country:'Japan',platform:'official-undergraduate-organisation-hierarchy',command:[node,'--import','tsx','scripts/adapters/japan-official-undergraduate-hierarchy.ts','--institution=sophia']},
  {schoolId:'catalog-united-states-0',country:'United States',platform:'coursedog',command:[node,'--import','tsx','scripts/adapters/courseleaf-programs-catalog.ts','--institution=stanford']},
  {schoolId:'catalog-united-states-1',country:'United States',platform:'harvard-college-concentration-directory',command:[node,'--import','tsx','scripts/adapters/harvard-undergraduate-concentrations.ts']},
  {schoolId:'catalog-united-states-2',country:'United States',platform:'official-major-list',command:[node,'--import','tsx','scripts/adapters/official-major-list.ts','--institution=princeton']},
  {schoolId:'catalog-united-states-3',country:'United States',platform:'courseleaf-major-list',command:[node,'--import','tsx','scripts/adapters/official-major-list.ts','--institution=yale']},
  {schoolId:'catalog-united-states-27',country:'United States',platform:'courseleaf',command:[node,'--import','tsx','scripts/adapters/courseleaf-programs-catalog.ts','--institution=ucdavis']},
  {schoolId:'catalog-united-states-43',country:'United States',platform:'official-undergraduate-list',command:[node,'--import','tsx','scripts/adapters/official-major-list.ts','--institution=michiganstate']},
  {schoolId:'catalog-united-states-42',country:'United States',platform:'courseleaf-major-list',command:[node,'--import','tsx','scripts/adapters/official-major-list.ts','--institution=iowastate']},
  {schoolId:'catalog-united-states-14',country:'United States',platform:'courseleaf-program-list',command:[node,'--import','tsx','scripts/adapters/official-major-list.ts','--institution=wisconsin']},
  {schoolId:'catalog-united-states-25',country:'United States',platform:'coursedog-program-list',command:[node,'--import','tsx','scripts/adapters/official-major-list.ts','--institution=minnesota']},
  {schoolId:'mit',country:'United States',platform:'courseleaf',command:[node,'--import','tsx','scripts/adapters/mit-undergraduate-catalog.ts']},
  {schoolId:'purdue',country:'United States',platform:'acalog',command:[node,'--import','tsx','scripts/adapters/purdue-undergraduate-catalog.ts']},
  {schoolId:'catalog-united-states-5',country:'United States',platform:'courseleaf',command:[node,'--import','tsx','scripts/adapters/courseleaf-programs-catalog.ts','--institution=penn']},
  {schoolId:'catalog-united-states-6',country:'United States',platform:'courseleaf',command:[node,'--import','tsx','scripts/adapters/courseleaf-programs-catalog.ts','--institution=cornell']},
  {schoolId:'catalog-united-states-17',country:'United States',platform:'acalog',command:[node,'--import','tsx','scripts/adapters/acalog-program-list.ts','--institution=usc']},
  {schoolId:'catalog-united-states-28',country:'United States',platform:'courseleaf-collapsible-major-list',command:[node,'--import','tsx','scripts/adapters/courseleaf-collapsible-program-list.ts','--institution=uci']},
  {schoolId:'catalog-united-states-51',country:'United States',platform:'acalog-majors-directory',command:[node,'--import','tsx','scripts/adapters/acalog-majors-directory.ts','--institution=stonybrook']},
  {schoolId:'catalog-united-states-48',country:'United States',platform:'acalog',command:[node,'--import','tsx','scripts/adapters/delaware-undergraduate-catalog.ts']},
  {schoolId:'catalog-united-states-10',country:'United States',platform:'official-admissions-directory',command:[node,'--import','tsx','scripts/adapters/michigan-undergraduate-catalog.ts']},
  {schoolId:'catalog-united-states-24',country:'United States',platform:'official-program-explorer',command:[node,'--import','tsx','scripts/adapters/virginia-tech-undergraduate-catalog.ts']},
  {schoolId:'catalog-united-states-30',country:'United States',platform:'official-academic-programs',command:[node,'--import','tsx','scripts/adapters/rochester-undergraduate-catalog.ts']},
  {schoolId:'catalog-united-states-37',country:'United States',platform:'acalog',command:[node,'--import','tsx','scripts/adapters/american-university-undergraduate-catalog.ts']},
  {schoolId:'catalog-united-states-38',country:'United States',platform:'acalog',command:[node,'--import','tsx','scripts/adapters/rpi-undergraduate-catalog.ts']},
  {schoolId:'catalog-united-states-35',country:'United States',platform:'courseleaf',command:[node,'--import','tsx','scripts/adapters/fordham-undergraduate-catalog.ts']},
  {schoolId:'catalog-united-states-20',country:'United States',platform:'official-admissions-directory',command:[node,'--import','tsx','scripts/adapters/tufts-undergraduate-catalog.ts']},
  {schoolId:'catalog-united-states-53',country:'United States',platform:'official-paginated-program-api',command:[node,'--import','tsx','scripts/adapters/drexel-undergraduate-catalog.ts']},
  {schoolId:'catalog-united-states-19',country:'United States',platform:'official-bachelors-filtered-directory',command:[node,'--import','tsx','scripts/adapters/emory-undergraduate-catalog.ts']},
  {schoolId:'catalog-united-states-54',country:'United States',platform:'official-complete-academic-programs-chart',command:[node,'--import','tsx','scripts/adapters/temple-undergraduate-catalog.ts']},
  {schoolId:'catalog-united-states-50',country:'United States',platform:'official-complete-field-pages',command:[node,'--import','tsx','scripts/adapters/buffalo-undergraduate-catalog.ts']},
  {schoolId:'cmu',country:'United States',platform:'courseleaf-degrees-offered',command:[node,'--import','tsx','scripts/adapters/cmu-undergraduate-catalog.ts']},
  {schoolId:'catalog-united-states-4',country:'United States',platform:'school-specific-bulletin-directories',command:[node,'--import','tsx','scripts/adapters/columbia-undergraduate-catalog.ts']},
  {schoolId:'catalog-united-states-29',country:'United States',platform:'drupal-complete-paginated-directory',command:[node,'--import','tsx','scripts/adapters/rutgers-undergraduate-catalog.ts']},
  {schoolId:'catalog-united-states-40',country:'United States',platform:'coursedog-current-filtered-search',command:[node,'--import','tsx','scripts/adapters/coursedog-undergraduate-catalog.ts','--institution=stevens']},
  {schoolId:'catalog-united-states-7',country:'United States',platform:'coursedog-current-filtered-search',command:[node,'--import','tsx','scripts/adapters/coursedog-undergraduate-catalog.ts','--institution=berkeley']},
  {schoolId:'catalog-united-states-15',country:'United States',platform:'wordpress-complete-degree-programs-a-z',command:[node,'--import','tsx','scripts/adapters/boston-university-undergraduate-catalog.ts']},
  {schoolId:'catalog-united-states-13',country:'United States',platform:'uw-complete-admissions-major-directory',command:[node,'--import','tsx','scripts/adapters/university-washington-undergraduate-catalog.ts']},
  {schoolId:'catalog-united-states-9',country:'United States',platform:'ucsd-complete-undergraduate-degrees-offered',command:[node,'--import','tsx','scripts/adapters/ucsd-undergraduate-catalog.ts']},
  {schoolId:'catalog-united-states-8',country:'United States',platform:'ucla-courseloop-sitemap-exact-page-classification',command:[node,'--import','tsx','scripts/adapters/ucla-undergraduate-catalog.ts']},
  {schoolId:'catalog-united-states-47',country:'United States',platform:'coursedog-current-filtered-search',command:[node,'--import','tsx','scripts/adapters/coursedog-undergraduate-catalog.ts','--institution=utah']},
  {schoolId:'catalog-united-states-39',country:'United States',platform:'wpi-complete-degree-finder',command:[node,'--import','tsx','scripts/adapters/wpi-undergraduate-catalog.ts']},
  {schoolId:'case-western',country:'United States',platform:'courseleaf-filter-directory',command:[node,'--import','tsx','scripts/adapters/courseleaf-filter-undergraduate-catalog.ts','--institution=case-western']},
  {schoolId:'catalog-united-states-32',country:'United States',platform:'courseleaf-filter-directory',command:[node,'--import','tsx','scripts/adapters/courseleaf-filter-undergraduate-catalog.ts','--institution=tulane']},
  {schoolId:'catalog-united-states-16',country:'United States',platform:'courseleaf-filter-directory',command:[node,'--import','tsx','scripts/adapters/courseleaf-filter-undergraduate-catalog.ts','--institution=nyu']},
  {schoolId:'northeastern',country:'United States',platform:'courseleaf-complete-a-z-index',command:[node,'--import','tsx','scripts/adapters/courseleaf-a-z-undergraduate-catalog.ts']},
  {schoolId:'catalog-united-states-49',country:'United States',platform:'courseleaf-major-minor-directory',command:[node,'--import','tsx','scripts/adapters/uconn-undergraduate-catalog.ts']},
  {schoolId:'catalog-united-states-41',country:'United States',platform:'wordpress-rest-complete-program-collection',command:[node,'--import','tsx','scripts/adapters/wordpress-program-catalog.ts','--institution=mines']},
  {schoolId:'catalog-canada-12',country:'Canada',platform:'wordpress-rest-complete-program-collection',command:[node,'--import','tsx','scripts/adapters/wordpress-program-catalog.ts','--institution=carleton']},
  {schoolId:'catalog-canada-5',country:'Canada',platform:'york-drupal-complete-program-search',command:[node,'--import','tsx','scripts/adapters/york-undergraduate-catalog.ts']},
  {schoolId:'catalog-canada-15',country:'Canada',platform:'unb-complete-undergraduate-table',command:[node,'--import','tsx','scripts/adapters/unb-undergraduate-catalog.ts']},
  {schoolId:'catalog-canada-17',country:'Canada',platform:'wlu-unpaginated-complete-program-index',command:[node,'--import','tsx','scripts/adapters/wilfrid-laurier-undergraduate-catalog.ts']},
  {schoolId:'leeds',country:'United Kingdom',platform:'leeds-funnelback-paginated-undergraduate-search',command:[node,'--import','tsx','scripts/adapters/leeds-undergraduate-catalog.ts']},
  {schoolId:'oxford',country:'United Kingdom',platform:'oxford-official-undergraduate-a-z',command:[node,'--import','tsx','scripts/adapters/oxford-undergraduate-catalog.ts']},
  {schoolId:'catalog-united-kingdom-2',country:'United Kingdom',platform:'kcl-paginated-official-undergraduate-a-z',command:[node,'--import','tsx','scripts/adapters/kcl-undergraduate-catalog.ts']},
  {schoolId:'ucl',country:'United Kingdom',platform:'ucl-client-rendered-complete-undergraduate-directory',command:[node,'--import','tsx','scripts/adapters/ucl-undergraduate-catalog.ts']},
  {schoolId:'catalog-united-kingdom-4',country:'United Kingdom',platform:'manchester-official-basic-a-z',command:[node,'--import','tsx','scripts/adapters/manchester-undergraduate-catalog.ts']},
  {schoolId:'catalog-united-kingdom-24',country:'United Kingdom',platform:'leicester-complete-programme-document-directory',command:[node,'--import','tsx','scripts/adapters/leicester-undergraduate-catalog.ts']},
  {schoolId:'catalog-united-kingdom-32',country:'United Kingdom',platform:'brunel-client-paginated-course-directory',command:[node,'--import','tsx','scripts/adapters/brunel-undergraduate-catalog.ts']},
  {schoolId:'catalog-united-kingdom-18',country:'United Kingdom',platform:'cardiff-entry-year-a-z',command:[node,'--import','tsx','scripts/adapters/cardiff-undergraduate-catalog.ts']},
  {schoolId:'catalog-united-kingdom-34',country:'United Kingdom',platform:'kent-complete-undergraduate-finder',command:[node,'--import','tsx','scripts/adapters/kent-undergraduate-catalog.ts']},
  {schoolId:'catalog-united-kingdom-22',country:'United Kingdom',platform:'surrey-algolia-undergraduate-search',command:[node,'--import','tsx','scripts/adapters/surrey-undergraduate-catalog.ts']},
  {schoolId:'catalog-united-kingdom-27',country:'United Kingdom',platform:'heriot-watt-contensis-delivery-api',command:[node,'--import','tsx','scripts/adapters/heriot-watt-undergraduate-catalog.ts']},
  {schoolId:'catalog-united-kingdom-36',country:'United Kingdom',platform:'soas-drupal-search-api',command:[node,'--import','tsx','scripts/adapters/soas-undergraduate-catalog.ts']},
  {schoolId:'sheffield',country:'United Kingdom',platform:'sheffield-server-rendered-2027-list',command:[node,'--import','tsx','scripts/adapters/sheffield-undergraduate-catalog.ts']},
  {schoolId:'catalog-united-kingdom-10',country:'United Kingdom',platform:'bath-official-sitemap-exact-pages',command:[node,'--import','tsx','scripts/adapters/bath-undergraduate-catalog.ts']},
  {schoolId:'catalog-united-states-52',country:'United States',platform:'binghamton-official-program-finder',command:[node,'--import','tsx','scripts/adapters/binghamton-undergraduate-catalog.ts']},
  {schoolId:'catalog-united-states-34',country:'United States',platform:'official-data-hub-academic-program-api',command:[node,'--import','tsx','scripts/adapters/syracuse-undergraduate-catalog.ts']},
  {schoolId:'catalog-united-states-31',country:'United States',platform:'official-major-section',command:[node,'--import','tsx','scripts/adapters/official-major-section.ts','--institution=brandeis']},
  {schoolId:'catalog-united-states-11',country:'United States',platform:'courseleaf-structured',command:[node,'--import','tsx','scripts/adapters/courseleaf-structured-undergraduate-catalog.ts','--institution=gatech']},
  {schoolId:'catalog-united-states-22',country:'United States',platform:'courseleaf-structured',command:[node,'--import','tsx','scripts/adapters/courseleaf-structured-undergraduate-catalog.ts','--institution=pennstate']},
  {schoolId:'catalog-united-states-36',country:'United States',platform:'courseleaf-structured',command:[node,'--import','tsx','scripts/adapters/courseleaf-structured-undergraduate-catalog.ts','--institution=gwu']},
  {schoolId:'catalog-united-states-21',country:'United States',platform:'courseleaf-structured',command:[node,'--import','tsx','scripts/adapters/courseleaf-structured-undergraduate-catalog.ts','--institution=umd']},
  {schoolId:'catalog-united-states-45',country:'United States',platform:'courseleaf-complete-directory',command:[node,'--import','tsx','scripts/adapters/courseleaf-complete-undergraduate-directory.ts','--institution=colorado']},
  {schoolId:'catalog-united-states-33',country:'United States',platform:'courseleaf-complete-directory',command:[node,'--import','tsx','scripts/adapters/courseleaf-complete-undergraduate-directory.ts','--institution=miami']},
  {schoolId:'catalog-united-states-18',country:'United States',platform:'courseleaf-complete-directory',command:[node,'--import','tsx','scripts/adapters/courseleaf-complete-undergraduate-directory.ts','--institution=rice']},
  {schoolId:'catalog-united-states-12',country:'United States',platform:'courseleaf-degree-table',command:[node,'--import','tsx','scripts/adapters/ut-austin-complete-undergraduate-directory.ts']},
  {schoolId:'catalog-united-kingdom-31',country:'United Kingdom',platform:'drupal-study-finder',command:[node,'--import','tsx','scripts/adapters/paginated-official-undergraduate-directory.ts','--institution=aston']},
  {schoolId:'catalog-united-kingdom-9',country:'United Kingdom',platform:'glasgow-official-degree-a-z',command:[node,'--import','tsx','scripts/adapters/glasgow-undergraduate-catalog.ts']},
  {schoolId:'catalog-united-kingdom-0',country:'United Kingdom',platform:'cambridge-official-2027-courses',command:[node,'--import','tsx','scripts/adapters/cambridge-undergraduate-catalog.ts']},
  {schoolId:'catalog-united-kingdom-17',country:'United Kingdom',platform:'liverpool-official-undergraduate-a-z',command:[node,'--import','tsx','scripts/adapters/liverpool-undergraduate-catalog.ts']},
  {schoolId:'catalog-united-kingdom-26',country:'United Kingdom',platform:'strathclyde-official-course-search',command:[node,'--import','tsx','scripts/adapters/strathclyde-undergraduate-catalog.ts']},
  {schoolId:'catalog-united-kingdom-23',country:'United Kingdom',platform:'sussex-official-course-accordion',command:[node,'--import','tsx','scripts/adapters/sussex-undergraduate-catalog.ts']},
  {schoolId:'catalog-united-kingdom-25',country:'United Kingdom',platform:'uea-public-algolia-course-index',command:[node,'--import','tsx','scripts/adapters/uea-undergraduate-catalog.ts']},
  {schoolId:'catalog-united-kingdom-1',country:'United Kingdom',platform:'contensis-public-delivery-api',command:[node,'--import','tsx','scripts/adapters/lse-undergraduate-catalog.ts']},
  {schoolId:'catalog-united-kingdom-11',country:'United Kingdom',platform:'loughborough-official-undergraduate-a-z',command:[node,'--import','tsx','scripts/adapters/loughborough-undergraduate-catalog.ts']},
  {schoolId:'catalog-united-kingdom-30',country:'United Kingdom',platform:'stirling-active-undergraduate-listing',command:[node,'--import','tsx','scripts/adapters/stirling-undergraduate-catalog.ts']},
  {schoolId:'catalog-united-kingdom-14',country:'United Kingdom',platform:'exeter-official-undergraduate-a-z',command:[node,'--import','tsx','scripts/adapters/exeter-undergraduate-catalog.ts']},
  {schoolId:'catalog-united-kingdom-28',country:'United Kingdom',platform:'squiz-funnelback-pagination',command:[node,'--import','tsx','scripts/adapters/paginated-official-undergraduate-directory.ts','--institution=aberdeen']},
  {schoolId:'catalog-united-kingdom-3',country:'United Kingdom',platform:'drupal-complete-undergraduate-a-z',command:[node,'--import','tsx','scripts/adapters/edinburgh-undergraduate-catalog.ts']},
  {schoolId:'imperial',country:'United Kingdom',platform:'terminalfour-complete-course-finder',command:[node,'--import','tsx','scripts/adapters/imperial-undergraduate-catalog.ts']},
  {schoolId:'catalog-united-kingdom-15',country:'United Kingdom',platform:'squiz-vue-complete-embedded-directory',command:[node,'--import','tsx','scripts/adapters/lancaster-undergraduate-catalog.ts']},
  {schoolId:'constructor',country:'Germany',platform:'drupal-official-undergraduate-directory',command:[node,'--import','tsx','scripts/adapters/constructor-undergraduate-catalog.ts']},
  {schoolId:'bocconi',country:'Italy',platform:'bocconi-complete-bachelor-directory',command:[node,'--import','tsx','scripts/adapters/bocconi-undergraduate-catalog.ts']},
  {schoolId:'aalto',country:'Finland',platform:'aalto-official-study-options-api',command:[node,'--import','tsx','scripts/adapters/aalto-undergraduate-catalog.ts']},
  {schoolId:'catalog-canada-6',country:'Canada',platform:'aem-generic-undergraduate-finder',command:[node,'--import','tsx','scripts/adapters/dalhousie-undergraduate-catalog.ts']},
  {schoolId:'catalog-canada-22',country:'Canada',platform:'unbc-drupal-undergraduate-directory',command:[node,'--import','tsx','scripts/adapters/unbc-undergraduate-catalog.ts']},
  {schoolId:'catalog-canada-21',country:'Canada',platform:'ontario-tech-official-programs-json',command:[node,'--import','tsx','scripts/adapters/ontario-tech-undergraduate-catalog.ts']},
  {schoolId:'catalog-canada-3',country:'Canada',platform:'ucalgary-drupal-complete-program-finder',command:[node,'--import','tsx','scripts/adapters/ucalgary-undergraduate-catalog.ts']},
  {schoolId:'catalog-canada-9',country:'Canada',platform:'umanitoba-coveo-complete-program-finder',command:[node,'--import','tsx','scripts/adapters/umanitoba-undergraduate-catalog.ts']},
  {schoolId:'catalog-canada-11',country:'Canada',platform:'aem-responsive-page-stack-json',command:[node,'--import','tsx','scripts/adapters/tmu-undergraduate-catalog.ts']},
  {schoolId:'catalog-canada-20',country:'Canada',platform:'lethbridge-drupal-complete-program-directory',command:[node,'--import','tsx','scripts/adapters/lethbridge-undergraduate-catalog.ts']},
  {schoolId:'catalog-canada-23',country:'Canada',platform:'mount-allison-drupal-complete-program-directory',command:[node,'--import','tsx','scripts/adapters/mount-allison-undergraduate-catalog.ts']},
  {schoolId:'catalog-canada-19',country:'Canada',platform:'regina-server-rendered-jplist-complete-program-directory',command:[node,'--import','tsx','scripts/adapters/regina-undergraduate-catalog.ts']},
  {schoolId:'catalog-canada-25',country:'Canada',platform:'courseleaf-complete-programs-a-z',command:[node,'--import','tsx','scripts/adapters/saint-marys-undergraduate-catalog.ts']},
  {schoolId:'catalog-canada-10',country:'Canada',platform:'usask-cascade-recursive-program-directory',command:[node,'--import','tsx','scripts/adapters/saskatchewan-undergraduate-catalog.ts']},
  {schoolId:'sfu',country:'Canada',platform:'sfu-aem-undergraduate-a-z',command:[node,'--import','tsx','scripts/adapters/sfu-undergraduate-catalog.ts']},
  {schoolId:'waterloo',country:'Canada',platform:'waterloo-drupal-complete-programs-a-z',command:[node,'--import','tsx','scripts/adapters/waterloo-undergraduate-catalog.ts']},
  {schoolId:'catalog-australia-21',country:'Australia',platform:'bond-elasticsearch-program-finder',command:[node,'--import','tsx','scripts/adapters/bond-undergraduate-catalog.ts']},
  {schoolId:'catalog-australia-4',country:'Australia',platform:'adelaide-aem-funnelback-degree-search',command:[node,'--import','tsx','scripts/adapters/adelaide-university-undergraduate-catalog.ts']},
  {schoolId:'catalog-australia-13',country:'Australia',platform:'swinburne-funnelback-course-search',command:[node,'--import','tsx','scripts/adapters/swinburne-undergraduate-catalog.ts']},
  {schoolId:'unsw',country:'Australia',platform:'unsw-aem-funnelback-degree-search',command:[node,'--import','tsx','scripts/adapters/unsw-undergraduate-catalog.ts']},
  {schoolId:'catalog-australia-16',country:'Australia',platform:'flinders-aem-server-rendered-course-directory',command:[node,'--import','tsx','scripts/adapters/flinders-undergraduate-catalog.ts']},
  {schoolId:'catalog-australia-10',country:'Australia',platform:'uow-terminalfour-server-rendered-course-finder',command:[node,'--import','tsx','scripts/adapters/uow-undergraduate-catalog.ts']},
  {schoolId:'melbourne',country:'Australia',platform:'melbourne-funnelback-complete-course-finder',command:[node,'--import','tsx','scripts/adapters/melbourne-undergraduate-catalog.ts']},
  {schoolId:'catalog-australia-3',country:'Australia',platform:'uwa-nextjs-complete-course-sitemap',command:[node,'--import','tsx','scripts/adapters/uwa-undergraduate-catalog.ts']},
  {schoolId:'macquarie',country:'Australia',platform:'macquarie-courseloop-complete-handbook-search',command:[node,'--import','tsx','scripts/adapters/macquarie-undergraduate-catalog.ts']},
  {schoolId:'catalog-australia-1',country:'Australia',platform:'sydney-coveo-atomic-complete-courses-search',command:[node,'--import','tsx','scripts/adapters/sydney-undergraduate-catalog.ts']},
  {schoolId:'catalog-australia-11',country:'Australia',platform:'curtin-complete-handbook-sitemap-revisions',command:[node,'--import','tsx','scripts/adapters/curtin-undergraduate-catalog.ts']},
  {schoolId:'catalog-australia-12',country:'Australia',platform:'latrobe-complete-official-sitemap-courses',command:[node,'--import','tsx','scripts/adapters/latrobe-undergraduate-catalog.ts']},
  {schoolId:'catalog-australia-14',country:'Australia',platform:'newcastle-complete-degrees-a-z',command:[node,'--import','tsx','scripts/adapters/newcastle-undergraduate-catalog.ts']},
  {schoolId:'catalog-australia-19',country:'Australia',platform:'canberra-complete-course-sitemap-exact-pages',command:[node,'--import','tsx','scripts/adapters/canberra-undergraduate-catalog.ts']},
  {schoolId:'catalog-australia-15',country:'Australia',platform:'tasmania-complete-courses-sitemap',command:[node,'--import','tsx','scripts/adapters/tasmania-undergraduate-catalog.ts']},
  {schoolId:'catalog-australia-18',country:'Australia',platform:'western-sydney-dedicated-undergraduate-sitemap',command:[node,'--import','tsx','scripts/adapters/western-sydney-undergraduate-catalog.ts']},
  {schoolId:'catalog-australia-5',country:'Australia',platform:'griffith-complete-degrees-sitemap',command:[node,'--import','tsx','scripts/adapters/griffith-undergraduate-catalog.ts']},
  {schoolId:'catalog-australia-20',country:'Australia',platform:'ecu-complete-courses-sitemap',command:[node,'--import','tsx','scripts/adapters/edith-cowan-undergraduate-catalog.ts']},
  {schoolId:'catalog-australia-24',country:'Australia',platform:'cdu-complete-sitemap-courses',command:[node,'--import','tsx','scripts/adapters/charles-darwin-undergraduate-catalog.ts']},
  {schoolId:'qut',country:'Australia',platform:'qut-fixed-point',command:[node,'--import','tsx','scripts/adapters/qut-fixed-point-catalog.ts','--retry-unresolved']},
  {schoolId:'catalog-australia-2',country:'Australia',platform:'uq-drupal-views',command:[node,'--import','tsx','scripts/adapters/uq-undergraduate-catalog.ts']},
  {schoolId:'catalog-hong-kong-3',country:'Hong Kong',platform:'official-undergraduate-directory',command:[node,'--import','tsx','scripts/adapters/hong-kong-official-program-list.ts','--institution=eduhk']},
  {schoolId:'catalog-hong-kong-4',country:'Hong Kong',platform:'hkmu-embedded-complete-undergraduate-dataset',command:[node,'--import','tsx','scripts/adapters/hkmu-undergraduate-catalog.ts']},
  {schoolId:'catalog-singapore-3',country:'Singapore',platform:'wordpress-rest-complete-program-collection',command:[node,'--import','tsx','scripts/adapters/wordpress-program-catalog.ts','--institution=lasalle']},
  {schoolId:'catalog-singapore-0',country:'Singapore',platform:'sutd-complete-undergraduate-majors',command:[node,'--import','tsx','scripts/adapters/sutd-undergraduate-catalog.ts']},
  {schoolId:'polyu',country:'Hong Kong',platform:'polyu-applicant-route-directory',command:[node,'--import','tsx','scripts/adapters/polyu-undergraduate-catalog.ts']},
  {schoolId:'catalog-france-13',country:'France',platform:'audencia-official-undergraduate-cards',command:[node,'--import','tsx','scripts/adapters/audencia-undergraduate-catalog.ts']},
  {schoolId:'catalog-france-9',country:'France',platform:'neoma-official-undergraduate-cards',command:[node,'--import','tsx','scripts/adapters/neoma-undergraduate-catalog.ts']},
  {schoolId:'catalog-ireland-0',country:'Ireland',platform:'dcu-drupal-faculty-course-views',command:[node,'--import','tsx','scripts/adapters/dcu-undergraduate-catalog.ts']},
  {schoolId:'trinity',country:'Ireland',platform:'trinity-terminalfour-undergraduate-a-z',command:[node,'--import','tsx','scripts/adapters/trinity-undergraduate-catalog.ts']},
  {schoolId:'catalog-ireland-5',country:'Ireland',platform:'tu-dublin-terminalfour-exact-course-directory',command:[node,'--import','tsx','scripts/adapters/tu-dublin-undergraduate-catalog.ts']},
  {schoolId:'catalog-netherlands-1',country:'Netherlands',platform:'drupal-study-finder',command:[node,'--import','tsx','scripts/adapters/drupal-study-finder-undergraduate-catalog.ts','--institution=erasmus']},
  {schoolId:'catalog-netherlands-6',country:'Netherlands',platform:'drupal-study-finder',command:[node,'--import','tsx','scripts/adapters/drupal-study-finder-undergraduate-catalog.ts','--institution=radboud']},
  {schoolId:'catalog-netherlands-13',country:'Netherlands',platform:'han-same-domain-finder-api',command:[node,'--import','tsx','scripts/adapters/han-undergraduate-catalog.ts']},
  {schoolId:'catalog-netherlands-0',country:'Netherlands',platform:'bloomreach-list-json',command:[node,'--import','tsx','scripts/adapters/uva-undergraduate-catalog.ts']},
  {schoolId:'catalog-netherlands-12',country:'Netherlands',platform:'fontys-unpaginated-programme-finder',command:[node,'--import','tsx','scripts/adapters/fontys-undergraduate-catalog.ts']},
  {schoolId:'catalog-switzerland-0',country:'Switzerland',platform:'epfl-official-bachelor-directory',command:[node,'--import','tsx','scripts/adapters/epfl-undergraduate-catalog.ts']},
  {schoolId:'eth',country:'Switzerland',platform:'eth-aem-complete-bachelor-directory',command:[node,'--import','tsx','scripts/adapters/eth-undergraduate-catalog.ts']},
  {schoolId:'catalog-switzerland-1',country:'Switzerland',platform:'uzh-structured-bachelor-directory',command:[node,'--import','tsx','scripts/adapters/uzh-undergraduate-catalog.ts']},
  {schoolId:'cityu-hk',country:'Hong Kong',platform:'official-undergraduate-directory',command:[node,'--import','tsx','scripts/adapters/cityu-undergraduate-catalog.ts']},
]
const run=(command:string[],stageDirectory:string)=>new Promise<void>((resolvePromise,reject)=>{const child=spawn(command[0],command.slice(1),{cwd:root,stdio:'inherit',env:{...process.env,PATHFINDER_CATALOG_STAGE_DIR:stageDirectory}});child.on('exit',code=>code===0?resolvePromise():reject(new Error(`${command.join(' ')} exited ${code}`)));child.on('error',reject)})

const main=async()=>{
  const platform=process.argv.find(arg=>arg.startsWith('--platform='))?.slice(11)
  const country=process.argv.find(arg=>arg.startsWith('--country='))?.slice(10)
  const school=process.argv.find(arg=>arg.startsWith('--school='))?.slice(9)
  const retryFailedOnly=process.argv.includes('--retry-failed-only')
  const reimportComplete=process.argv.includes('--reimport-complete')
  const concurrency=Math.max(1,Math.min(6,Number(process.argv.find(arg=>arg.startsWith('--concurrency='))?.slice(14)||3)))
  const state=JSON.parse(await readFile(statePath,'utf8')) as BatchState
  const identitySnapshot=JSON.parse(await readFile(identitySnapshotPath,'utf8')) as ProgramIdentitySnapshot
  const completeCatalogs=new Set((identitySnapshot.catalogs||[]).filter(record=>record.status==='complete').map(record=>record.schoolId))
  const selected=registry.filter(item=>(!platform||item.platform===platform)&&(!country||item.country===country)&&(!school||item.schoolId===school))
  const pending:AdapterDefinition[]=[]
  for(const item of selected){
    const current=state.institutions[item.schoolId]
    if(!reimportComplete&&(current?.status==='complete'||completeCatalogs.has(item.schoolId))){process.stdout.write(`[skip complete snapshot] ${item.schoolId}\n`);continue}
    if(retryFailedOnly&&current?.status!=='failed'&&current?.status!=='partial'){process.stdout.write(`[skip no failures] ${item.schoolId}\n`);continue}
    pending.push(item)
  }
  const stageDirectory=await mkdtemp(join(tmpdir(),'pathfinder-catalog-batch-'))
  try{
    const cursor={value:0}
    const failures:Array<{schoolId:string;reason:string}>=[]
    const worker=async()=>{while(cursor.value<pending.length){const item=pending[cursor.value++];try{await run(item.command,stageDirectory)}catch(error){failures.push({schoolId:item.schoolId,reason:String(error)})}}}
    await Promise.all(Array.from({length:Math.min(concurrency,Math.max(1,pending.length))},()=>worker()))
    const stagedFiles=(await readdir(stageDirectory)).filter(file=>file.endsWith('.json')).sort()
    const staged=await Promise.all(stagedFiles.map(async file=>JSON.parse(await readFile(resolve(stageDirectory,file),'utf8')) as CatalogReconciliation))
    await importCatalogReconciliations(staged)
    process.stdout.write(`[bulk import] ${staged.length} institution catalog reconciliation(s) merged in one snapshot transaction.\n`)
    await updateJsonAtomic<BatchState>(statePath,current=>({...current,generatedAt:new Date().toISOString()}))
    if(failures.length)throw new Error(`${failures.length} catalog adapter(s) failed: ${failures.map(item=>`${item.schoolId}: ${item.reason}`).join('; ')}`)
  }finally{
    await rm(stageDirectory,{recursive:true,force:true})
  }
}

await main()
