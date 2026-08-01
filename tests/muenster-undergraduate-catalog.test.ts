import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseMuensterDirectory } from '../scripts/adapters/muenster-undergraduate-catalog'

test('Münster current directory preserves multiple exact awards for one subject',()=>{const html='<tr><td class="tab4">Bildungswissenschaften</td><td class="tab4"><a href="zeigefach.php?nr=1" title="Bachelor für das Lehramt an Grundschulen">BA(G)</a><br><a href="zeigefach.php?nr=2" title="Master of Education">MEd(G)</a></td></tr>';assert.deepEqual(parseMuensterDirectory(html),[{officialName:'Bildungswissenschaften',programUrl:'https://www.uni-muenster.de/ZSB/studienfuehrer/zeigefach.php?nr=1',degreeCode:'BA(G)',degreeTitle:'Bachelor für das Lehramt an Grundschulen'},{officialName:'Bildungswissenschaften',programUrl:'https://www.uni-muenster.de/ZSB/studienfuehrer/zeigefach.php?nr=2',degreeCode:'MEd(G)',degreeTitle:'Master of Education'}])})
