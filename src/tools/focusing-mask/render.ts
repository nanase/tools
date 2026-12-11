/**
 * フォーカシングマスクのページの像の計算: 条件から点像を Worker で作り（操作中は少ない帯、止まったら全部の帯）、
 * 星 1 つの像か光源の像と、露出と HFD の基準にするマスクなしの星像にする
 */

import { $ } from '@lib/ui/dom';
import { BASE, betaOf, type Cond, NB_FULL, NB_QUICK, NFFT, NFFT_WIDE, objHalf, RAD_AS } from './cond';
import { type Cam, expose, type Scene } from './engine';
import { sections } from './geometry';
import { keyOf } from './mask';
import { hfd } from './measure';
import type { Img } from './optics';
import { Pool } from './pool';
import { lum } from './raster';
import type { Plane } from './source';
import { colorOf } from './star-color';
import { V } from './state';
import type { Msg } from './worker';

/** 点像の範囲（FFT の大きさ N、点像は N/2 の画素）に収まるカメラの画素の数 */
export const nFov = (c: Cond, N = nfftOf(c)): number => {
  const alpha = 400e-9 / (1.1 * c.D * 1e-3);
  return Math.max(32, Math.min(1024, 2 * Math.floor(((N / 2) * alpha) / betaOf(c) / 2)));
};
/**
 * 今の拡大で使う FFT の大きさ: 星 1 つの像で、×1 の点像の範囲より引いたときだけ広げる
 * （光源の像は畳み込みが重くなるので広げない）
 */
export function nfftOf(c: Cond): number {
  return !c.obj && BASE / V.zoom > nFov(c, NFFT) + 1e-6 ? NFFT_WIDE : NFFT;
}
/** 星 1 つの像の 1 辺（×1 より縮小すると点像の範囲まで広げる） */
const needN = (c: Cond): number => Math.min(nFov(c), Math.max(BASE, 2 * Math.ceil(BASE / V.zoom / 2)));
const camOf = (c: Cond, n = Math.min(BASE, nFov(c, NFFT))): Cam => ({ ...c.cam, n });
/** 点像の条件。広げた FFT は重いので、操作中（少ない帯）はふだんの大きさで作る */
const sceneOf = (c: Cond, nb: number, N = nb < NB_FULL ? NFFT : nfftOf(c)): Scene => ({
  D: c.D,
  f: c.f,
  dz: V.dz,
  sc: c.sc,
  m: c.m,
  ab: c.ab,
  /* 光源が星 1 つでないときは白い光の点像を作り、星の色や画像の色を後で掛ける */
  T: c.obj ? 6500 : c.T,
  nb,
  N,
});

/** 映像の中心を動かせる範囲（光軸からの画素） */
export function extent(): number {
  if (V.C.obj) return objHalf(V.C) + nFov(V.C) / 2;
  return V.frame && !V.frame.key ? V.frame.n / 2 : BASE / 2;
}

interface Hooks {
  /** 今の入力から条件を作る */
  cond(): Cond;
  draw(): void;
  drawStatic(): void;
  drawMask(): void;
}

export function createRender(hooks: Hooks) {
  const svc = $<HTMLCanvasElement>('#sv-c');
  const pool = new Pool();
  let secKey = '';
  /** 最後に計算した点像（拡大・縮小でカメラの像を作り直すときに使う）と、その通し番号 */
  let lastPsf: { img: Img; c: Cond; N: number; id: number } | null = null;
  let psfSeq = 0;
  let busy = false,
    dirty = false,
    /** 今の条件で、全部の帯を計算し終えたか */
    full = false,
    version = 0;

  /** 像の計算に効く条件の鍵（露出・等級だけの変更では計算し直さない） */
  let calcKey = '';
  function schedule(): void {
    V.C = hooks.cond();
    const ck = keyOf([V.C.D, V.C.f, V.C.sc, V.C.m, V.C.ab ?? null, V.C.obj ? 0 : V.C.T, V.C.cam, V.C.objKey]);
    if (ck === calcKey && lastPsf) {
      hooks.drawStatic();
      hooks.draw();
      return;
    }
    calcKey = ck;
    version++;
    full = false;
    const k = keyOf([V.C.sc, V.C.m, V.C.ab ?? null]);
    if (k !== secKey) {
      secKey = k;
      V.S = sections(V.C.sc, V.C.m, V.C.ab);
      hooks.drawMask();
    }
    hooks.drawStatic();
    refStar();
    const noImg = V.C.src === 'image' && !V.C.obj;
    $('#sv-drop').hidden = !noImg;
    if (noImg) {
      V.frame = null;
      $('#sv-busy').hidden = true;
      hooks.draw();
      return;
    }
    void run();
  }

  /** 計算を 1 つずつ流す（操作中は少ない帯、止まったら全部の帯）。点像のあとにカメラの像を作る */
  async function run(): Promise<void> {
    if (busy) {
      dirty = true;
      return;
    }
    busy = true;
    dirty = false;
    const v = version,
      nb = full ? NB_FULL : NB_QUICK,
      c = V.C,
      sc = sceneOf(c, nb),
      img = await pool.render(sc, 'main');
    if (img && v === version) {
      lastPsf = { img, c, N: sc.N, id: ++psfSeq };
      kern = null;
      await post();
    }
    busy = false;
    if (img && v === version && nb === NB_QUICK && !dirty) {
      full = true;
      void run();
      return;
    }
    if (dirty || v !== version) void run();
  }

  /** 最後の点像から、今の拡大でのカメラの像を作る */
  async function post(): Promise<void> {
    if (V.C.obj) await renderObj();
    else await renderStar();
  }

  /** 星 1 つの像: 点像をカメラの画素に積分し、シーイングで広げる */
  async function renderStar(): Promise<void> {
    const L = lastPsf;
    if (!L || L.c.obj) return;
    const c = L.c,
      n = Math.min(needN(c), nFov(c, L.N)),
      r = await pool.run<Img>('exp', [{ m: { t: 'exp', img: L.img, px: betaOf(c), n, see: c.cam.see * RAD_AS } }]);
    if (!r || lastPsf !== L || V.C.obj) return;
    V.frame = { ...r[0], s: 1, ox: -n / 2, oy: -n / 2, key: '' };
    $('#sv-busy').hidden = true;
    hooks.draw();
  }

  /** 格子の大きさの点像（核）: 通し番号と格子ごとに 1 つ */
  let kern: { key: string; K: Img } | null = null;
  /** 光源の像を作る範囲: 格子 s、左上の角 ox・oy（カメラの画素）、1 辺 R、核の 1 辺 nk */
  function regionOf(c: Cond, N: number): { s: number; ox: number; oy: number; R: number; nk: number } {
    const sw = BASE / V.zoom,
      E = extent(),
      W = Math.max(256, svc.width || 0);
    let s = 1;
    while (sw / s > W) s *= 2;
    for (;;) {
      const nk = 2 * Math.ceil(nFov(c, N) / s / 2),
        side = Math.min(sw * 1.3, 2 * E),
        R = 2 * Math.ceil(side / s / 2);
      if (R + nk <= 1024 || s >= 64) {
        const cx = Math.max(-E, Math.min(E, V.vx)),
          cy = Math.max(-E, Math.min(E, V.vy));
        return { s, R, nk, ox: Math.floor((cx - (R * s) / 2) / s) * s, oy: Math.floor((cy - (R * s) / 2) / s) * s };
      }
      s *= 2;
    }
  }
  const objKeyOf = (c: Cond, id: number, s: number) => `${id} ${s} ${c.objKey}`;
  /** 今の像が、今の拡大で見える範囲を覆っているか */
  function covered(): boolean {
    const fr = V.frame,
      L = lastPsf;
    if (!fr || !L || !V.C.obj) return false;
    const g = regionOf(V.C, L.N),
      sw = BASE / V.zoom,
      E = extent(),
      x0 = Math.max(V.vx - sw / 2, -E),
      y0 = Math.max(V.vy - sw / 2, -E),
      x1 = Math.min(V.vx + sw / 2, E),
      y1 = Math.min(V.vy + sw / 2, E),
      e = fr.n * fr.s;
    return (
      fr.key === objKeyOf(V.C, L.id, g.s) &&
      x0 >= fr.ox - 1e-6 &&
      y0 >= fr.oy - 1e-6 &&
      x1 <= fr.ox + e + 1e-6 &&
      y1 <= fr.oy + e + 1e-6
    );
  }

  /** 光源の像: 光源を格子に標本にし、格子の大きさに積分した点像と畳み込む（色ごとに Worker で） */
  async function renderObj(): Promise<void> {
    const L = lastPsf,
      c = V.C,
      o = c.obj;
    if (!L || !o || L.c.objKey !== c.objKey) return;
    const g = regionOf(c, L.N),
      b = betaOf(c),
      key = objKeyOf(c, L.id, g.s);
    if (!V.frame || V.frame.key.split(' ').slice(2).join(' ') !== c.objKey) $('#sv-busy').hidden = false;
    if (kern?.key !== `${L.id} ${g.s}`) {
      const r = await pool.run<Img>('kern', [
        { m: { t: 'exp', img: L.img, px: b * g.s, n: g.nk, see: c.cam.see * RAD_AS } },
      ]);
      if (!r || lastPsf !== L) return;
      kern = { key: `${L.id} ${g.s}`, K: r[0] };
    }
    const K = kern.K,
      /* 光源を標本にする範囲は、像の範囲の外へ核の半分ずつ広い */
      x0 = g.ox - (g.nk / 2) * g.s,
      y0 = g.oy - (g.nk / 2) * g.s,
      planes: Plane[] = [0, 1, 2].map((ch) => {
        if (o.kind === 'stars') {
          const pts = new Float64Array(o.stars.length * 3);
          o.stars.forEach((st, i) => {
            pts[i * 3] = (st.x / b - x0) / g.s;
            pts[i * 3 + 1] = (st.y / b - y0) / g.s;
            pts[i * 3 + 2] = (st.F * colorOf(st.T)[ch]) / (g.s * g.s);
          });
          return { kind: 'stars', pts };
        }
        const im = o.img,
          pp = o.W / im.w,
          du = (g.s * b) / pp;
        return {
          kind: 'raster',
          w: im.w,
          h: im.h,
          a: [im.r, im.g, im.b][ch],
          u0: (x0 * b) / pp + im.w / 2,
          v0: (y0 * b) / pp + im.h / 2,
          du,
        };
      }),
      ks = [K.r, K.g, K.b],
      r = await pool.run<Float64Array>(
        'obj',
        planes.map((p, ch) => ({ m: { t: 'conv', p, K: ks[ch], nk: g.nk, R: g.R } as Msg })),
      );
    if (!r || lastPsf !== L || V.C.objKey !== c.objKey) return;
    V.frame = { n: g.R, px: b * g.s, r: r[0], g: r[1], b: r[2], s: g.s, ox: g.ox, oy: g.oy, key };
    $('#sv-busy').hidden = true;
    hooks.draw();
  }

  /** 拡大・移動で見える範囲が変わったとき、光源の像を作り直す（少し待って、まとめて） */
  let reTimer = 0;
  function refresh(): void {
    if (!lastPsf) return;
    if (!V.C.obj) {
      if (V.frame && !V.frame.key && V.frame.n !== needN(V.C)) void renderStar();
      return;
    }
    if (covered()) return;
    clearTimeout(reTimer);
    reTimer = window.setTimeout(() => {
      if (!covered()) void renderObj();
    }, 60);
  }

  /** マスクなしで合焦した星像: 露出の基準（最も明るい画素）と HFD の基準。望遠鏡・カメラ・星が変わったときだけ */
  function refStar(): void {
    const cam = camOf(V.C),
      key = JSON.stringify([V.C.D, V.C.f, V.C.sc, V.C.T, cam]);
    if (V.ref?.key === key) return;
    const c = V.C,
      s: Scene = { ...sceneOf(c, 4, 512), dz: 0, m: { ...c.m, kind: 'none', img: undefined }, ab: undefined };
    void pool.render(s, 'ref').then((img) => {
      if (!img) return;
      const fr = expose(img, c.f, cam),
        Y = lum(fr);
      let pk = 0;
      for (const v of Y) pk = Math.max(pk, v);
      V.ref = { key, peak: pk, hfd: hfd(Y, fr.n) * c.cam.pitch };
      hooks.draw();
    });
  }

  return {
    schedule,
    refresh,
    /** 今の条件のまま計算し直す。whole は、少ない帯の計算を飛ばすか */
    rerun(whole: boolean): void {
      version++;
      full = whole;
      void run();
    },
  };
}
