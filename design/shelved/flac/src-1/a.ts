/** A 案: 標本を 1 つずつ予測し、外れた分をビットにする */
import { alphaOf } from './ink';
import { COL, clearedSurface } from '@lib/gfx/wave-canvas';
import { comma, minus } from '@lib/num/format';
import { Choice } from '@lib/ui/choice';
import { $, setHtml, setText as txt } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { RM } from '@lib/ui/motion';
import { Toggle } from '@lib/ui/toggle';
import { Engine, type Res, residualTrack, toF } from './engine';
import { at, codeOf, mainSub, predAt } from './sub';
import { FS } from './sounds';

const cv = $<HTMLCanvasElement>('#fa-cv'),
  L = 62,
  R = 10,
  STEP = 0.95;
let res: Res | null = null,
  back = false,
  N = 26,
  w0 = 0,
  /** 窓の中で今見ている列と、その中の進み（0〜1） */
  head = 6,
  p = 0,
  run = true,
  lo = -1,
  hi = 1,
  /** 窓の中でいちばん大きい残り */
  big = 1,
  dirty = true;
const en = new Engine({
  root: $('#fl'),
  sel: 0,
  tracks: (r) => [r.ch.map(toF), residualTrack(r), r.dec.map(toF)],
  onRes: (r) => {
    const first = !res;
    res = r;
    if (first) jump(Math.round(0.42 * FS));
    else jump(Math.min(w0, r.ch[0].length - N));
    dirty = true;
  },
  color: (s) => (s === 1 ? COL.ch1 : COL.ch2),
});
const info = (i: number) => {
  const { f, j } = at((res as Res).enc, i),
    { s, name } = mainSub(f);
  return { f, j, s, name };
};
function range(): [number, number] {
  let a = Infinity,
    b = -Infinity;
  big = 1;
  for (let i = 0; i < N; i++) {
    const { s, j } = info(w0 + i),
      q = predAt(s, j);
    if (q !== null) big = Math.max(big, Math.abs(s.res[j]));
    for (const v of [s.x[j], q ?? s.x[j]]) {
      a = Math.min(a, v);
      b = Math.max(b, v);
    }
  }
  const m = Math.max(4, (b - a) * 0.12);
  return [a - m, b + m];
}
function jump(i: number): void {
  const n = (res as Res).ch[0].length;
  w0 = Math.max(0, Math.min(n - N, i));
  head = w0 % en.block === 0 ? 0 : 5;
  p = 0;
  [lo, hi] = range();
  dirty = true;
}
function advance(d: number): void {
  head += d;
  p = 0;
  if (head >= N) {
    const n = (res as Res).ch[0].length;
    w0 = w0 + N - 5 > n - N ? 0 : w0 + N - 5;
    head = 5;
  } else if (head < 0) {
    w0 = Math.max(0, w0 - N + 5);
    head = N - 1;
  }
  dirty = true;
}

const mono = (px: number, w = 500) => `${w} ${px}px ${COL.mono}`;
const ease = (v: number) => {
  const c = Math.max(0, Math.min(1, v));
  return c * c * (3 - 2 * c);
};
function draw(): void {
  const a = clearedSurface(cv);
  if (!a || !res) return;
  const { g, w: W, h: H } = a,
    cw = (W - L - R) / N,
    small = W < 560,
    X = (i: number) => L + (i + 0.5) * cw,
    waveB = Math.round(H * 0.38),
    top = 14,
    Y = (v: number) => top + ((hi - v) / (hi - lo)) * (waveB - top),
    /* 残りの段: 波形より拡大した棒と、数 */
    rt = waveB + 8,
    rh = Math.round(H * 0.17),
    rc = rt + rh / 2,
    ry = rt + rh + 9,
    ty = ry + 18,
    th = Math.min(15, (H - ty - 8) / 17),
    px = (waveB - top) / (hi - lo),
    mag = 2 ** Math.max(0, Math.floor(Math.log2((rh * 0.46) / (Math.max(1, big) * px)))),
    live = en.deck.playing;
  const hd = live ? N : head,
    pp = live ? 1 : RM.matches ? 1 : p;
  g.fillStyle = COL.screen;
  g.fillRect(0, 0, W, H);
  /* 今の列 */
  if (!live) {
    g.fillStyle = alphaOf(COL.accent, 0.1);
    g.fillRect(X(hd) - cw / 2, 0, cw, H);
  }
  g.strokeStyle = COL.grid2;
  g.lineWidth = 1;
  for (const y of [rt, ry + 11]) {
    g.beginPath();
    g.moveTo(0, Math.round(y) + 0.5);
    g.lineTo(W, Math.round(y) + 0.5);
    g.stroke();
  }
  if (lo < 0 && hi > 0) {
    g.strokeStyle = COL.grid;
    g.beginPath();
    g.moveTo(L, Y(0));
    g.lineTo(W - R, Y(0));
    g.stroke();
  }
  g.textBaseline = 'middle';
  g.textAlign = 'left';
  g.fillStyle = COL.ink2;
  g.font = `600 12px ${COL.sans}`;
  g.fillText('波形', 8, top + 6);
  g.fillText('残り', 8, rt + 14);
  g.font = `11px ${COL.sans}`;
  g.fillStyle = COL.ink3;
  const cs = info(w0 + Math.min(hd, N - 1)).s.kind,
    none = cs === 'verbatim' || cs === 'constant';
  g.fillText(none ? '予測を' : mag > 1 ? `${mag} 倍` : '等倍', 8, rt + 31);
  g.fillText(none ? '使わない' : mag > 1 ? 'に拡大' : '', 8, rt + 45);
  g.strokeStyle = COL.grid2;
  g.beginPath();
  g.moveTo(L, Math.round(rc) + 0.5);
  g.lineTo(W - R, Math.round(rc) + 0.5);
  g.stroke();
  g.font = `600 12px ${COL.sans}`;
  g.fillStyle = COL.ink2;
  g.fillText(back ? '読む' : '書く', 8, ty + 8);
  g.fillText('ビット', 8, ty + 24);
  if (!back) {
    g.font = `11px ${COL.sans}`;
    g.fillStyle = COL.ink3;
    ['灰色は', '圧縮前', '空きは', '減った分'].forEach((t, i) => g.fillText(t, 8, ty + 48 + i * 15 + (i > 1 ? 6 : 0)));
  }
  const cur = info(w0 + Math.min(hd, N - 1));
  if (cur.name) {
    g.font = `11px ${COL.sans}`;
    g.fillStyle = COL.ink3;
    g.fillText(cur.name, 8, top + 24);
  }
  /* 元の波。復元のときは、まだ戻していない所を描かない */
  const known = (i: number) => i < hd || (i === hd && pp > (back ? 0.72 : 0.42)) || (!back && i > hd);
  g.lineJoin = 'round';
  g.strokeStyle = alphaOf(COL.ch2, 0.45);
  g.lineWidth = 1.5;
  g.beginPath();
  let pen = false;
  for (let i = 0; i < N; i++) {
    if (!known(i)) {
      pen = false;
      continue;
    }
    const { s, j } = info(w0 + i),
      y = Y(s.x[j]);
    if (pen) g.lineTo(X(i), y);
    else g.moveTo(X(i), y);
    pen = true;
  }
  g.stroke();
  for (let i = 0; i < N; i++) {
    const { s, j } = info(w0 + i),
      x = X(i),
      v = s.x[j],
      q = predAt(s, j),
      done = i < hd,
      now = i === hd,
      c = codeOf(s, j);
    /* 予測とのずれ */
    if (q !== null && (done || (now && pp > 0.42))) {
      const k = now ? ease((pp - 0.42) / 0.25) : 1;
      g.strokeStyle = COL.ch1;
      g.lineWidth = Math.max(3, Math.min(7, cw * 0.22));
      g.beginPath();
      g.moveTo(x, Y(q));
      g.lineTo(x, Y(q) + (Y(v) - Y(q)) * k);
      g.stroke();
    }
    if (q !== null && (done || now) && (!now || pp > 0.05)) {
      g.strokeStyle = COL.ink;
      g.fillStyle = COL.screen;
      g.lineWidth = now ? 2 : 1.2;
      g.globalAlpha = done ? 0.55 : ease((pp - 0.05) / 0.2);
      g.beginPath();
      g.arc(x, Y(q), now ? 6 : 4, 0, 7);
      g.fill();
      g.stroke();
      g.globalAlpha = 1;
    }
    if (known(i)) {
      g.fillStyle = i > hd ? alphaOf(COL.ch2, 0.45) : COL.ch2;
      g.beginPath();
      g.arc(x, Y(v), now ? 4.5 : 3.4, 0, 7);
      g.fill();
    }
    /* 残りの数 */
    const showRes = done || (now && pp > (back ? 0.2 : 0.55));
    if (showRes) {
      if (!c.raw) {
        const k = now && !back ? ease((pp - 0.45) / 0.2) : 1,
          h = -s.res[j] * px * mag * k,
          m = rh * 0.48;
        g.fillStyle = COL.ch1;
        g.globalAlpha = back && i > hd ? 0.55 : 1;
        g.fillRect(x - Math.min(9, cw * 0.3), rc, 2 * Math.min(9, cw * 0.3), Math.max(-m, Math.min(m, h)) || 1);
        g.globalAlpha = 1;
      }
      const t = c.raw ? '—' : `${s.res[j] > 0 ? '+' : ''}${minus(String(s.res[j]))}`,
        fs = Math.min(small ? 11 : 13, (cw * 1.35) / Math.max(1, t.length));
      if (fs >= 6.5) {
        g.font = mono(fs, 700);
        g.textAlign = 'center';
        g.fillStyle = c.raw ? COL.ink3 : COL.ch1;
        g.fillText(t, x, ry);
      }
    }
    /* ビットの列: まだの列は WAV の 16 桁、済んだ列は FLAC の桁 */
    const bw = Math.min(cw - 3, 26),
      cell = (r: number, ch: string, col: string, solid: boolean, al = 1, gap = 0) => {
        const y = ty + r * th + gap;
        if (y + th > H - 2) return;
        g.globalAlpha = al;
        g.fillStyle = solid ? col : alphaOf(col, 0.2);
        g.fillRect(x - bw / 2, y, bw, th - 1.5);
        if (bw >= 9 && th >= 9) {
          g.fillStyle = solid ? COL.screen : COL.ink;
          g.font = mono(Math.min(11, th - 2), 600);
          g.textAlign = 'center';
          g.fillText(ch, x, y + (th - 1) / 2 + 0.5);
        }
        g.globalAlpha = 1;
      };
    const wav = (s.x[j] >>> 0).toString(2).padStart(32, '0').slice(-16),
      t = back ? 1 : done ? 1 : now ? ease((pp - 0.62) / 0.25) : 0;
    if (t < 1) for (let r = 0; r < 16; r++) cell(r, wav[r], COL.ink3, wav[r] === '1', (1 - t) * 0.6);
    if (t > 0) {
      const all = c.q + c.b,
        al = back && done ? 0.35 : t,
        col = c.raw ? COL.ch2 : COL.ch1;
      /* 空いた分 */
      g.strokeStyle = COL.grid2;
      g.lineWidth = 1;
      if (all.length < 16) {
        g.globalAlpha = 0.7 * t;
        g.strokeRect(x - bw / 2 + 0.5, ty + all.length * th + (c.q && c.b ? 3 : 0) + 1, bw - 1, (16 - all.length) * th - 3);
        g.globalAlpha = 1;
      }
      const max = Math.floor((H - ty - 8) / th);
      for (let r = 0; r < Math.min(all.length, max); r++)
        cell(r, all[r], col, all[r] === '1', al, c.q && r >= c.q.length ? 3 : 0);
    }
  }
  /* 今の予測に使う標本と、その先 */
  if (!live) {
    const { s, j } = info(w0 + hd),
      q = predAt(s, j);
    if (q !== null) {
      const o = s.order;
      g.strokeStyle = COL.ink;
      g.lineWidth = 1.6;
      for (let k = 1; k <= o; k++) {
        const i = hd - k;
        if (i < 0) break;
        const wgt = s.kind === 'lpc' ? Math.min(1, Math.abs(s.coef[k - 1]) / 2 ** s.shift) : 1;
        g.globalAlpha = 0.25 + 0.75 * wgt;
        g.beginPath();
        g.arc(X(i), Y(s.x[j - k]), 6.5, 0, 7);
        g.stroke();
      }
      g.globalAlpha = 1;
      const e = ease(pp / 0.3);
      g.setLineDash([5, 4]);
      g.beginPath();
      if (s.kind === 'fixed' && o > 0) {
        /* 直前の o 個を通る o − 1 次の曲線を、予測する所まで延ばす */
        const f = (u: number) => {
          let v = 0;
          for (let m = 1; m <= o; m++) {
            let t = 1;
            for (let n = 1; n <= o; n++) if (n !== m) t *= (u + n) / (n - m);
            v += t * s.x[j - m];
          }
          return v;
        };
        for (let k = 0; k <= 40; k++) {
          const u = -o + o * e * (k / 40),
            x = X(hd + u);
          if (x < L) continue;
          if (k && X(hd - o + o * e * ((k - 1) / 40)) >= L) g.lineTo(x, Y(f(u)));
          else g.moveTo(x, Y(f(u)));
        }
      } else if (o > 0 && hd > 0) {
        const y0 = Y(s.x[j - 1]);
        g.moveTo(X(hd - 1), y0);
        g.lineTo(X(hd - 1 + e), y0 + (Y(q) - y0) * e);
      }
      g.stroke();
      g.setLineDash([]);
    }
  }
}
function say(): void {
  if (!res) return;
  const { s, j } = info(w0 + Math.min(head, N - 1)),
    q = predAt(s, j),
    c = codeOf(s, j),
    n = (v: number) => minus(comma(v));
  const code =
    c.q.length > 14 ? `0 が ${c.q.length - 1} 個 1${c.b ? `<i></i>${c.b}` : ''}` : `${c.q}${c.q && c.b ? '<i></i>' : ''}${c.b}`;
  /* 図の動きに合わせて出す。場所は先に取っておく */
  const pp = RM.matches || !run ? 1 : p,
    at: Record<string, number> = back ? { c: 0, r: 0.2, p: 0.3, v: 0.72 } : { v: 0, p: 0.05, r: 0.55, c: 0.62 },
    item = (k: string, v: string, l: string) => `<span class="${k}"${pp < at[k] ? ' style="visibility:hidden"' : ''}><small>${l}</small><b>${v}</b></span>`;
  if (c.raw) {
    const why = s.kind === 'verbatim' ? '予測が当たらないブロック' : s.kind === 'constant' ? '同じ値が続くブロック' : 'ブロックの始まり';
    setHtml('#fa-now', item('v', n(s.x[j]), why) + item('c', c.b || '書かない', `そのまま ${c.b.length} ビット`));
    return;
  }
  const r = s.res[j],
    pv = item('p', n(q as number), '予測'),
    vv = item('v', n(s.x[j]), back ? '戻した値' : '実際の値'),
    rv = item('r', `${r > 0 ? '+' : ''}${n(r)}`, '残り'),
    cc = item('c', code, `符号 ${c.q.length + c.b.length} ビット`);
  setHtml('#fa-now', back ? `${cc}<em>→</em>${rv}<em>＋</em>${pv}<em>＝</em>${vv}` : `${vv}<em>−</em>${pv}<em>＝</em>${rv}<em>→</em>${cc}`);
}
let said = -1,
  liveT = 0;
frameLoop(
  (dt) => {
    const want = Math.max(12, Math.min(30, Math.floor((cv.clientWidth - L - R) / (cv.clientWidth < 560 ? 21 : 27))));
    if (want !== N && cv.clientWidth) {
      N = want;
      if (res) jump(w0);
    }
    if (en.panel.dirty || en.deck.playing) en.panel.paint(res ? (en.deck.playing ? en.deck.pos() : (w0 + head) / FS) : 0);
    if (!res) return;
    if (en.deck.playing) {
      liveT += dt;
      if (liveT > 0.12) {
        liveT = 0;
        w0 = Math.min(res.ch[0].length - N, Math.floor(en.deck.pos() * FS));
        dirty = true;
      }
    } else if (run && !RM.matches) {
      p += dt / STEP;
      dirty = true;
      if (p >= 1) {
        advance(1);
        en.panel.dirty = true;
      }
    }
    if (!dirty && !en.panel.dirty) return;
    en.panel.dirty = false;
    const [a, b] = range(),
      k = en.deck.playing ? 1 : Math.min(1, dt * 8);
    lo += (a - lo) * k;
    hi += (b - hi) * k;
    draw();
    const id = (w0 + head) * 2 + (back ? 1 : 0);
    if (id !== said || dirty) {
      said = id;
      $('#fa-now').style.visibility = en.deck.playing ? 'hidden' : '';
      if (!en.deck.playing) say();
    }
    dirty = false;
  },
  { maxDt: 0.1 },
).start();
const tg = new Toggle($('#fa-run'), {
  onChange: (on) => {
    run = on;
    if (!on) p = 1;
    dirty = true;
  },
});
if (RM.matches) {
  run = false;
  tg.set(false);
}
const step = (d: number) => {
  if (!res) return;
  en.deck.pause();
  run = false;
  tg.set(false);
  advance(d);
  p = 1;
  en.panel.dirty = true;
};
$('#fa-prev').addEventListener('click', () => step(-1));
$('#fa-next').addEventListener('click', () => step(1));
new Choice($('#fa-dir'), (v) => {
  back = v === 'back';
  p = 0;
  dirty = true;
});
cv.addEventListener('click', (e) => {
  const r = cv.getBoundingClientRect(),
    i = Math.floor((e.clientX - r.left - L) / ((r.width - L - R) / N));
  if (i < 0 || i >= N || !res) return;
  head = i;
  p = run ? 0 : 1;
  dirty = true;
});
/* 全体の波形を押すと、その場所へ移る */
$('#ls-wv').addEventListener('pointerup', () => {
  if (res && !en.deck.playing) jump(Math.floor(en.deck.pos() * FS));
});
Object.assign(window, { fl: { en, state: () => ({ w0, head, N, run }), txt } });
