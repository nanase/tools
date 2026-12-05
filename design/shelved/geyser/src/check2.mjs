// 温まる段階で 0.3 秒おきに 3 枚撮る（ちらつきの確認）。明暗を引数で
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { open } from './cdp.mjs';
const here = dirname(fileURLToPath(import.meta.url));
const B = await open(pathToFileURL(join(here, '..', process.argv[2])).href, join(here, 'shots2'), 9455);
const { ev, shotEl, sleep, errors } = B;
if (process.argv[3]) await ev(`document.documentElement.dataset.theme='${process.argv[3]}'`);
await sleep(500);
await ev('__gy.advance(240)'); await sleep(1500); // 噴出の後へ
for (const [tag, sec] of [['steam', 0], ['fill', 300], ['heat', 2400], ['over', 0]]) {
  if (tag === 'over') { for (let i = 0; i < 400 && (await ev('__gy.gm.st.phase')) !== 'over'; i++) await ev('__gy.advance(30)'); await sleep(2500); }
  else if (sec) { await ev(`__gy.advance(${sec})`); await sleep(2500); }
  const ph = await ev('__gy.gm.st.phase + " x" + __gy.mult.toFixed(1)');
  for (let i = 0; i < 2; i++) { await shotEl(`${tag}-${i}`, '.gy-figs'); await sleep(300); }
  console.log(tag, ph);
}
console.log(JSON.stringify({ errors }));
await B.close(); process.exit(0);
