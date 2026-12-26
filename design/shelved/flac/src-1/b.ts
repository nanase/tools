/** B 案: 音の全体の大きさと、値の分布 */
import { COL, clearedSurface } from '@lib/gfx/wave-canvas';
import { $, $$, setText as txt } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { RM } from '@lib/ui/motion';
import { Engine, type Res, residualTrack, toF } from './engine';
import { alphaOf } from './ink';
import { FS, type SoundId } from './sounds';
import { mainSub } from './sub';

const top = $<HTMLCanvasElement>('#fb-top'),
  dist = $<HTMLCanvasElement>('#fb-dist'),
  L = 46,
  R = 10;
let res: Res | null = null,
  sel = 0,
  auto = 0,
  hold = 0,
  dirty = true,
  /** 波形の最大の大きさ */
  peak = 1,
  /** ブロックごとの 1 標本あたりのビット数。動かしている値と、行き先 */
  now: number[] = [],
  goal: number[] = [],
  /** 分布: 値の桁数ごとの割合。元の値と残り */
  hx = new Float64Array(18),
  hr = new Float64Array(18);
const en = new Engine({
  root: $('#fl'),
  sel: 0,
  tracks: (r) => [r.ch.map(toF), residualTrack(r), r.dec.map(toF)],
  onRes: (r) => {
    res = r;
    peak = r.ch[0].reduce((q, v) => Math.max(q, Math.abs(v)), 1);
    goal = r.enc.frames.map((f) => (8 * f.bytes) / f.n / r.ch.length);
    if (now.length !== goal.length) now = goal.map((_, i) => (now.length ? now[Math.floor((i * now.length) / goal.length)] : 16));
    sel = Math.min(sel, goal.length - 1);
    dirty = true;
  },
  onRate: (src: SoundId, v) => {
    const b = document.querySelector<HTMLElement>(`#fb-list [data-v="${src}"]`);
    if (!b || v === null) return;
    b.style.setProperty('--p', `${Math.min(100, 100 * v)}%`);
    txt(b.querySelector('b'), `${(100 * v).toFixed(v < 0.1 ? 1 : 0)} %`);
  },
  color: (s) => (s === 1 ? COL.ch1 : COL.ch2),
});
const digits = (v: number) => (v ? 32 - Math.clz32(Math.abs(v)) : 0);

function drawTop(): void {
  const a = clearedSurface(top);
  if (!a || !res) return;
  const { g, w: W, h: H } = a,
    n = res.ch[0].length,
    PW = W - L - R,
    X = (i: number) => L + (i / n) * PW,
    wh = Math.round(H * 0.3),
    y0 = wh + 20,
    y1 = H - 22,
    Y = (b: number) => y1 - (b / 18) * (y1 - y0);
  g.fillStyle = COL.screen;
  g.fillRect(0, 0, W, H);
  const f = res.enc.frames[sel],
    xa = X(f.start),
    xb = X(f.start + f.n);
  g.fillStyle = alphaOf(COL.accent, 0.13);
  g.fillRect(xa, 0, Math.max(2, xb - xa), y1);
  /* 波形 */
  g.fillStyle = COL.ch2;
  const st = n / PW,
    x = res.ch[0];
  for (let px = 0; px < PW; px++) {
    let lo = 0,
      hi = 0;
    for (let i = Math.floor(px * st); i < (px + 1) * st && i < n; i += 3) {
      if (x[i] < lo) lo = x[i];
      if (x[i] > hi) hi = x[i];
    }
    const m = wh / 2 + 6,
      k = (wh / 2) * 0.95;
    g.fillRect(L + px, m - (hi / peak) * k, 1, Math.max(1, ((hi - lo) / peak) * k));
  }
  /* WAV の 16 ビットの面と、FLAC の面 */
  g.fillStyle = alphaOf(COL.ink3, 0.2);
  g.fillRect(L, Y(16), PW, y1 - Y(16));
  const gap = PW / now.length > 6 ? 1.5 : 0;
  res.enc.frames.forEach((fr, i) => {
    const a0 = X(fr.start),
      b0 = X(fr.start + fr.n);
    g.fillStyle = i === sel ? COL.ch1 : alphaOf(COL.ch1, 0.72);
    g.fillRect(a0, Y(now[i]), Math.max(0.8, b0 - a0 - gap), y1 - Y(now[i]));
  });
  g.strokeStyle = COL.ink3;
  g.lineWidth = 1;
  g.setLineDash([5, 4]);
  g.beginPath();
  g.moveTo(L, Math.round(Y(16)) + 0.5);
  g.lineTo(W - R, Math.round(Y(16)) + 0.5);
  g.stroke();
  g.setLineDash([]);
  g.font = `500 11px ${COL.mono}`;
  g.textAlign = 'right';
  g.textBaseline = 'middle';
  g.fillStyle = COL.ink2;
  for (const b of [0, 4, 8, 12, 16]) g.fillText(String(b), L - 6, Y(b));
  g.font = `600 12px ${COL.sans}`;
  g.textAlign = 'left';
  g.fillText('1 標本あたりのビット数', L, y0 - 5);
  if (en.deck.playing) {
    g.fillStyle = COL.accent;
    g.fillRect(L + (en.deck.pos() / en.deck.dur) * PW - 1, 0, 2, y1);
  }
  g.font = `11px ${COL.sans}`;
  g.fillStyle = COL.ink2;
  g.textBaseline = 'bottom';
  g.textAlign = 'right';
  g.fillText(`時間 → ${(n / FS).toFixed(0)} 秒`, W - R, H - 3);
  g.textAlign = 'left';
  g.fillText('列 1 つがブロック 1 つ', L, H - 3);
}
function drawDist(): void {
  const a = clearedSurface(dist);
  if (!a || !res) return;
  const { g, w: W, h: H } = a,
    f = res.enc.frames[sel],
    { s } = mainSub(f),
    plain = s.kind === 'verbatim' || s.kind === 'constant',
    B = 17,
    PW = W - L - R,
    bw = PW / B,
    y1 = H - 34,
    y0 = 14,
    tx = new Float64Array(18),
    tr = new Float64Array(18);
  let m = 0;
  for (let i = 0; i < f.n; i++) {
    tx[digits(s.x[i])] += 1 / f.n;
    if (!plain) tr[digits(s.res[i])] += 1 / f.n;
  }
  for (let i = 0; i < 18; i++) {
    hx[i] += (tx[i] - hx[i]) * 0.2;
    hr[i] += (tr[i] - hr[i]) * 0.2;
    m = Math.max(m, hx[i], hr[i]);
  }
  g.fillStyle = COL.screen;
  g.fillRect(0, 0, W, H);
  const Y = (v: number) => y1 - (v / Math.max(0.3, m)) * (y1 - y0) * 0.94;
  const bars = (h: Float64Array, c: string, dx: number) => {
    g.fillStyle = c;
    for (let i = 0; i < B; i++) g.fillRect(L + i * bw + dx * bw + 1, Y(h[i]), bw * 0.42, y1 - Y(h[i]));
  };
  bars(hx, alphaOf(COL.ch2, 0.85), 0.05);
  bars(hr, COL.ch1, 0.5);
  g.strokeStyle = COL.grid2;
  g.beginPath();
  g.moveTo(L, y1 + 0.5);
  g.lineTo(W - R, y1 + 0.5);
  g.stroke();
  g.fillStyle = COL.ink2;
  g.font = `500 11px ${COL.mono}`;
  g.textAlign = 'center';
  g.textBaseline = 'top';
  for (let i = 0; i < B; i += W < 420 ? 2 : 1) g.fillText(String(i), L + (i + 0.5) * bw, y1 + 4);
  g.font = `11px ${COL.sans}`;
  g.textAlign = 'right';
  g.fillText('値の大きさを 2 進数で書いたときの桁数 →', W - R, y1 + 19);
  g.save();
  g.translate(14, (y0 + y1) / 2);
  g.rotate(-Math.PI / 2);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('標本の割合', 0, 0);
  g.restore();
  const same = plain ? '予測を使わず、そのまま書いたブロック' : '';
  txt('#fb-no', `ブロック ${sel + 1} / ${res.enc.frames.length}`);
  txt('#fb-how', same || (s.kind === 'fixed' ? `直前の ${s.order} 個から予測` : `直前の ${s.order} 個と計算した係数で予測`));
  const mean = (x: Int32Array) => x.reduce((q, v) => q + Math.abs(v), 0) / f.n;
  txt('#fb-mx', Math.round(mean(s.x)).toLocaleString());
  txt('#fb-mr', plain ? '—' : mean(s.res).toFixed(mean(s.res) < 10 ? 1 : 0));
}
frameLoop(
  (dt) => {
    if (!res) return;
    const pl = en.deck.playing;
    if (en.panel.dirty || pl) {
      en.panel.dirty = false;
      en.panel.paint();
    }
    hold = Math.max(0, hold - dt);
    let s = sel;
    if (pl) s = Math.min(res.enc.frames.length - 1, Math.floor((en.deck.pos() * FS) / res.enc.frames[0].n));
    else if (!RM.matches && !hold) {
      /* 止まっている間も、1 周 14 秒で選ぶブロックを進める */
      auto = (auto + dt / 14) % 1;
      s = Math.floor(auto * res.enc.frames.length);
    }
    if (s !== sel) {
      sel = s;
      dirty = true;
    }
    let mv = 0;
    for (let i = 0; i < goal.length; i++) {
      const d = goal[i] - now[i];
      now[i] = RM.matches || Math.abs(d) < 0.01 ? goal[i] : now[i] + d * Math.min(1, dt * 4);
      mv += Math.abs(d);
    }
    if (dirty || pl || mv > 0.02) drawTop();
    drawDist();
    dirty = false;
  },
  { maxDt: 0.1 },
).start();
const pick = (e: PointerEvent) => {
  if (!res) return;
  const r = top.getBoundingClientRect(),
    u = Math.max(0, Math.min(0.9999, (e.clientX - r.left - L) / (r.width - L - R)));
  sel = Math.floor(u * res.enc.frames.length);
  auto = u;
  hold = 6;
  en.deck.seek(u * en.deck.dur);
  dirty = true;
};
top.addEventListener('pointerdown', pick);
top.addEventListener('pointermove', (e) => {
  if (e.buttons) pick(e);
});
const list = $$<HTMLButtonElement>('#fb-list [data-v]');
$('#fb-list').addEventListener('click', (e) => {
  const b = (e.target as Element).closest<HTMLElement>('[data-v]');
  if (!b) return;
  $<HTMLButtonElement>(`#p-src [data-v="${b.dataset.v}"]`).click();
  for (const x of list) x.setAttribute('aria-pressed', String(x === b));
  en.starter.pick(e, true);
});
for (const x of list) x.setAttribute('aria-pressed', String(x.dataset.v === en.srcChoice.value));
new ResizeObserver(() => {
  dirty = true;
}).observe(top);
Object.assign(window, { fl: { en } });
