/** 光の道すじの立体図。視点・板の回転・重ねるマーク */
import { fitContext, pixelRatio, resizeCanvas } from '@lib/gfx/canvas';
import { clamp } from '@lib/num/clamp';
import { CASES, isScene, type SceneId, type State } from './cases';
import { BenchGL, type Layer } from './gl';
import { drawMarks } from './marks';
import type { Mesh } from './mesh';
import { type Beams, beams, DEL, FAR_X, FLOOR, GLASS, glassAxes, plateAt, TANK, WY } from './scenery';
import { fixed, moving, placeOf, R, R_WAVE, scales } from './solids';
import { axisOf, lenOf, type Seg, solve, X0, X1 } from './train';
import { add, D2R, lookAt, type M4, mul, mul4, type P3, persp, SIDE, spin, upOf } from './vec';
import { type Ribbon, waves } from './waves';

type XY = [number, number];
/** 景色のある例の視点 */
interface Cam {
  /** 回り込みと見下ろし [度] */
  az: number;
  el: number;
  /** 見る所 */
  c: P3;
  /** 横に入れる長さ */
  wide: number;
}
const CAMS: Record<SceneId, Cam> = {
  pond: { az: 12, el: 28, c: [0.18, 0.4, 0], wide: 7.5 },
  shop: { az: 36, el: 22, c: [0.12, -0.1, 0.4], wide: 7.3 },
  sky: { az: 30, el: 17, c: [0.12, 0.1, 0], wide: 6.9 },
  screen: { az: 34, el: 18, c: [0.22, -0.1, 0], wide: 7 },
};
/** 視点をドラッグで変えられる範囲 [rad] と、1 px あたりの角度 */
const ORBIT = [-0.35, 0.62] as const;
const TILT = [-0.2, 0.6] as const;
const PER_PX = [0.004, 0.003] as const;
const WATER: P3 = [0.1, 0.24, 0.28];
const TAPE: P3 = [0.55, 0.52, 0.42];

export class Bench {
  private readonly gl: BenchGL;
  private vp: M4 = [];
  private eye: P3 = [0, 0, 1];
  private w = 1;
  private h = 1;
  private small = false;
  private orbit = 0;
  private tilt = 0;
  /** 画面に出している形を決めた値。変わったら作り直す */
  private keys = { fixed: '', moving: '' };

  constructor(
    private readonly s: State,
    private readonly cv: HTMLCanvasElement,
    private readonly ov: HTMLCanvasElement,
  ) {
    this.gl = new BenchGL(cv);
  }
  prepare(): Promise<void> {
    return this.gl.prepare();
  }
  /** 例を開いたとき、視点を戻す */
  reset(): void {
    this.orbit = this.tilt = 0;
  }
  resize(w: number, h: number): void {
    this.w = w;
    this.h = h;
  }
  /** 板をつかんだときの当たり判定の広さは、図の幅で変える */
  private look(): void {
    const { s, w, h } = this;
    let c: P3;
    let [az, el, dist, fy, up] = [36, 17, 19, 19, 0];
    if (isScene(s.id)) {
      const v = CAMS[s.id];
      this.small = w < 430;
      dist = 21;
      /* 見下ろす角度が大きいほどカメラが高くなるので、広く写す */
      const high = s.id === 'pond' ? Math.max(0, s.pitch - 37) : 0;
      c = add(v.c, [0, 1, 0], high * 0.022);
      [az, el] = [v.az, v.el];
      fy = high * 0.09 + Math.max(17, (2 * Math.atan((v.wide * h) / w / 2 / dist)) / D2R);
    } else {
      this.small = w < 760;
      c = [this.small ? 0.5 : 0.1, -0.2, 0];
      if (this.small) [az, el, dist, fy, up] = [58, 33, 25, 26, 0.08];
    }
    const a = az * D2R + this.orbit;
    const b = el * D2R + this.tilt;
    this.eye = add(c, [Math.cos(b) * Math.sin(a), Math.sin(b), Math.cos(b) * Math.cos(a)], dist);
    this.vp = mul4(persp(fy * D2R, w / h, 4, 60, up), lookAt(this.eye, c));
  }
  /** 立体の点 → 図の点 */
  private readonly px = (p: P3): XY => {
    const m = this.vp;
    const row = (i: number): number => m[i] * p[0] + m[i + 4] * p[1] + m[i + 8] * p[2] + m[i + 12];
    const w = row(3);
    return [(row(0) / w / 2 + 0.5) * this.w, (0.5 - row(1) / w / 2) * this.h];
  };
  /** つまみの場所。far なら板の反対側 */
  private readonly knobAt = (i: number, far = false): XY => {
    const { c, d } = placeOf(this.s, i);
    /* めがねは 2 枚を一緒に回すので、まっすぐのときに真上へ置く */
    const a = this.s.id === 'glass' ? (90 + this.s.ang) * D2R : axisOf(this.s, i);
    const r = (R + 0.19) * (far ? -1 : 1);
    return this.px(add(add(c, SIDE, Math.cos(a) * r), upOf(d), Math.sin(a) * r));
  };

  /** 図の点でつかめる板の番号。なければ -1 */
  grab(x: number, y: number): number {
    const reach = this.small ? 40 : 74;
    return (
      CASES[this.s.id].turn.find((i) => {
        const o = this.px(placeOf(this.s, i).c);
        const k = this.knobAt(i);
        return Math.hypot(x - k[0], y - k[1]) < 22 || Math.hypot((x - o[0]) * 1.2, y - o[1]) < reach;
      }) ?? -1
    );
  }
  /** 図の点が、i 番目の板の中心から見てどの向きにあるか [度] */
  angleAt(i: number, x: number, y: number): number {
    const { c, d } = placeOf(this.s, i);
    const o = this.px(c);
    const [ex, ey] = [this.px(add(c, SIDE)), this.px(add(c, upOf(d)))];
    const [ax, ay, bx, by] = [ex[0] - o[0], ex[1] - o[1], ey[0] - o[0], ey[1] - o[1]];
    const [qx, qy] = [x - o[0], y - o[1]];
    const det = ax * by - ay * bx;
    return Math.atan2((ax * qy - ay * qx) / det, (qx * by - qy * bx) / det) / D2R;
  }
  /** 視点を dx・dy [px] だけ回す */
  drag(dx: number, dy: number): void {
    this.orbit = clamp(this.orbit - dx * PER_PX[0], ...ORBIT);
    this.tilt = clamp(this.tilt + dy * PER_PX[1], ...TILT);
  }

  /** 値が変わった形だけを作り直す */
  private build(): void {
    const { s, keys, gl } = this;
    const { id } = s;
    if (keys.fixed !== id) {
      keys.fixed = id;
      gl.mesh('fixed', fixed(s));
    }
    const key = [id, id === 'pond' && s.pitch, id === 'lcd' && s.lift].join();
    if (keys.moving !== key) {
      keys.moving = key;
      gl.mesh('moving', moving(s));
      gl.marks(scales(s).map((q): Mesh => q.mesh));
    }
    const { els } = CASES[id];
    gl.turn(
      els.flatMap((e, i) => {
        if (e.k !== 'pol' && e.k !== 'qwp') return [];
        const { c, d } = placeOf(s, i);
        return [spin(c, d, axisOf(s, i))];
      }),
    );
  }

  draw(t: number, dpr: number): void {
    const { s, w, h } = this;
    resizeCanvas(this.cv, w, h, dpr, 1);
    this.look();
    this.build();
    const scene = isScene(s.id);
    const b = isScene(s.id) ? beams(s.id, s) : null;
    const segs = b ? [...b.one, ...b.two, ...b.after] : solve(s);
    const wv = waves(segs, t);
    const lit = segs[0].p;
    this.gl.draw(
      { vp: this.vp, eye: this.eye, lamp: scene ? [...lit, 0.7] : [X0 + 0.4, 0, 0, 1], dpr },
      b && isScene(s.id) ? this.sceneLayers(s.id, b, wv) : this.trainLayers(segs, wv),
    );
    const g = fitContext(this.ov, w, h, pixelRatio(2));
    if (!g) return;
    g.clearRect(0, 0, w, h);
    drawMarks(g, { s, segs, beams: b, px: this.px, small: this.small, t, knobAt: this.knobAt });
  }
  /** 景色のある例の、奥から順の並び */
  private sceneLayers(id: SceneId, b: Beams, wv: Ribbon[][]): Layer[] {
    const { s } = this;
    const { c, d } = plateAt(id, s.pitch);
    const [n1, n] = [b.one.length, b.one.length + b.two.length];
    /* 面の奥を通る波。池は水の中、店はガラスの中、画面は偏光板の後ろ */
    const behind = { pond: n1, shop: n1, sky: -1, screen: 0 }[id];
    return [
      ...(wv[behind] ?? []),
      ...sheets(id),
      ...wv.slice(0, n).flatMap((v, i) => (i === behind ? [] : v)),
      { k: 'pol', o: c, ex: mul(SIDE, R), ey: mul(upOf(d), R), round: true, a: axisOf(s, 0) },
      ...wv.slice(n).flat(),
    ];
  }
  /** 偏光板を並べた例の、奥から順の並び */
  private trainLayers(segs: readonly Seg[], wv: Ribbon[][]): Layer[] {
    const { s } = this;
    const round = (k: 'pol' | 'wave', x: number, a: number, r: number, tint?: P3): Layer => ({
      k,
      o: [x, 0, 0],
      ex: mul(SIDE, r),
      ey: [0, r, 0],
      round: true,
      a,
      tint,
    });
    const square = (x: number, r: number, a = 0, tint: P3 = [0.6, 0.72, 0.78]): Layer => ({
      k: 'glass',
      o: [x, 0, 0],
      ex: [0, r * Math.sin(a), -r * Math.cos(a)],
      ey: [0, r * Math.cos(a), r * Math.sin(a)],
      tint,
    });
    const out: Layer[] = [];
    let j = 0;
    for (const [i, e] of CASES[s.id].els.entries()) {
      out.push(...wv[j++]);
      const a = axisOf(s, i);
      const x = e.x + lenOf(e, s.layers);
      if (e.k === 'pol') out.push(round('pol', e.x, a, R));
      else if (e.k === 'qwp')
        out.push(round('wave', e.x, a, R_WAVE), ...wv[j++], round('wave', x, a, R_WAVE, [0.55, 0.7, 0.8]));
      else if (e.k === 'lcd') out.push(square(e.x, 0.93), ...wv[j++], square(x, 0.93));
      else {
        out.push(...wv[j++]);
        for (let n = 0; n < s.layers; n++) out.push(square(e.x + 0.06 + n * 0.05, 0.9 - n * 0.045, Math.PI / 4, TAPE));
      }
    }
    const { rgb } = segs[segs.length - 1];
    out.push(...wv[j], { k: 'screen', o: [X1, 0, 0], ex: SIDE, ey: [0, 1, 0], spot: mul(rgb, 1.7) });
    return out;
  }
}
/** 景色のある例の透明な面 */
function sheets(id: SceneId): Layer[] {
  const { x, w } = TANK;
  const [mid, half] = [(WY + FLOOR) / 2, (WY - FLOOR) / 2];
  if (id === 'pond')
    return [
      { k: 'water', o: [x, WY, 0], ex: [w - 0.02, 0, 0], ey: [0, 0, -0.98], tint: WATER },
      { k: 'glass', o: [x, mid, 0.99], ex: [w - 0.02, 0, 0], ey: [0, half, 0], tint: WATER },
      { k: 'glass', o: [x + w, mid, 0], ex: [0, 0, -0.98], ey: [0, half, 0], tint: WATER },
    ];
  if (id === 'shop')
    return [
      { k: 'glass', o: [GLASS.x, 0, 0], ex: mul(glassAxes().t, -1.08), ey: [0, 1.06, 0], tint: [0.5, 0.62, 0.66] },
    ];
  if (id === 'screen')
    return [{ k: 'pol', o: [FAR_X.screen, DEL, 0], ex: mul(SIDE, 0.78), ey: [0, 0.52, 0], a: Math.PI / 4 }];
  return [];
}
