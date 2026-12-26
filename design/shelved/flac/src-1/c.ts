/** C 案: 波形を予測と残りに分け、足して戻す。MP3 との違いは差の音で示す */
import { COL, clearedSurface, trigger } from '@lib/gfx/wave-canvas';
import { comma } from '@lib/num/format';
import { Choice } from '@lib/ui/choice';
import { $, $$, setText as txt } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { RM } from '@lib/ui/motion';
import type { Job, Out } from '../mp3/worker';
import { Engine, type Res, residualTrack, toF } from './engine';
import { alphaOf } from './ink';
import { FS } from './sounds';
import { mainSub } from './sub';

const top = $<HTMLCanvasElement>('#fc-top'),
  low = $<HTMLCanvasElement>('#fc-low');
let res: Res | null = null,
  t = 0.42,
  dirty = true,
  peak = 0.2,
  zoom = 16,
  kbps = 128,
  org: Float32Array[] = [],
  fl: Float32Array[] = [],
  mp: Float32Array[] | null = null,
  md: Float32Array[] | null = null;
/** 図に出す 1 本: 合わせた音・残り。残りは、設定を変えたときになめらかに動かす */
let sum = new Float32Array(1),
  rest = new Float32Array(1),
  from = new Float32Array(1),
  mix = 1,
  name = '';
const mute = () => fl.map((c) => new Float32Array(c.length)),
  tracks = () => [org, res ? residualTrack(res) : org, fl, mute(), mp ?? mute(), md ?? mute()];
const w = new Worker(new URL('../mp3/worker.ts', import.meta.url), { type: 'module' });
let job = 0,
  key = '';
function askMp3(): void {
  mp = null;
  md = null;
  txt('#fc-m', '計算中…');
  const id = ++job;
  w.postMessage({ kind: 'src', srcKey: String(id), ch: org.map((c) => c.slice()) } satisfies Job);
  w.postMessage({ kind: 'enc', id, kbps, lp: kbps === 128 ? 16500 : 20000, capture: 0 } satisfies Job);
}
w.onmessage = async (e: MessageEvent<Out>) => {
  const m = e.data;
  if (m.kind === 'src' || m.kind === 'prog' || m.id !== job || !res) return;
  if (m.kind === 'enc') {
    const b = await new OfflineAudioContext(2, FS, FS).decodeAudioData(m.bytes.slice().buffer as ArrayBuffer);
    if (m.id !== job) return;
    w.postMessage({ kind: 'an', id: m.id, lp: 16500, dec: Array.from({ length: b.numberOfChannels }, (_, c) => b.getChannelData(c)) } satisfies Job);
    return;
  }
  mp = m.al;
  md = m.diff;
  let n = 0,
    d = 0;
  m.diff.forEach((c) => {
    for (const v of c) {
      n++;
      if (Math.abs(v) * 32768 >= 0.5) d++;
    }
  });
  txt('#fc-m', `${comma(d)} / ${comma(n)} 個`);
  en.play(tracks());
  dirty = true;
};
const en = new Engine({
  root: $('#fl'),
  sel: 0,
  tracks: (r) => {
    res = r;
    org = r.ch.map(toF);
    fl = r.dec.map(toF);
    return tracks();
  },
  onRes: (r) => {
    const n = r.ch[0].length;
    from = rest.length === n ? rest.map((v, i) => from[i] + (v - from[i]) * mix) : new Float32Array(n);
    sum = new Float32Array(n);
    rest = new Float32Array(n);
    for (const f of r.enc.frames) {
      const { s, name: nm } = mainSub(f),
        raw = s.kind === 'verbatim' || s.kind === 'constant' ? s.x : s.res;
      name = nm;
      for (let i = 0; i < f.n; i++) {
        sum[f.start + i] = s.x[i] / 32768;
        rest[f.start + i] = (i < s.order ? s.x[i] : raw[i]) / 32768;
      }
    }
    mix = RM.matches ? 1 : 0;
    txt('#fc-f', `${comma(r.miss)} / ${comma(n * r.ch.length)} 個`);
    const k = `${r.src}|${en.gain}|${n}|${kbps}|${r.src === 'file' ? r.ch[0].slice(0, 5000).join() : ''}`;
    if (k !== key) {
      key = k;
      askMp3();
    }
    dirty = true;
  },
  color: (s) => (s === 1 ? COL.ch1 : s > 3 ? COL.err : COL.ch2),
});

/** 波形 1 本。at は標本の番号から値を読む */
function wave(g: CanvasRenderingContext2D, at: (i: number) => number, i0: number, n: number, x0: number, pw: number, cy: number, k: number, lim: number, c: string): void {
  g.strokeStyle = c;
  g.lineWidth = 1.8;
  g.lineJoin = 'round';
  g.beginPath();
  for (let i = 0; i <= n; i++) {
    const y = cy - Math.max(-lim, Math.min(lim, at(i0 + i) * k)),
      x = x0 + (i / n) * pw;
    if (i) g.lineTo(x, y);
    else g.moveTo(x, y);
  }
  g.stroke();
}
function draw(now: number): void {
  const a = clearedSurface(top),
    b = clearedSurface(low);
  if (!a || !b || !res) return;
  const len = sum.length,
    small = a.w < 560,
    n = small ? 700 : 1300,
    i0 = Math.max(0, Math.min(len - n - 1, Math.round(trigger(sum, FS, now) * FS)));
  let m = 0;
  for (let i = 0; i < n; i++) m = Math.max(m, Math.abs(sum[i0 + i]));
  peak += (Math.max(m, 0.002) - peak) * 0.12;
  const { g, w: W, h: H } = a,
    L = small ? 98 : 134,
    lane = H / 3,
    k = (lane * 0.42) / peak,
    e = mix * mix * (3 - 2 * mix),
    r = (i: number) => (from[i] ?? 0) + ((rest[i] ?? 0) - (from[i] ?? 0)) * e;
  const bits = (8 * res.flac) / (sum.length * res.ch.length);
  g.fillStyle = COL.screen;
  g.fillRect(0, 0, W, H);
  const rows: [string, string, string, (i: number) => number][] = [
    ['予測', small ? '直前の値から' : '直前の値から計算', alphaOf(COL.ink, 0.75), (i) => sum[i] - r(i)],
    ['残り', small ? '書く' : 'ファイルに書く', COL.ch1, r],
    ['戻した音', name || '元の音と同じ', COL.ch2, (i) => sum[i]],
  ];
  rows.forEach(([t1, t2, c, f], q) => {
    const cy = lane * (q + 0.5);
    if (q === 1) {
      g.fillStyle = alphaOf(COL.ch1, 0.1);
      g.fillRect(0, lane, W, lane);
    }
    g.strokeStyle = COL.grid2;
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(L, Math.round(cy) + 0.5);
    g.lineTo(W, Math.round(cy) + 0.5);
    if (q) {
      g.moveTo(0, Math.round(lane * q) + 0.5);
      g.lineTo(W, Math.round(lane * q) + 0.5);
    }
    g.stroke();
    wave(g, f, i0, n, L, W - L, cy, k, lane * 0.47, c);
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.fillStyle = COL.ink;
    g.font = `600 ${small ? 13 : 15}px ${COL.sans}`;
    g.fillText(t1, small ? 24 : 34, cy - 9);
    g.font = `${small ? 11 : 12}px ${COL.sans}`;
    g.fillStyle = q === 1 ? COL.ch1 : COL.ink2;
    g.fillText(t2, small ? 24 : 34, cy + 10);
    if (q === 1) {
      g.textAlign = 'right';
      g.textBaseline = 'top';
      g.fillText(`1 標本 16 → ${bits.toFixed(1)} ビット`, W - 10, lane + 8);
      g.textAlign = 'left';
      g.textBaseline = 'middle';
    }
    if (q) {
      g.font = `700 20px ${COL.mono}`;
      g.fillStyle = COL.ink2;
      g.fillText(q === 1 ? '+' : '=', small ? 6 : 10, cy - 9);
    }
  });
  /* 差: 左が FLAC、右が MP3 */
  const G = b.g,
    hw = (b.w - 10) / 2,
    kk = ((b.h * 0.42) / peak) * zoom;
  G.fillStyle = COL.screen;
  G.fillRect(0, 0, b.w, b.h);
  const x = org[0],
    y = fl[0],
    z = md?.[0];
  wave(G, (i) => x[i] - y[i], i0, n, 0, hw, b.h / 2, kk, b.h * 0.47, COL.ch1);
  if (z) wave(G, (i) => z[i], i0, n, hw + 10, hw, b.h / 2, kk, b.h * 0.47, COL.err);
  G.fillStyle = COL.grid2;
  G.fillRect(hw + 4, 0, 1, b.h);
  G.font = `600 12px ${COL.sans}`;
  G.textBaseline = 'top';
  G.fillStyle = COL.ink;
  G.fillText('元の音 − FLAC', 8, 6);
  G.fillText(z ? '元の音 − MP3' : '元の音 − MP3（計算中…）', hw + 18, 6);
}
frameLoop(
  (dt) => {
    const pl = en.deck.playing;
    if (en.panel.dirty || pl) {
      en.panel.dirty = false;
      en.panel.paint();
      if (!pl && en.deck.pos()) t = en.deck.pos();
      dirty = true;
    }
    if (!res) return;
    if (mix < 1) {
      mix = Math.min(1, mix + dt * 1.6);
      dirty = true;
    }
    if (pl) t = en.deck.pos();
    else if (!RM.matches) {
      t += dt * 0.012;
      if (t > sum.length / FS - 0.05) t = 0;
      dirty = true;
    }
    if (dirty) draw(t);
    dirty = false;
  },
  { maxDt: 0.1 },
).start();
new Choice($('#fc-zoom'), (v) => {
  zoom = Number(v);
  dirty = true;
});
new Choice($('#fc-kbps'), (v) => {
  kbps = Number(v);
  key = '';
  en.ask();
});
/* 段を押すと、その音を聴く */
top.addEventListener('click', (e) => {
  const r = top.getBoundingClientRect(),
    q = Math.floor(((e.clientY - r.top) / r.height) * 3);
  if (q < 1) return;
  $$<HTMLButtonElement>('#ls-keys .pcm-key')[q === 1 ? 1 : 2].click();
  if (!en.deck.playing) void en.deck.play();
});
low.addEventListener('click', (e) => {
  const r = low.getBoundingClientRect();
  $$<HTMLButtonElement>('#ls-keys .pcm-key')[e.clientX - r.left < r.width / 2 ? 3 : 5].click();
  if (!en.deck.playing) void en.deck.play();
});
new ResizeObserver(() => {
  dirty = true;
}).observe(top);
Object.assign(window, { fl: { en } });
