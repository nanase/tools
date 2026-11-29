import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { open } from './cdp.mjs';
const here = dirname(fileURLToPath(import.meta.url));
const B = await open(pathToFileURL(join(here, '..', 'geyser-card-1.html')).href, join(here, 'shots-card'), 9453);
const { ev, shotEl, sleep, errors, size } = B;
await size(1300, 900);
const anim = {};
for (const c of ['a', 'b', 'c', 'd', 'e']) { const a1 = await ev(`document.querySelector('svg[data-c="${c}"]').innerHTML`); await sleep(500); anim[c] = a1 !== (await ev(`document.querySelector('svg[data-c="${c}"]').innerHTML`)); }
await ev('__c.setRun(false);__c.paint(0)'); await sleep(150);
await shotEl('t0', 'main');
for (const t of [1.6, 2.8, 4.4]) { await ev(`(()=>{for(const s of document.querySelectorAll('svg[data-c]')){const c=__c.CANDS.find(q=>q.id===s.dataset.c); if(c) s.innerHTML=c.art(${t}%c.loop)}})()`); await shotEl('t' + t, '#cands'); }
await ev(`document.documentElement.dataset.theme='light'; __c.paint(0)`); await sleep(200);
await shotEl('t0-light', 'main');
console.log(JSON.stringify({ errors, anim }));
await B.close(); process.exit(0);
