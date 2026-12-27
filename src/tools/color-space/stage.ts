/**
 * 色の立体を canvas 2D に描く。面・線・画像の画素・辺・角の名前・色相の輪・高さの目盛り・断面・追加した色のマーク。
 * 空間を替えると、点の位置を極座標で補って形が色相に沿って回りながら移る
 */

import { font, layTags, marker, TICK } from './charts';
import { clamp01, rgb2hex, type Vec3 } from './color';
import {
  buildMesh,
  easeT,
  KLAB,
  KOK,
  lerpPol,
  type Mesh,
  place,
  R0,
  type SolidKey,
  spaceOf,
  toPol,
  unplace,
} from './solid';
import { SPACES, solidName } from './spaces';
import { FIG, type Img, type MidSrc, type St, TXT, TXT2 } from './state';

type Box = [number, number, number, number];
const hitAny = (b: Box, list: readonly Box[]): boolean =>
  list.some((q) => b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1]);

/** 光の向き（視点の座標で、左上の手前から） */
const LIGHT = (() => {
  const v = [-0.45, 0.7, 0.55],
    l = Math.hypot(...v);
  return v.map((x) => x / l);
})();
/** 等高線（高さ 0.1 ごと） */
const LEVELS = [-0.4, -0.3, -0.2, -0.1, 0, 0.1, 0.2, 0.3, 0.4];
/** 奥ほど薄く */
const fog = (d: number): number => 0.28 + 0.72 * clamp01((d + 0.75) / 1.5);
/** 断面との高さの差がこれ以下の色は断面の上にあるとみなす（表示の 3 桁と同じ細かさ） */
const ONCUT = 1e-3;
/** 断面の図の大きさと範囲 */
const CUTN = 200,
  CUTR = 0.72;

interface Pol {
  R: Float32Array;
  T: Float32Array;
  Y: Float32Array;
}

export class Stage {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly mesh: Mesh = buildMesh();
  private readonly NB: number;
  private NP = 0;
  private pts = new Float32Array(0);
  private pixCss: string[] = [];
  private cloud: number[] = [];
  private cache: Record<string, Pol> = {};
  private cur = new Float32Array(0);
  private SX = new Float32Array(0);
  private SY = new Float32Array(0);
  private SD = new Float32Array(0);
  private VN = new Float32Array(0);
  /** 面の格子ごとの、外向きにそろえた面の向きの z（正なら手前を向く） */
  private QZ = new Float32Array(0);
  private midSrc: MidSrc | null = null;
  private cam = { cy: 1, sy: 0, cp: 1, sp: 0, sc: 1, ox: 0, oy: 0 };
  private readonly cutCv = document.createElement('canvas');
  private cutKey = '';
  W = 0;
  H = 0;
  d = 1;
  /** 拡大・縮小のボタンの箱（画素）。文字を重ねない */
  zoomBox: Box | null = null;
  /** 右下の操作の案内の箱（画素）。目盛りの文字を重ねない */
  tipBox: Box | null = null;
  /** ドラッグ中（自動の回転を止める） */
  dragging = false;

  constructor(
    readonly cv: HTMLCanvasElement,
    private readonly st: St,
  ) {
    this.ctx = cv.getContext('2d') as CanvasRenderingContext2D;
    this.NB = this.mesh.base.length / 3;
    this.cutCv.width = this.cutCv.height = CUTN;
    this.setCloud(null);
  }

  /** 立体に描く画像の画素を替える */
  setCloud(im: Img | null): void {
    this.cloud = im ? im.cloud : [];
    const NB = this.NB,
      NP = NB + this.cloud.length,
      pts = new Float32Array(NP * 3);
    pts.set(this.mesh.base);
    this.pixCss = this.cloud.map((i, k) => {
      const P = (im as Img).P,
        r = P.rgb[i * 3],
        g = P.rgb[i * 3 + 1],
        b = P.rgb[i * 3 + 2];
      pts[(NB + k) * 3] = r;
      pts[(NB + k) * 3 + 1] = g;
      pts[(NB + k) * 3 + 2] = b;
      return rgb2hex(r, g, b);
    });
    this.NP = NP;
    this.pts = pts;
    this.cache = {};
    this.cur = new Float32Array(NP * 3);
    this.SX = new Float32Array(NP);
    this.SY = new Float32Array(NP);
    this.SD = new Float32Array(NP);
    /* 動きの途中の形は点の数が違うので捨て、行き先から動き直さずに止める */
    if (this.st.from === '__mid') this.st.from = this.st.to;
    this.midSrc = null;
  }

  /** 空間ごとの点の位置を極座標（半径・角度・高さ）で持つ */
  private polOf(key: SolidKey | '__mid'): Pol {
    const c = this.cache[key];
    if (c) return c;
    const NP = this.NP,
      R = new Float32Array(NP),
      T = new Float32Array(NP),
      Y = new Float32Array(NP),
      pts = this.pts;
    for (let i = 0; i < NP; i++) {
      const p = toPol(place(key as SolidKey, pts[i * 3], pts[i * 3 + 1], pts[i * 3 + 2]));
      R[i] = p[0];
      T[i] = p[1];
      Y[i] = p[2];
    }
    this.cache[key] = { R, T, Y };
    return this.cache[key];
  }

  /** 形が変わる動きの進み（0〜1、ゆるやかな曲線）。終われば止まった形にする */
  progress(now: number): number {
    const st = this.st;
    if (st.from === st.to) return 1;
    const t = st.dur > 0 ? Math.min(1, (now - st.t0) / st.dur) : 1;
    if (t >= 1) {
      st.from = st.to;
      return 1;
    }
    return easeT(t);
  }

  get moving(): boolean {
    return this.st.from !== this.st.to;
  }

  /** 形 k へ動き始める。動きの途中なら、今の形から出発する */
  go(k: SolidKey, now: number): void {
    const st = this.st;
    if (k === st.to) return;
    if (st.from !== st.to) {
      this.midSrc = { A: st.from, B: st.to, e: this.progress(now), prev: this.midSrc };
      const NP = this.NP,
        R = new Float32Array(NP),
        T = new Float32Array(NP),
        Y = new Float32Array(NP),
        cur = this.cur;
      for (let i = 0; i < NP; i++) {
        R[i] = Math.hypot(cur[i * 3], cur[i * 3 + 2]);
        T[i] = Math.atan2(-cur[i * 3 + 2], cur[i * 3]);
        Y[i] = cur[i * 3 + 1];
      }
      this.cache.__mid = { R, T, Y };
      st.from = '__mid';
      /* 今の形をまだ描いていなければ（開いた直後など）、行き先から出発する */
      if (!this.drawnOnce) st.from = st.to;
    } else this.midSrc = null;
    st.to = k;
    st.t0 = now;
  }
  private drawnOnce = false;

  /** 追加した色の位置（アニメーションの途中から動き直したときは、開始時の式をたどる） */
  private placeAt(key: SolidKey | '__mid', node: MidSrc | null, rgb: Vec3): Vec3 {
    if (key !== '__mid' || !node) return place(key === '__mid' ? this.st.to : key, ...rgb);
    const A = this.placeAt(node.A, node.prev, rgb),
      B = place(node.B, ...rgb),
      o: Vec3 = [0, 0, 0],
      a = toPol(A),
      b = toPol(B);
    lerpPol(a[0], a[1], a[2], b[0], b[1], b[2], node.e, o, 0);
    return o;
  }

  private setCam(): void {
    const st = this.st;
    this.cam = {
      cy: Math.cos(st.yaw),
      sy: Math.sin(st.yaw),
      cp: Math.cos(st.pitch),
      sp: Math.sin(st.pitch),
      sc: Math.min(this.W / 1.62, this.H / 1.62) * st.zoom,
      ox: this.W / 2 + st.panX * this.d,
      oy: this.H / 2 + st.panY * this.d,
    };
  }
  /** world → 画面の [x, y, 手前への深さ] */
  private proj(x: number, y: number, z: number): Vec3 {
    const c = this.cam,
      x1 = x * c.cy + z * c.sy,
      z1 = -x * c.sy + z * c.cy;
    return [c.ox + x1 * c.sc, c.oy - (y * c.cp - z1 * c.sp) * c.sc, z1 * c.cp + y * c.sp];
  }

  /** 断面の図（上から見た切り口） */
  private buildCut(key: SolidKey, y: number): void {
    const k = key + y;
    if (k === this.cutKey) return;
    this.cutKey = k;
    const c = this.cutCv.getContext('2d') as CanvasRenderingContext2D,
      d = c.createImageData(CUTN, CUTN),
      p = d.data;
    for (let j = 0; j < CUTN; j++)
      for (let i = 0; i < CUTN; i++) {
        const px = -CUTR + ((i + 0.5) * 2 * CUTR) / CUTN,
          wz = -CUTR + ((j + 0.5) * 2 * CUTR) / CUTN,
          rgb = unplace(key, px, -wz, y),
          o = (j * CUTN + i) * 4;
        if (rgb) {
          p[o] = rgb[0] * 255;
          p[o + 1] = rgb[1] * 255;
          p[o + 2] = rgb[2] * 255;
          p[o + 3] = 255;
        }
      }
    c.putImageData(d, 0, 0);
  }

  /** 色相の輪・彩度の輪・a* b* の軸。置いた文字の箱を boxes へ足す */
  private guides(key: SolidKey, alpha: number, boxes: Box[]): void {
    if (alpha <= 0.01) return;
    const ctx = this.ctx,
      D = this.d;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = `${TICK * D}px ${font.mono}`;
    const keep: Box[] = [this.zoomBox, this.tipBox].filter((b): b is Box => !!b);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = D;
    ctx.strokeStyle = 'rgba(214,217,220,.28)';
    ctx.fillStyle = TXT2;
    const circle = (yy: number, rr: number): void => {
      ctx.setLineDash([4 * D, 4 * D]);
      ctx.beginPath();
      for (let k = 0; k <= 96; k++) {
        const t = (k / 96) * Math.PI * 2,
          p = this.proj(rr * Math.cos(t), yy, -rr * Math.sin(t));
        if (k) ctx.lineTo(p[0], p[1]);
        else ctx.moveTo(p[0], p[1]);
      }
      ctx.stroke();
      ctx.setLineDash([]);
    };
    /* 色相の輪: 角度の数字は輪の外（半径 + 0.12）に書き、角の名前と離す */
    const ring = (yy: number, rr: number): void => {
      circle(yy, rr);
      for (const h of [30, 90, 150, 210, 270, 330]) {
        const t = (h * Math.PI) / 180,
          p = this.proj((rr + 0.12) * Math.cos(t), yy, -(rr + 0.12) * Math.sin(t)),
          w = ctx.measureText(`${h}°`).width / 2 + 3 * D,
          b: Box = [p[0] - w, p[1] - 8 * D, p[0] + w, p[1] + 8 * D];
        if (hitAny(b, keep)) continue;
        boxes.push(b);
        ctx.fillText(`${h}°`, p[0], p[1]);
      }
    };
    /*
     * 彩度の目盛りの輪（床）。横の倍率が空間ごとに違うので、輪に値を書く。
     * 値は輪の手前右に書き、拡大のボタン・操作の案内・ほかの値にかかるときは手前、手前左、奥の順に移す
     */
    const chroma = (vals: number[], k: number, name: string): void => {
      for (const v of vals) {
        const rr = v * k,
          t = `${name} ${v}`,
          w = ctx.measureText(t).width / 2 + 3 * D;
        circle(-0.5, rr);
        for (const ang of [-0.9, -1.4, -2.25, -0.4, 0.9, 2.25]) {
          const p = this.proj(rr * Math.cos(ang), -0.5, -rr * Math.sin(ang)),
            y = p[1] + 8 * D,
            b: Box = [p[0] - w, y - 8 * D, p[0] + w, y + 8 * D];
          if (hitAny(b, keep) || hitAny(b, boxes) || b[0] < 0 || b[2] > this.W || b[3] > this.H) continue;
          boxes.push(b);
          ctx.fillText(t, p[0], y);
          break;
        }
      }
    };
    /* HSV は色のいちばん外の縁（V = 1）、HSL は L = 0.5 の高さに色相の輪を置く */
    if (key.startsWith('hsv')) ring(0.5, R0);
    if (key.startsWith('hsl')) ring(0, R0);
    if (key === 'lab' || key === 'ok') {
      const L = key === 'lab' ? 100 * KLAB : 0.3 * KOK;
      ctx.setLineDash([4 * D, 4 * D]);
      ctx.beginPath();
      let p = this.proj(-L, -0.5, 0),
        q = this.proj(L, -0.5, 0);
      ctx.moveTo(p[0], p[1]);
      ctx.lineTo(q[0], q[1]);
      p = this.proj(0, -0.5, L);
      q = this.proj(0, -0.5, -L);
      ctx.moveTo(p[0], p[1]);
      ctx.lineTo(q[0], q[1]);
      ctx.stroke();
      ctx.setLineDash([]);
      const star = key === 'lab' ? '*' : '';
      for (const [x, z, t] of [
        [L + 0.07, 0, `+a${star}`],
        [-L - 0.07, 0, `−a${star}`],
        [0, -L - 0.07, `+b${star}`],
        [0, L + 0.07, `−b${star}`],
      ] as const) {
        const r = this.proj(x, -0.5, z);
        ctx.fillText(t, r[0], r[1]);
      }
      if (key === 'lab') chroma([50, 100], KLAB, 'C*');
      else chroma([0.1, 0.2, 0.3], KOK, 'C');
    }
    ctx.restore();
  }

  /**
   * 頂点の法線: 面の格子ごとに、隣り合う 4 つの面の向き（視点の座標、Newell の方法）を足す。
   * 面の向きは立体の中心（灰色の軸の真ん中）から外へ向くようにそろえる。格子の巡る向きは面ごとに違うので、
   * そろえずに足すと、上面と側面が接する頂点で向きが打ち消し合い、輪郭の近くの上面が暗くなる
   */
  private vertexNormals(): void {
    const NB = this.NB,
      quads = this.mesh.quads;
    if (this.VN.length !== NB * 3) this.VN = new Float32Array(NB * 3);
    else this.VN.fill(0);
    if (this.QZ.length !== quads.length) this.QZ = new Float32Array(quads.length);
    const { sc, ox, oy } = this.cam,
      SX = this.SX,
      SY = this.SY,
      SD = this.SD,
      VN = this.VN;
    const X = (i: number): number => (SX[i] - ox) / sc,
      Y = (i: number): number => (oy - SY[i]) / sc,
      Z = (i: number): number => SD[i];
    const o = this.proj(0, 0, 0),
      oX = (o[0] - ox) / sc,
      oY = (oy - o[1]) / sc,
      oZ = o[2];
    for (let q = 0; q < quads.length; q++) {
      const v = quads[q].v;
      let nx = 0,
        ny = 0,
        nz = 0,
        cx = 0,
        cy = 0,
        cz = 0;
      for (let k = 0; k < 4; k++) {
        const a = v[k],
          b = v[(k + 1) % 4];
        nx += (Y(a) - Y(b)) * (Z(a) + Z(b));
        ny += (Z(a) - Z(b)) * (X(a) + X(b));
        nz += (X(a) - X(b)) * (Y(a) + Y(b));
        cx += X(a) / 4;
        cy += Y(a) / 4;
        cz += Z(a) / 4;
      }
      let l = Math.hypot(nx, ny, nz);
      this.QZ[q] = 0;
      if (l < 1e-12) continue;
      if (nx * (cx - oX) + ny * (cy - oY) + nz * (cz - oZ) < 0) l = -l;
      this.QZ[q] = nz / l;
      for (const i of v) {
        VN[i * 3] += nx / l;
        VN[i * 3 + 1] += ny / l;
        VN[i * 3 + 2] += nz / l;
      }
    }
  }

  /** 1 コマ描く */
  frame(now: number): void {
    this.drawnOnce = true;
    const st = this.st,
      ctx = this.ctx,
      D = this.d,
      W = this.W,
      H = this.H,
      NB = this.NB,
      NP = this.NP;
    const e = this.progress(now),
      moving = this.moving;
    const A = this.polOf(st.from),
      B = this.polOf(st.to),
      cur = this.cur;
    for (let i = 0; i < NP; i++) lerpPol(A.R[i], A.T[i], A.Y[i], B.R[i], B.T[i], B.Y[i], e, cur, i * 3);
    this.setCam();
    const SX = this.SX,
      SY = this.SY,
      SD = this.SD;
    for (let i = 0; i < NP; i++) {
      const p = this.proj(cur[i * 3], cur[i * 3 + 1], cur[i * 3 + 2]);
      SX[i] = p[0];
      SY[i] = p[1];
      SD[i] = p[2];
    }
    ctx.fillStyle = FIG;
    ctx.fillRect(0, 0, W, H);
    const cutOn = st.cut && !moving,
      cy = st.cutY - 0.5,
      camUp = st.pitch >= 0;
    const WY = (i: number): number => cur[i * 3 + 1];
    const above = (i: number): boolean => cutOn && WY(i) > cy + 1e-4;
    const seg = (a: number, b: number): void => {
      if (!cutOn || (WY(a) <= cy && WY(b) <= cy)) {
        ctx.moveTo(SX[a], SY[a]);
        ctx.lineTo(SX[b], SY[b]);
        return;
      }
      if (WY(a) > cy && WY(b) > cy) return;
      const [lo, hi] = WY(a) <= cy ? [a, b] : [b, a],
        t = (cy - WY(lo)) / (WY(hi) - WY(lo));
      const p = this.proj(
        cur[lo * 3] + (cur[hi * 3] - cur[lo * 3]) * t,
        cy,
        cur[lo * 3 + 2] + (cur[hi * 3 + 2] - cur[lo * 3 + 2]) * t,
      );
      ctx.moveTo(SX[lo], SY[lo]);
      ctx.lineTo(p[0], p[1]);
    };
    if (cutOn) this.buildCut(st.to, st.cutY);
    const drawCut = (): void => {
      const o = this.proj(0, cy, 0),
        ux = this.proj(1, cy, 0),
        uz = this.proj(0, cy, 1),
        s = (2 * CUTR) / CUTN;
      const U = [ux[0] - o[0], ux[1] - o[1]],
        V = [uz[0] - o[0], uz[1] - o[1]];
      ctx.save();
      ctx.setTransform(
        U[0] * s,
        U[1] * s,
        V[0] * s,
        V[1] * s,
        o[0] - CUTR * (U[0] + V[0]),
        o[1] - CUTR * (U[1] + V[1]),
      );
      ctx.drawImage(this.cutCv, 0, 0);
      ctx.restore();
    };
    if (cutOn && !camUp) drawCut();
    const guideBoxes: Box[] = [];
    if (moving) {
      if (st.from !== '__mid') this.guides(st.from, 1 - e, guideBoxes);
      this.guides(st.to, e, guideBoxes);
    } else this.guides(st.to, 1, guideBoxes);
    /* 面（面の表示は不透明、画素の表示は 2 割の濃さで透かす） */
    const drawn: [number, [number, number][]][] = [],
      { quads, edgeSegs, netSegs, corners } = this.mesh;
    if (st.shade && st.view !== 'net') this.vertexNormals();
    if (st.view === 'face' || st.view === 'pix') {
      const items: [number, number][] = [];
      for (let q = 0; q < quads.length; q++) {
        const v = quads[q].v;
        if (cutOn && v.every((i) => WY(i) > cy)) continue;
        items.push([(SD[v[0]] + SD[v[1]] + SD[v[2]] + SD[v[3]]) / 4, q]);
      }
      if (st.view === 'face')
        for (let s = 0; s < edgeSegs.length; s++) {
          const g = edgeSegs[s];
          if (!g.gray) items.push([(SD[g.a] + SD[g.b]) / 2 + 0.006, -1 - s]);
        }
      items.sort((a, b) => a[0] - b[0]);
      const face = st.view === 'face',
        VN = this.VN;
      ctx.lineJoin = 'round';
      for (const [dep, q] of items) {
        if (q < 0) {
          /* 立方体の辺（面の折れ目） */
          const g = edgeSegs[-1 - q];
          ctx.beginPath();
          seg(g.a, g.b);
          ctx.lineWidth = 1.3 * D;
          ctx.strokeStyle = 'rgba(0,0,0,.5)';
          ctx.stroke();
          continue;
        }
        const v = quads[q].v;
        let P: Vec3[] = v.map((i) => [cur[i * 3], cur[i * 3 + 1], cur[i * 3 + 2]]);
        if (cutOn && v.some((i) => WY(i) > cy)) {
          const out: Vec3[] = [];
          for (let k = 0; k < P.length; k++) {
            const a = P[k],
              b = P[(k + 1) % P.length],
              ia = a[1] <= cy,
              ib = b[1] <= cy;
            if (ia) out.push(a);
            if (ia !== ib) {
              const t = (cy - a[1]) / (b[1] - a[1]);
              out.push([a[0] + (b[0] - a[0]) * t, cy, a[2] + (b[2] - a[2]) * t]);
            }
          }
          if (out.length < 3) continue;
          P = out;
        }
        const S = P.map((p) => this.proj(p[0], p[1], p[2]));
        /* 陰影: 4 つの頂点の法線を手前に向け、左上の光との角度で 0.42〜1 倍に暗くする。奥ほど少し暗くする */
        let f = 1;
        if (st.shade) {
          let nx = 0,
            ny = 0,
            nz = 0;
          for (const i of v) {
            nx += VN[i * 3];
            ny += VN[i * 3 + 1];
            nz += VN[i * 3 + 2];
          }
          const l = Math.hypot(nx, ny, nz) || 1;
          /* 奥を向いた面（画素の表示で透けて見える裏側）は、内側から見た向きにする */
          if (this.QZ[q] < 0) {
            nx = -nx;
            ny = -ny;
            nz = -nz;
          }
          const lam = Math.max(0, (nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2]) / l);
          f = (0.42 + 0.58 * lam) * (0.82 + 0.18 * clamp01((dep + 0.75) / 1.5));
        }
        const c = quads[q].rgb,
          css = `rgb(${(c[0] * f) | 0},${(c[1] * f) | 0},${(c[2] * f) | 0})`;
        ctx.beginPath();
        ctx.moveTo(S[0][0], S[0][1]);
        for (let k = 1; k < S.length; k++) ctx.lineTo(S[k][0], S[k][1]);
        ctx.closePath();
        ctx.globalAlpha = face ? 1 : 0.2;
        ctx.fillStyle = css;
        ctx.fill();
        if (face) {
          ctx.lineWidth = 0.9 * D;
          ctx.strokeStyle = css;
          ctx.stroke();
        }
        /* 等高線（高さ 0.1 ごと）。画素の表示では明るい線を奥ほど薄く */
        if (st.shade) {
          ctx.beginPath();
          let any = false;
          for (const lv of LEVELS) {
            const hit: Vec3[] = [];
            for (let k = 0; k < P.length; k++) {
              const a = P[k],
                b = P[(k + 1) % P.length];
              if ((a[1] - lv) * (b[1] - lv) < 0) {
                const t = (lv - a[1]) / (b[1] - a[1]);
                hit.push(this.proj(a[0] + (b[0] - a[0]) * t, lv, a[2] + (b[2] - a[2]) * t));
              }
            }
            if (hit.length >= 2) {
              ctx.moveTo(hit[0][0], hit[0][1]);
              ctx.lineTo(hit[1][0], hit[1][1]);
              any = true;
            }
          }
          if (any) {
            ctx.lineWidth = D;
            ctx.globalAlpha = face ? 1 : 0.5 * fog(dep);
            ctx.strokeStyle = face ? 'rgba(0,0,0,.3)' : 'rgba(235,238,240,.55)';
            ctx.stroke();
          }
        }
        if (face) drawn.push([dep, S.map((p) => [p[0], p[1]])]);
      }
      ctx.globalAlpha = 1;
    }
    if (st.view === 'net') {
      ctx.lineWidth = 1.1 * D;
      ctx.lineCap = 'round';
      for (const s of netSegs) {
        ctx.globalAlpha = fog((SD[s.a] + SD[s.b]) / 2);
        ctx.strokeStyle = s.css;
        ctx.beginPath();
        seg(s.a, s.b);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
    if (st.view !== 'face') {
      for (const s of edgeSegs) {
        ctx.lineWidth = (s.gray ? 1.2 : st.view === 'net' ? 2.4 : 1.6) * D;
        ctx.strokeStyle = s.gray ? 'rgba(200,200,200,.5)' : s.css;
        ctx.globalAlpha = fog((SD[s.a] + SD[s.b]) / 2) * (st.view === 'pix' ? 0.7 : 1);
        ctx.beginPath();
        seg(s.a, s.b);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
    if (st.view === 'pix') {
      const ord: number[] = [],
        m = st.mask,
        cloud = this.cloud;
      for (let k = 0; k < cloud.length; k++) if (!above(NB + k)) ord.push(k);
      ord.sort((a, b) => SD[NB + a] - SD[NB + b]);
      const zr = Math.sqrt(st.zoom),
        r0 = 1.5 * D * zr,
        r1 = 2.3 * D * zr;
      for (const k of ord) {
        const i = NB + k,
          on = !m || m[cloud[k]] === 1;
        ctx.globalAlpha = on ? (m ? 1 : fog(SD[i])) : 0.07;
        const r = m && on ? r1 : r0;
        ctx.fillStyle = this.pixCss[k];
        ctx.fillRect(SX[i] - r, SY[i] - r, 2 * r, 2 * r);
        if (m && on) {
          ctx.globalAlpha = 0.75;
          ctx.lineWidth = 0.7 * D;
          ctx.strokeStyle = '#fff';
          ctx.strokeRect(SX[i] - r, SY[i] - r, 2 * r, 2 * r);
        }
      }
      ctx.globalAlpha = 1;
    }
    if (cutOn && camUp) drawCut();
    const inPoly = (x: number, y: number, P: [number, number][]): boolean => {
      let r = false;
      for (let k = 0, j = P.length - 1; k < P.length; j = k++)
        if (P[k][1] > y !== P[j][1] > y && x < ((P[j][0] - P[k][0]) * (y - P[k][1])) / (P[j][1] - P[k][1]) + P[k][0])
          r = !r;
      return r;
    };
    /* 断面の上から見た切り口に隠れるか */
    const behindCut = (sx: number, sy: number, Y: number): boolean => {
      const c = this.cam;
      if (!cutOn || !camUp || Y > cy - ONCUT || Math.abs(c.sp) < 1e-3) return false;
      const x1 = (sx - c.ox) / c.sc,
        y2 = (c.oy - sy) / c.sc,
        z1 = (cy * c.cp - y2) / c.sp;
      const X = x1 * c.cy - z1 * c.sy,
        Z = x1 * c.sy + z1 * c.cy;
      return !!unplace(st.to, X, -Z, st.cutY);
    };
    const hidden = (sx: number, sy: number, d: number, Y: number): boolean =>
      drawn.some(([dd, P]) => dd > d + 0.02 && inPoly(sx, sy, P)) || behindCut(sx, sy, Y);
    /* 追加した色の位置（断面より上の色は描かない） */
    const mk: { n: number; rgb: Vec3; A: Vec3; P: Vec3; s: Vec3; hid: boolean; tag: [number, number] }[] = [];
    st.cols.forEach((c, n) => {
      const Ap = this.placeAt(st.from, this.midSrc, c.rgb),
        Bp = place(st.to, ...c.rgb),
        P: Vec3 = [0, 0, 0],
        a = toPol(Ap),
        b = toPol(Bp);
      lerpPol(a[0], a[1], a[2], b[0], b[1], b[2], e, P, 0);
      if (cutOn && P[1] > cy + ONCUT) return;
      const sp = this.proj(...P);
      mk.push({ n, rgb: c.rgb, A: Ap, P, s: sp, hid: hidden(sp[0], sp[1], sp[2], P[1]), tag: [0, 0] });
    });
    /* マークとラベルの場所（角の名前はこれをよける） */
    const tg = layTags(
      mk.map((m) => ({ x: m.s[0], y: m.s[1], sel: m.n === st.sel })),
      D,
      W,
      H,
      /* 色相の目盛りの数字もよける */
      [this.zoomBox, this.tipBox].filter((b): b is Box => !!b).concat(guideBoxes),
    );
    const boxes: Box[] = [];
    mk.forEach((m, k) => {
      m.tag = tg[k];
      const r = (m.n === st.sel ? 8 : 6) * D;
      boxes.push(
        [m.s[0] - r - 3 * D, m.s[1] - r - 3 * D, m.s[0] + r + 3 * D, m.s[1] + r + 3 * D],
        [tg[k][0] - 8 * D, tg[k][1] - 9 * D, tg[k][0] + 8 * D, tg[k][1] + 9 * D],
      );
    });
    /* 左上の名前と拡大のボタンには決して重ねない（hard）。マークや他の名前はなるべくよける */
    const fromName = st.from === '__mid' ? (this.midSrc ? this.midSrc.B : st.to) : st.from;
    const ttl = moving ? `${solidName(fromName)}  →  ${solidName(st.to)}` : solidName(st.to);
    ctx.font = `600 ${13 * D}px ${font.mono}`;
    const hard: Box[] = [[0, 0, 12 * D + ctx.measureText(ttl).width + 6 * D, 30 * D]];
    if (this.zoomBox) hard.push(this.zoomBox);
    if (this.tipBox) hard.push(this.tipBox);
    ctx.font = `${11 * D}px ${font.sans}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const o = this.proj(0, 0, 0),
      placed = guideBoxes.slice(),
      ry0 = this.proj(0, -0.5, 0)[1],
      ry1 = this.proj(0, 0.5, 0)[1];
    placed.push([0, Math.min(ry0, ry1) - 22 * D, 42 * D, Math.max(ry0, ry1) + 8 * D]);
    /* 角の名前（面に隠れた角は出さない。白と黒は軸の端なのでいつも出す） */
    for (const c of corners) {
      const i = c.id;
      if (above(i)) continue;
      const axis = c.name === '白' || c.name === '黒';
      let dx = SX[i] - o[0],
        dy = SY[i] - o[1],
        l = Math.hypot(dx, dy) || 1;
      /* 輪郭の上の角は、隣の面の端にかかって隠れたと判定されやすい。外へ 2 px ずらした点で確かめる */
      if (!axis && hidden(SX[i] + (dx / l) * 2 * D, SY[i] + (dy / l) * 2 * D, SD[i], cur[i * 3 + 1])) continue;
      if (c.name === '白') [dx, dy, l] = [0, -1, 1];
      if (c.name === '黒') [dx, dy, l] = [0, 1, 1];
      const w = ctx.measureText(c.name).width + 8 * D;
      /* 外向きに少しずつ離し、だめなら上下左右も試す。どこも重なるときは最初の場所 */
      const cands: [number, number][] = [];
      for (let k = 0; k < 4; k++) cands.push([(dx / l) * (16 + k * 12) * D, (dy / l) * (13 + k * 12) * D]);
      cands.push(
        [0, -20 * D],
        [0, 20 * D],
        [-w / 2 - 12 * D, 0],
        [w / 2 + 12 * D, 0],
        [-w / 2 - 12 * D, -16 * D],
        [-w / 2 - 12 * D, 16 * D],
        [(-dx / l) * 18 * D, (-dy / l) * 16 * D],
        [0, -32 * D],
        [0, 32 * D],
        [-w / 2 - 26 * D, 0],
        [w / 2 + 26 * D, 0],
        [-w / 2 - 22 * D, -24 * D],
        [-w / 2 - 22 * D, 24 * D],
        [(-dx / l) * 30 * D, (-dy / l) * 28 * D],
      );
      let tx = 0,
        ty = 0,
        b: Box | null = null;
      for (const [ox, oy] of cands) {
        const x = SX[i] + ox,
          y = SY[i] + oy,
          bb: Box = [x - w / 2, y - 8 * D, x + w / 2, y + 8 * D];
        if (bb[0] < 0 || bb[2] > W || bb[1] < 0 || bb[3] > H || hitAny(bb, hard)) continue;
        if (!b) [tx, ty, b] = [x, y, bb];
        if (!hitAny(bb, boxes) && !hitAny(bb, placed)) {
          [tx, ty, b] = [x, y, bb];
          break;
        }
      }
      if (!b) continue;
      placed.push(b);
      ctx.fillStyle = 'rgba(27,27,27,.75)';
      ctx.fillRect(b[0], b[1], w, 16 * D);
      ctx.fillStyle = TXT;
      ctx.fillText(c.name, tx, ty);
    }
    /* 奥から手前の順に描き、選んでいる行のマークは最後（いちばん上）に描く */
    mk.sort((a, b) => Number(a.n === st.sel) - Number(b.n === st.sel) || a.s[2] - b.s[2]);
    for (const m of mk) {
      const sel = m.n === st.sel,
        ax = this.proj(0, m.P[1], 0);
      ctx.globalAlpha = m.hid ? 0.5 : 1;
      ctx.setLineDash([3 * D, 3 * D]);
      ctx.lineWidth = D;
      ctx.strokeStyle = sel ? 'rgba(255,255,255,.85)' : 'rgba(255,255,255,.45)';
      ctx.beginPath();
      ctx.moveTo(ax[0], ax[1]);
      ctx.lineTo(m.s[0], m.s[1]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
      if (moving) {
        /* 通り道（色相に沿った弧） */
        ctx.strokeStyle = 'rgba(255,255,255,.35)';
        ctx.beginPath();
        const a = toPol(m.A),
          b = toPol(place(st.to, ...m.rgb)),
          q: Vec3 = [0, 0, 0];
        for (let k = 0; k <= 16; k++) {
          lerpPol(a[0], a[1], a[2], b[0], b[1], b[2], (e * k) / 16, q, 0);
          const p = this.proj(...q);
          if (k) ctx.lineTo(p[0], p[1]);
          else ctx.moveTo(p[0], p[1]);
        }
        ctx.stroke();
      }
      marker(ctx, m.s[0], m.s[1], m.n, m.rgb, sel, D, m.hid, m.tag);
    }
    this.ruler(moving ? e : 1);
    ctx.textAlign = 'left';
    ctx.font = `600 ${13 * D}px ${font.mono}`;
    ctx.fillStyle = TXT;
    ctx.fillText(ttl, 12 * D, 18 * D);
  }

  /** 高さの目盛り（図の左）。灰色の軸の高さに合わせ、今の空間の単位で出す */
  private ruler(e: number): void {
    const ctx = this.ctx,
      D = this.d,
      [u, k] = SPACES[spaceOf(this.st.to)].ruler,
      x = 40 * D;
    const y0 = this.proj(0, -0.5, 0)[1],
      y1 = this.proj(0, 0.5, 0)[1];
    ctx.save();
    ctx.globalAlpha = e < 1 ? e : 1;
    ctx.strokeStyle = 'rgba(214,217,220,.35)';
    ctx.lineWidth = D;
    ctx.beginPath();
    ctx.moveTo(x, y0);
    ctx.lineTo(x, y1);
    ctx.stroke();
    ctx.font = `${TICK * D}px ${font.mono}`;
    ctx.fillStyle = TXT2;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    /* 上や下から見ると軸が縮む。数字が詰まるときは両端だけ、さらに縮めば出さない */
    const len = Math.abs(y1 - y0),
      vs = len >= 4 * 14 * D ? [0, 0.25, 0.5, 0.75, 1] : len >= 30 * D ? [0, 1] : [];
    for (const v of vs) {
      const y = y0 + (y1 - y0) * v;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 5 * D, y);
      ctx.stroke();
      ctx.fillText(k === 100 ? String(v * 100) : String(v), x - 4 * D, y);
    }
    if (vs.length) {
      ctx.textAlign = 'left';
      ctx.fillText(u, x - 4 * D, Math.min(y0, y1) - 14 * D);
    }
    ctx.restore();
  }
}
