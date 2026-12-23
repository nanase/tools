/**
 * ヴァイオリンの図の下絵（src/tools/violin/bake/*.webp）を作る。
 *
 *   bun run data:violin-figures              2 枚の図を図の 2 倍の大きさで作る
 *   bun run data:violin-figures --draft DIR  8 割の大きさ・画素ごとに光線 1 本で DIR に作る（確認用）
 *   --top・--player を付けると、その図だけを作る
 *
 * 図ごとに、全体の絵と、弓の影より上に出る指板・駒だけの絵の 2 枚を書く。
 * 画像は CC BY-SA 3.0 で公開する（f 字孔の輪郭が CC BY-SA 3.0 の写真から来ているため。SOURCES.md）
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isMainThread } from 'node:worker_threads';
import sharp from 'sharp';
import { PLAYER_CAM, TOP_CAM } from '../figure';
import { trace } from './scene';

type View = 'top' | 'player';
interface Job {
  view: View;
  /** 図の 1 px あたりの画素の数・1 画素の光線の数（1 辺） */
  k: number;
  aa: number;
  y0: number;
  y1: number;
}
const W: Record<View, number> = { top: 1000, player: 1000 },
  H: Record<View, number> = { top: 320, player: 360 };

function ray(view: View, px: number, py: number): { o: number[]; d: number[]; far: number } {
  if (view === 'top')
    return { o: [(TOP_CAM.CY - py) / TOP_CAM.S, 60, (TOP_CAM.BRX - px) / TOP_CAM.S], d: [0, -1, 0], far: 170 };
  const { EYE, FW, RT, UP, PQ } = PLAYER_CAM,
    a = (px - PQ.ox) / PQ.sc,
    b = -(py - PQ.oy) / PQ.sc,
    v = [0, 1, 2].map((i) => FW[i] + RT[i] * a + UP[i] * b),
    l = Math.hypot(...v);
  return { o: EYE, d: v.map((x) => x / l), far: 1100 };
}
const enc = (v: number) => {
  /* 明るい所をゆるやかに抑え、sRGB にする */
  const t = v / (1 + 0.35 * v),
    s = t <= 0.0031308 ? 12.92 * t : 1.055 * t ** (1 / 2.4) - 0.055;
  return Math.max(0, Math.min(255, Math.round(255 * s)));
};
function render(j: Job): { all: Uint8Array; above: Uint8Array } {
  const w = Math.round(W[j.view] * j.k),
    n = w * (j.y1 - j.y0),
    all = new Uint8Array(n * 4),
    above = new Uint8Array(n * 4);
  for (let y = j.y0; y < j.y1; y++)
    for (let x = 0; x < w; x++) {
      const s = [0, 0, 0],
        t = [0, 0, 0];
      let a = 0,
        b = 0;
      for (let q = 0; q < j.aa * j.aa; q++) {
        const r = ray(j.view, (x + ((q % j.aa) + 0.5) / j.aa) / j.k, (y + (Math.floor(q / j.aa) + 0.5) / j.aa) / j.k),
          h = trace(r.o, r.d, r.far);
        if (!h) continue;
        a++;
        for (let c = 0; c < 3; c++) s[c] += h.c[c];
        if (h.above) {
          b++;
          for (let c = 0; c < 3; c++) t[c] += h.c[c];
        }
      }
      const o = ((y - j.y0) * w + x) * 4;
      if (a) all.set([enc(s[0] / a), enc(s[1] / a), enc(s[2] / a), Math.round((255 * a) / (j.aa * j.aa))], o);
      if (b) above.set([enc(t[0] / b), enc(t[1] / b), enc(t[2] / b), Math.round((255 * b) / (j.aa * j.aa))], o);
    }
  return { all, above };
}

if (!isMainThread) {
  self.onmessage = (e: MessageEvent<Job>) => postMessage(render(e.data));
} else {
  const di = process.argv.indexOf('--draft'),
    draft = di > 0,
    out = draft ? process.argv[di + 1] : fileURLToPath(new URL('.', import.meta.url)),
    k = draft ? 1.6 : 2,
    aa = draft ? 1 : 3,
    views: View[] = ['top', 'player'],
    picked = views.filter((v) => process.argv.includes(`--${v}`)),
    only = picked.length ? picked : views;
  if (!out || out.startsWith('--')) throw new Error('--draft の後に、画像を置くフォルダを指定してください');
  mkdirSync(out, { recursive: true });
  const ws = Array.from({ length: 6 }, () => new Worker(import.meta.url));
  for (const view of only) {
    const h = Math.round(H[view] * k),
      w = Math.round(W[view] * k),
      all = new Uint8Array(w * h * 4),
      above = new Uint8Array(w * h * 4),
      rows: number[] = [];
    for (let y = 0; y < h; y += 16) rows.push(y);
    await Promise.all(
      ws.map(async (wk) => {
        for (let y0 = rows.shift(); y0 !== undefined; y0 = rows.shift()) {
          const y = y0,
            r = await new Promise<ReturnType<typeof render>>((ok, ng) => {
              wk.onmessage = (e) => ok(e.data);
              wk.onerror = (e) => ng(new Error(e.message));
              wk.postMessage({ view, k, aa, y0: y, y1: Math.min(h, y + 16) } satisfies Job);
            });
          all.set(r.all, y * w * 4);
          above.set(r.above, y * w * 4);
        }
      }),
    );
    for (const [name, d] of [
      [view, all],
      [`${view}-above`, above],
    ] as const) {
      const f = join(out, `${name}.webp`),
        info = await sharp(d, { raw: { width: w, height: h, channels: 4 } })
          .webp({ quality: 80, alphaQuality: 90, effort: 6 })
          .toFile(f);
      console.log(f, `${(info.size / 1000).toFixed(0)} kB`);
    }
  }
  for (const wk of ws) wk.terminate();
}
