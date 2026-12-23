/**
 * 台車と振子の図（SVG）。実験台の縁に置いた装置を、右手前の上から見る。長さは実際の寸法 [m] のまま投影し、
 * 装置の部品の大きさは倍率 k で変える。振子は台の縁の手前で回り、下へ垂れても台に当たらない。
 * 図を押すと、押した側から振子か台車を押す（onPush）
 */

import { f1, hull, inside, type P2, poly, type V3, View } from '@lib/gfx/view3d';
import { svgEl } from '@lib/ui/dom';
import { svgPt } from '@lib/ui/svg-point';
import {
  CW,
  cartBack,
  cartFront,
  DESK_Y,
  END,
  GAP,
  PLUG_Y,
  RACK_Y,
  rackBack,
  rackFront,
  rubbers,
  SHAFT_Y,
  ZF,
  ZR0,
  ZR1,
  ZS,
} from './cart';

export interface Geo {
  /** 台車が動ける範囲 [m] */
  rail: number;
  /** 振子を描く長さと、重心までの長さ [m] */
  rod: number;
  l: number;
  /** 台車の質量 [kg]（載せるおもりの大きさを決める） */
  M: number;
}
/** 押す先: 台車か、振子の軸からの長さ [m] */
export type Target = { cart: true } | { cart: false; r: number };

const YAW = (19 * Math.PI) / 180;
const PITCH = (17 * Math.PI) / 180;
/** 光の進む向き（下へ 1 進む間に、右と奥へ進む量） */
const LX = 0.6;
const LZ = -0.4;
/** 台の手前の縁と奥の縁（k = 1 のとき [m]） */
const EDGE = -0.026;
const BACK = -0.78;

/** 図の幅（viewBox の単位） */
const W = 800;
/** 力の矢印の高さと数値の下端、矢印の先と台車の端の間（左から・右から。右は側面が見える分だけ離す） */
const ARROW_Y = -0.052;
const TEXT_Y = -0.02;
const CLEAR = [0.004, 0.045] as const;
/** 天板の上のおもりと端子の板の、押す向きを決める奥行き */
const LOAD_Z = -0.14;

export class Figure {
  private g: Geo = { rail: 0.8, rod: 0.6, l: 0.3, M: 0.5 };
  private v = new View(YAW, PITCH, 4);
  /** 振子の面の中央での 1 m の長さ（viewBox の単位）と、装置の部品の大きさの倍率 */
  private s = 400;
  private k = 1;
  /** 角度の目盛りに使う、棒の先の外側の長さ [m] */
  private e = 0.055;
  /* 今の状態（押す先を決める） */
  private x = 0;
  private th = 0;
  private pushAt = -1e9;
  private pushP: P2 = [0, 0];
  private pushDir: 1 | -1 = 1;
  /** 描く順のまとまり。lab（台と壁）・ends・rackB・rackF は寸法が変わったときだけ、ほかは毎コマ描き直す */
  private readonly el = {
    lab: svgEl('g', {}),
    shadow: svgEl('g', { class: 'pf-sh' }),
    cable: svgEl('g', {}),
    ends: svgEl('g', {}),
    back: svgEl('g', {}),
    rackB: svgEl('g', {}),
    front: svgEl('g', {}),
    rackF: svgEl('g', {}),
    guide: svgEl('g', {}),
    rod: svgEl('g', {}),
  };
  private readonly mark = {
    fa: svgEl('path', { class: 'pf-f' }),
    ft: svgEl('text', { class: 'pf-ft' }),
    push: svgEl('path', { class: 'pf-push' }),
  };
  /** 電源アンプの端子（台車からの線の先） */
  private amp: V3 = [0, 0, 0];

  constructor(
    readonly svg: SVGSVGElement,
    onPush: (t: Target, dir: 1 | -1, at: [number, number]) => void,
  ) {
    const { el, mark } = this;
    /* 力の矢印は台車を押す物なので、振子より奥に置く */
    svg.append(el.lab, el.shadow, el.cable, el.ends, el.back, el.rackB, el.front, el.rackF, el.guide);
    svg.append(mark.fa, el.rod, mark.ft, mark.push);
    svg.addEventListener('click', (e) => {
      const p = svgPt(svg, e),
        hit = p && this.hit(p.x, p.y);
      if (hit) onPush(hit.t, hit.dir, hit.at);
    });
  }

  /** 台車が動ける範囲の外側（台車の端が届く所）[m] */
  private get reach(): number {
    return this.g.rail / 2 + (CW / 2) * this.k;
  }

  /** 台車に載せるおもりの高さ（k = 1 のとき [m]）。0.6 kg までは載せない */
  private get load(): number {
    const over = this.g.M - 0.6;
    return over <= 0 ? 0 : Math.min(0.075, 0.028 + 0.016 * Math.log2(1 + over / 0.35));
  }

  setGeo(g: Geo): void {
    this.g = { ...g, rod: Math.max(g.rod, 0.01) };
    this.k = Math.min(3, Math.max(0.6, Math.max(g.rail, 2 * g.rod) / 1.4));
    this.build();
  }

  /** 図の点 (px, py) を押したときの、近い方（台車か振子）・押す向き（押した側から反対側へ）・振子の面での位置 [m] */
  hit(px: number, py: number): { t: Target; dir: 1 | -1; at: [number, number] } | null {
    const { x, th, k } = this,
      [wx, wy] = this.v.plane(px, py),
      ux = Math.sin(th),
      uy = Math.cos(th),
      r = Math.max(0, Math.min(this.g.rod, (wx - x) * ux + wy * uy)),
      rx = x + r * ux,
      far = Math.hypot(wx - rx, wy - r * uy),
      base = Math.abs(wx - x) <= (CW / 2 + 0.02) * k && wy <= 0.06 * k && wy >= -0.1 * k;
    /* 振子の面より奥にある天板・おもり・端子の板は、絵の輪郭で判定する */
    if (base || (far > 0.025 * k && inside(this.cartOutline(), [px, py]))) {
      /* 押す向きは、見えている部品の奥行き（手前の板か、天板の上）で左右を分ける */
      const [cx] = this.v.plane(px, py, (wy > 0.045 * k ? LOAD_Z : ZF) * k);
      return { t: { cart: true }, dir: cx < x ? 1 : -1, at: [wx, wy] };
    }
    if (far > 0.18 * k) return null;
    return { t: { cart: false, r: Math.max(r, 0.15 * this.g.rod) }, dir: wx < rx ? 1 : -1, at: [wx, wy] };
  }

  /** 台車の絵を囲む輪郭（図の座標） */
  private cartOutline(): P2[] {
    const { v, x, k } = this,
      h = (CW / 2) * k,
      top = Math.max(PLUG_Y, 0.014 + this.load) * k,
      ps: P2[] = [];
    for (const a of [-h, h]) for (const b of [-0.07 * k, 0.03 * k]) ps.push(v.pt([x + a, b, ZF * k]));
    for (const a of [-h, h]) for (const b of [-0.056 * k, 0.014 * k]) ps.push(v.pt([x + a, b, (ZS - 0.02) * k]));
    for (const a of [-0.066 * k, 0.066 * k]) for (const z of [ZS, -0.085]) ps.push(v.pt([x + a, top, z * k]));
    return hull(ps);
  }

  /** ボタンで押すときに印を出す点 [m]: 台車なら押す側の面、振子なら軸から r の点 */
  pushPoint(t: Target, dir: 1 | -1): [number, number] {
    if (t.cart) return [this.x - dir * (CW / 2 + 0.01) * this.k, -0.03 * this.k];
    return [this.x + Math.sin(this.th) * t.r, Math.cos(this.th) * t.r];
  }

  showPush(at: [number, number], dir: 1 | -1, now: number): void {
    this.pushP = at;
    this.pushDir = dir;
    this.pushAt = now;
  }
  pushing(now: number): boolean {
    return now - this.pushAt < 400;
  }

  /** x0 から x1 へ向く、高さ y の矢印。軸の線と先の三角 */
  private arrow(x0: number, x1: number, y: number, h: number): string {
    const [ax, ay] = this.v.pt([x0, y, 0]),
      [bx, by] = this.v.pt([x1, y, 0]),
      L = Math.hypot(bx - ax, by - ay) || 1,
      ux = (bx - ax) / L,
      uy = (by - ay) / L,
      hl = Math.min(h * 1.6, L),
      mx = bx - ux * hl,
      my = by - uy * hl;
    return `M${f1(ax)} ${f1(ay)}L${f1(mx)} ${f1(my)}M${f1(bx)} ${f1(by)}L${f1(mx - uy * h)} ${f1(my + ux * h)}L${f1(mx + uy * h)} ${f1(my - ux * h)}Z`;
  }

  /** 状態を描く。F は駆動の力 [N]、Fref は矢印の長さの基準（静止時に出せる最大の力）、now は時刻 [ms] */
  draw(x: number, th: number, F: number, Fref: number, now: number): void {
    this.x = x;
    this.th = th;
    this.move();
    const { fa, ft, push } = this.mark,
      { k } = this,
      a = Math.max(-1.5, Math.min(1.5, Fref > 0 ? F / Fref : 0)),
      L = Math.abs(a) * 0.3 * k,
      dir = Math.sign(a) || 1,
      y = ARROW_Y * k,
      x1 = x - dir * (CW / 2 + CLEAR[dir > 0 ? 0 : 1]) * k,
      x0 = x1 - dir * L;
    if (L * this.s > 1.5) {
      fa.setAttribute('d', this.arrow(x0, x1, y, 6.5));
      /* 数値は矢印の先でそろえ、台車と逆の側へ伸ばす */
      const [tx, ty] = this.v.pt([x1 - dir * 0.012 * k, TEXT_Y * k, 0]);
      ft.setAttribute('text-anchor', dir > 0 ? 'end' : 'start');
      ft.textContent = `${Math.abs(F).toFixed(1)} N`;
      ft.setAttribute('x', f1(tx));
      ft.setAttribute('y', f1(ty));
    } else {
      fa.setAttribute('d', '');
      ft.textContent = '';
    }
    /* 押した印は 0.4 s で消す */
    const age = now - this.pushAt;
    if (age < 400) {
      const d = this.pushDir;
      push.setAttribute('d', this.arrow(this.pushP[0] - d * 0.13 * k, this.pushP[0] - d * 0.012 * k, this.pushP[1], 7));
    } else push.setAttribute('d', '');
    push.style.opacity = age < 400 ? f1(1 - age / 400) : '0';
  }

  /** 台の上へ落ちる影の位置 */
  private onDesk([x, y, z]: V3): V3 {
    const h = y - DESK_Y * this.k;
    return [x + LX * h, DESK_Y * this.k, z + LZ * h];
  }

  /** 寸法に合わせて倍率と視点を決め、動かない所を描く */
  private build(): void {
    const { g, k, el } = this,
      re = this.reach + GAP * k,
      out = re + END * k,
      R = g.rod + 0.02 * k,
      span = g.rail / 2 + R,
      /* 端まで動いた台車を押す力の矢印（いちばん長いとき）と、スマホの大きさの数値が収まる所 */
      push = g.rail / 2 + Math.max(0.6 * k, 0.11 * k + 0.41 * (g.rail / 2 + 0.11 * k)),
      ext = Math.max(span, out, push),
      v = new View(YAW, PITCH, 4.2 * ext);
    this.v = v;
    /* 台車がどこにいて振子がどこを向いても収まる範囲 */
    const need: V3[] = [
      [out, -0.13 * k, 0],
      [-out, -0.13 * k, 0],
      [0, 0.16 * k, 0],
      [out, 0, (ZS - 0.025) * k],
      [push, ARROW_Y * k, 0],
      [-push, ARROW_Y * k, 0],
    ];
    for (let i = 0; i < 24; i++)
      for (const d of [-1, 1])
        need.push([(d * g.rail) / 2 + R * Math.cos((i * Math.PI) / 12), R * Math.sin((i * Math.PI) / 12), 0]);
    /* 角度の目盛り。長い振子でも読める大きさを取る */
    this.e = Math.max(0.055 * k, 0.045 * (g.rail / 2 + g.rod));
    for (const c of [-1, 1])
      for (const a of [-0.35, 0, 0.35])
        need.push([(c * g.rail) / 2 + (g.rod + this.e) * Math.sin(a), (g.rod + this.e) * Math.cos(a), 0]);
    const H = v.fit(need, W, 14, W / 3);
    this.svg.setAttribute('viewBox', `0 0 ${W} ${f1(H)}`);
    this.s = v.scale([0, 0, 0]);

    const y0 = DESK_Y * k,
      far = 3.2 * ext,
      zb = BACK * k,
      ze = EDGE * k,
      low = -far;
    let s = '';
    /* 奥の壁とタイル（10 cm ごと。長いときは 50 cm・1 m） */
    s += v.quad('pf-wall', [-far, y0, zb], [far * 0.5, y0, zb], [far * 0.5, far, zb], [-far, far, zb]);
    const step = [0.1, 0.5, 1, 5].find((q) => (2 * span) / q <= 34) ?? 10;
    let d = '';
    const line = (a: V3, b: V3) => {
      const [p, q] = [v.pt(a), v.pt(b)];
      d += `M${f1(p[0])} ${f1(p[1])}L${f1(q[0])} ${f1(q[1])}`;
    };
    for (let x = Math.ceil(-far / step) * step; x <= far * 0.5; x += step) line([x, y0, zb], [x, far * 0.7, zb]);
    for (let y = Math.ceil(y0 / step) * step; y <= far * 0.7; y += step) line([-far, y, zb], [far * 0.5, y, zb]);
    s += `<path class="pf-grid" d="${d}"/>`;
    /* 台の下 → 上面 → 縁の順に重ねる */
    s += v.quad('pf-under', [-far, y0, ze], [far * 0.5, y0, ze], [far * 0.5, low, ze], [-far, low, ze]);
    /* 左右は戸棚の扉、間は足を入れる所（奥の板と、左の戸棚の側面が見える） */
    const slab = 0.045 * k,
      half = 0.36 * k,
      dw = 0.56 * k,
      gap = 0.008 * k;
    s += v.quad('pf-side', [-half, y0, ze], [-half, y0, zb], [-half, low, zb], [-half, low, ze]);
    let doors = '';
    for (const c of [-1, 1]) {
      const a = c > 0 ? half : -far,
        b = c > 0 ? far * 0.5 : -half;
      s += v.quad('pf-gap', [a, y0, ze], [b, y0, ze], [b, low, ze], [a, low, ze]);
      doors += v.quad('', [a, y0, ze], [b, y0, ze], [b, low, ze], [a, low, ze]);
      for (let j = 0; (j + 1) * dw < far * 0.5; j++) {
        const x0 = c > 0 ? half + j * dw : -half - (j + 1) * dw,
          q = y0 - slab - gap;
        s += v.quad(
          'pf-drw',
          [x0 + gap, q, ze],
          [x0 + dw - gap, q, ze],
          [x0 + dw - gap, q - 0.17 * k, ze],
          [x0 + gap, q - 0.17 * k, ze],
        );
        s += v.quad(
          'pf-drw',
          [x0 + gap, q - 0.186 * k, ze],
          [x0 + dw - gap, q - 0.186 * k, ze],
          [x0 + dw - gap, low, ze],
          [x0 + gap, low, ze],
        );
      }
    }
    const lip = v.quad('', [-far, y0, ze], [far * 0.5, y0, ze], [far * 0.5, y0 - slab, ze], [-far, y0 - slab, ze]);
    s += `<defs><clipPath id="pf-w">${doors}${lip}</clipPath></defs>`;
    s += v.quad('pf-top', [-far, y0, zb], [far * 0.5, y0, zb], [far * 0.5, y0, ze], [-far, y0, ze]);
    s += v.quad('pf-lip', [-far, y0, ze], [far * 0.5, y0, ze], [far * 0.5, y0 - slab, ze], [-far, y0 - slab, ze]);
    /* 台の縁に貼った目盛り（10 cm ごと）と、中央の印 */
    let t = '';
    const n = Math.floor(g.rail / 2 / step + 1e-9);
    for (let i = -n; i <= n; i++) {
      const [p, q] = [v.pt([i * step, y0 - 0.004 * k, ze]), v.pt([i * step, y0 - (i ? 0.018 : 0.026) * k, ze])];
      t += `M${f1(p[0])} ${f1(p[1])}L${f1(q[0])} ${f1(q[1])}`;
    }
    s += `<path class="pf-tick" d="${t}"/>`;
    s += v.quad('pf-tgt', [0, y0 - 0.016 * k, ze], [0.016 * k, y0 - 0.042 * k, ze], [-0.016 * k, y0 - 0.042 * k, ze]);

    /* 動かない物の影 */
    const shade = (a: V3, b: V3) => {
      const ps: P2[] = [];
      for (const x of [a[0], b[0]])
        for (const y of [a[1], b[1]]) for (const z of [a[2], b[2]]) ps.push(v.pt(this.onDesk([x, y, z])));
      return poly('', hull(ps));
    };
    const zr0 = ZR0 * k,
      zr1 = ZR1 * k,
      rackTop = RACK_Y * k,
      ampX = -0.62 * k,
      ampW = 0.34 * k,
      ampZ = -0.56 * k;
    s += `<g class="pf-sh">${shade([-re, y0, zr0], [re, rackTop, zr1])}${shade([-re, SHAFT_Y * k - 0.007 * k, ZS * k - 0.007 * k], [re, SHAFT_Y * k + 0.007 * k, ZS * k + 0.007 * k])}${shade([-out, y0, (ZS - 0.025) * k], [-re, 0, zr1])}${shade([re, y0, (ZS - 0.025) * k], [out, 0, zr1])}${shade([ampX, y0, ampZ - 0.16 * k], [ampX + ampW, y0 + 0.12 * k, ampZ])}</g>`;
    /* 電源アンプ。台車のモータとエンコーダの線がつながる */
    s += v.box('pf-dark', ampX, y0, ampZ - 0.16 * k, ampX + ampW, y0 + 0.12 * k, ampZ);
    s += v.disc('pf-steel', ampX + 0.06 * k, y0 + 0.06 * k, ampZ, ampZ + 0.012 * k, 0.022 * k, 18);
    s += v.disc('pf-led', ampX + 0.13 * k, y0 + 0.085 * k, ampZ, ampZ + 0.004 * k, 0.008 * k, 12);
    s += v.disc('pf-steel', ampX + 0.27 * k, y0 + 0.05 * k, ampZ, ampZ + 0.014 * k, 0.015 * k, 14);
    this.amp = [ampX + 0.27 * k, y0 + 0.05 * k, ampZ + 0.014 * k];
    el.lab.innerHTML = s;

    const shaft = v.tube('pf-steel', [-re, SHAFT_Y * k, ZS * k], [re, SHAFT_Y * k, ZS * k], 0.008 * k);
    const end = (d: 1 | -1) =>
      v.box('pf-dark', Math.min(d * re, d * out), y0, (ZS - 0.025) * k, Math.max(d * re, d * out), 0, zr1) +
      v.disc('pf-steel', (d * (re + out)) / 2, -0.02 * k, zr1, zr1 + 0.003 * k, 0.006 * k, 12);
    const [rl, rr] = ([-1, 1] as const).map((d) => rubbers(v, d, this.reach, re, k));
    el.ends.innerHTML = end(-1) + rl.join('') + shaft + rr[0];
    el.rackB.innerHTML = rackBack(v, re, k);
    /* 歯車の下の歯は、ラックの手前の面に隠れる */
    el.rackF.innerHTML = rackFront(v, re, y0, k) + rr[1] + end(1);
  }

  /** 動く部品を x・th に合わせる */
  private move(): void {
    const { v, k, g, x, th } = this,
      sn = Math.sin(th),
      cs = Math.cos(th),
      y0 = DESK_Y * k,
      ze = EDGE * k,
      rr = Math.max(0.0092 * k, 3.1 / this.s),
      h = (CW / 2) * k,
      at = (r: number, q = 0): V3 => [x + sn * r + cs * q, cs * r - sn * q, 0];
    /* 影: 台車と、振子 */
    const box: P2[] = [];
    for (const a of [-h, h])
      for (const b of [y0 + 0.02 * k, 0.014 * k + this.load * k])
        for (const c of [(ZS - 0.02) * k, ZF * k]) box.push(v.pt(this.onDesk([x + a, b, c])));
    let sh = poly('', hull(box));
    /* 影が台の上面から外れる高さ（手前の縁・奥の壁）で棒を分け、続きを台の前の面か壁へ落とす */
    const zw = cs < 0 ? ze : BACK * k,
      drop = zw / LZ,
      cut = Math.min(g.rod, Math.abs(cs) > 1e-6 ? Math.max(0, (y0 + drop) / cs) : g.rod),
      wall = ([a, b]: V3): V3 => [a + LX * drop, b - drop, zw];
    /* 台の上の棒の影は、どちらへ落ちても棒の太さに見えるよう、影の向きと直角に幅を取る */
    const a = this.onDesk(at(0)),
      b = this.onDesk(at(cut)),
      L = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1,
      nx = (-(b[2] - a[2]) / L) * rr,
      nz = ((b[0] - a[0]) / L) * rr;
    sh += poly(
      '',
      (
        [
          [a, 1],
          [b, 1],
          [b, -1],
          [a, -1],
        ] as const
      ).map(([p, q]) => v.pt([p[0] + nx * q, p[1], p[2] + nz * q])),
    );
    if (cut < g.rod)
      sh += `<g${cs < 0 ? ' clip-path="url(#pf-w)"' : ''}>${poly(
        '',
        [at(cut, -rr), at(g.rod, -rr), at(g.rod, rr), at(cut, rr)].map((p) => v.pt(wall(p))),
      )}</g>`;
    this.el.shadow.innerHTML = sh;
    /* アンプへの線: 台車の奥の端子から台の上へ垂れて、アンプの端子へ */
    const p0 = v.pt([x, (PLUG_Y - 0.02) * k, (ZS - 0.02) * k]),
      p1 = v.pt([x - 0.02 * k, (PLUG_Y + 0.06) * k, (ZS - 0.09) * k]),
      p2 = v.pt([x - 0.1 * k, y0, (ZS - 0.2) * k]),
      p3 = v.pt([this.amp[0], y0 - 0.02 * k, this.amp[2] + 0.13 * k]),
      p4 = v.pt(this.amp),
      mid: P2 = [(p2[0] + p3[0]) / 2, (p2[1] + p3[1]) / 2],
      c = (p: P2) => `${f1(p[0])} ${f1(p[1])}`;
    this.el.cable.innerHTML = `<path class="pf-cable" d="M${c(p0)}C${c(p1)} ${c(p2)} ${c(mid)}S${c(p3)} ${c(p4)}"/>`;
    this.el.back.innerHTML = cartBack(v, x, k, this.load);
    this.el.front.innerHTML = cartFront(v, x, k);
    this.el.guide.innerHTML = this.angleScale();
    /* 振子: 軸の金具・棒・重心の印 */
    const cr = Math.max(0.02 * k, 6 / this.s),
      zf = rr,
      pie = (a0: number): string => {
        const ps: P2[] = [v.pt([...at(g.l).slice(0, 2), zf] as unknown as V3)];
        for (let i = 0; i <= 6; i++) {
          const a = a0 + (i * Math.PI) / 12,
            q = at(g.l + cr * Math.cos(a), cr * Math.sin(a));
          ps.push(v.pt([q[0], q[1], zf]));
        }
        return poly('pf-c1', ps);
      };
    const [gx, gy] = at(g.l);
    this.el.rod.innerHTML =
      v.tube('pf-rod', at(0), at(g.rod), rr) +
      v.tube('pf-dark', at(0), at(Math.min(g.rod, 0.045 * k)), rr * 1.35) +
      v.disc('pf-dark', x, 0, -0.012 * k, 0.012 * k, Math.max(0.017 * k, rr * 1.5), 20) +
      v.disc('pf-steel', x, 0, 0.012 * k, 0.015 * k, 0.007 * k, 12) +
      v.disc('pf-c0', gx, gy, 0, zf, cr, 26) +
      pie(0) +
      pie(Math.PI);
  }

  /** 直立からの傾きを読む物: 軸から上へ伸ばした鉛直の線と、棒の先の外側の目盛り（2° ごと、10° ごとに長い）、棒の先の針 */
  private angleScale(): string {
    const { v, x, th, e, s, k } = this,
      { rod } = this.g;
    /* 台車の部品より短い振子では、目盛りが台車に重なるので出さない */
    if (rod < 0.06 * k) return '';
    const r0 = rod + 0.24 * e,
      deg = Math.PI / 180,
      at = (r: number, a: number): V3 => [x + r * Math.sin(a), r * Math.cos(a), 0],
      seg = (a: number, p: number, q: number) => {
        const [b, c] = [v.pt(at(p, a)), v.pt(at(q, a))];
        return `M${f1(b[0])} ${f1(b[1])}L${f1(c[0])} ${f1(c[1])}`;
      },
      /* 振子が短くて目盛りが詰まるときは、10° ごとだけにする */
      step = r0 * s * deg * 2 >= 5 ? 2 : 10;
    let d = '';
    for (let i = -20; i <= 20; i += step) d += seg(i * deg, r0, r0 + (i ? (i % 10 ? 0.26 : 0.46) : 0.72) * e);
    return `<path class="pf-vert" d="${seg(0, 0, rod)}"/><path class="pf-deg" d="${d}"/><path class="pf-ndl" d="${seg(th, rod, r0)}"/>`;
  }
}
