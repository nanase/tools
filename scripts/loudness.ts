/**
 * 音の出るページを既定のまま鳴らし、ラウドネス（LUFS）を測る。目標と決め方は DEVELOPMENT.md の「音の大きさ」
 *
 *   bun run dev                       # 別の端末で開発サーバを起動しておく
 *   bun run loudness                  # SCENES の全ページ
 *   bun run loudness piano sort       # 指定したページだけ
 *   bun run loudness --base http://127.0.0.1:4330 piano
 *
 * ヘッドレスの Edge（なければ環境変数 BROWSER のブラウザ）を CDP で動かす。
 * ページの AudioContext の destination の手前に AudioWorklet を挟み、K 特性の二乗平均を 100 ms ごとに集める
 */
import { openTab, playScene } from './audio-scene';
import { type Block, tap, tapProcessor } from './audio-tap';
import { launchHeadless } from './headless';
import { cdp } from './lib/cdp';
import { needDevServer } from './lib/cli';
import { endIfArgsOnly } from './lib/heavy-lock';
import { activeRatio, integrated } from './loudness-meter';
import { SCENES } from './loudness-scenes';

/** 新しいページの既定の大きさの目標 [LUFS]。±2 LU に収める */
const TARGET = -26;
const TOL = 2;

/* ---------- ブラウザ ---------- */
const args = process.argv.slice(2);
let base = 'http://127.0.0.1:4321';
const bi = args.indexOf('--base');
if (bi >= 0) base = args.splice(bi, 2)[1].replace(/\/$/, '');
const pages = args.length ? args : Object.keys(SCENES);
for (const p of pages)
  if (!SCENES[p]) throw new Error(`${p} の場面がありません。scripts/loudness-scenes.ts の SCENES に足してください`);
await needDevServer(base);
endIfArgsOnly();

const { port, close } = launchHeadless('loudness', [
  '--autoplay-policy=no-user-gesture-required',
  '--window-size=1400,1000',
]);

/* ---------- 測る ---------- */
await cdp(port);
const rows: [string, string][] = [];
const f1 = (v: number) => (Number.isFinite(v) ? v.toFixed(1).replace('-', '−') : '—');
for (const p of pages) {
  const sc = SCENES[p],
    tab = await openTab(port);
  try {
    await playScene(tab, base, p, sc, [`(${tap.toString()})(${JSON.stringify(tapProcessor(false))}, false)`]);
    const ctxs = await tab.run<Block[][]>('window.__lu.take()');
    /* AudioContext が複数あれば、いちばん大きいものを採る */
    const best = ctxs
      .map((b) => ({
        I: integrated(b.map((x) => x[0])),
        act: activeRatio(b.map((x) => x[0])),
        pk: 20 * Math.log10(Math.max(1e-12, ...b.map((x) => x[1]))),
      }))
      .sort((a, b) => b.I - a.I)[0];
    if (!best || !Number.isFinite(best.I)) rows.push([p, '音が出ません']);
    else {
      const diff = best.I - TARGET - (sc.ear ?? 0),
        mark = Math.abs(diff) <= TOL ? '' : `  ← 既定の音量を ${f1(-diff)} dB`;
      rows.push([
        p,
        `${f1(best.I)} LUFS  差 ${diff >= 0 ? '+' : ''}${f1(diff)}${sc.ear ? `（耳で ${sc.ear >= 0 ? '+' : ''}${f1(sc.ear)} LU）` : ''}  ピーク ${f1(best.pk)} dBFS  音のある区間 ${Math.round(best.act * 100)} %${mark}`,
      ]);
    }
  } catch (e) {
    rows.push([p, `測れません: ${String(e).slice(0, 200)}`]);
  }
  console.log(rows[rows.length - 1].map((s, i) => (i ? s : s.padEnd(20))).join(''));
  await tab.close();
}
console.log(`目標 ${f1(TARGET)} LUFS ± ${TOL} LU`);

close();
process.exit(0);
