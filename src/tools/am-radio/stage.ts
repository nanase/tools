/**
 * 「電波の届き方」の景色。局から受信する人までを横から見た断面に、空と電離層・地上波（破線）と空間波（実線）・
 * 塔と人・距離の目盛り・届く範囲の図を描く。数は setup.ts・coverage.ts・time-line.ts・strength.ts が求める
 */
import { clamp } from '@lib/num/clamp';
import { xorshift32 } from '@lib/num/rng';
import { type Ctx, fitCanvas } from '@lib/radio/canvas';
import { type Coverage, type DistScale, distScale, strengthOf } from './coverage';
import { font, mixColor, type Palette, rgba } from './palette';
import { cFreq, groundAt, groundSpans, MAX_KM, type Setup, type Solved } from './setup';
import { skyHops } from './sky-wave';
import { kmText, kwText } from './text';
import type { SkyState } from './time-line';

const lerp = (a: number, b: number, u: number): number => a + (b - a) * u;

/** 景色の形。高さは 360 km までを空に収め、√ の目盛りで低い D・E 層を広く取る（距離の軸とは別の倍率） */
export interface Geo {
  w: number;
  h: number;
  /** 地面の上端・距離の軸の高さ [px] */
  gy: number;
  ay: number;
  /** 空の高さ [px] */
  H: number;
  mobile: boolean;
  sc: DistScale;
}

/** つまみと絵の名前。l は受信する人、a・b・c は局 */
export type GripId = 'l' | 'a' | 'b' | 'c';
export interface GripAt {
  x: number;
  y: number;
  /** 位置 [km] */
  p: number;
  /** 景色に出ている（切った局は false） */
  on: boolean;
}
/** 絵の上に重ねる、つかめる透明なボタンの場所 */
export interface BodyAt {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface Placed {
  grips: Map<GripId, GripAt>;
  bodies: Map<GripId, BodyAt>;
}

/** 数値の並びの位置。上の高さにある層の名前は、並びと右上のボタンの間にラベルで表示する */
export interface Over {
  bottom: number;
  mid: number;
}

export interface SceneFrame {
  st: Setup;
  r: Solved;
  cov: Coverage;
  sky: SkyState;
  /** 経路ごと・混信の局ごとの、いまの強さの平均からのずれ [dB]（strength.ts の deviations） */
  dev: { paths: readonly number[]; intf: readonly number[] };
  /** 動きの時刻 [s]。動きを減らす設定では 0 */
  t: number;
  /** 稲光が光っている */
  flash: boolean;
  /** 動きを減らす設定 */
  calm: boolean;
  over: Over | null;
  /** 指で押す画面（つまみの間を広げる） */
  coarse: boolean;
}

/** 町と木の並びの数。位置・大きさ・色・窓の明かりを決まった乱数で 1 度だけ決める */
const DECO_N = 60;
interface Deco {
  p: number;
  town: boolean;
  u: number[];
  win: number[];
}
/* 1 つにつき同じ数の乱数を使うので、時刻や条件で並びがずれない */
const DECO: readonly Deco[] = (() => {
  const r = xorshift32(31),
    out: Deco[] = [];
  for (let i = 0; i < DECO_N; i++)
    out.push({
      p: 2 + MAX_KM * r() ** 2.2,
      town: r() < 0.14,
      u: [r(), r(), r(), r()],
      win: [r(), r(), r(), r(), r(), r(), r(), r()],
    });
  return out;
})();

/* 線の種類の決まり（ページ全体で同じ）: 地上波は破線、空間波は実線。色は局ごと（A 局は青、混信の局は橙） */
const DASH_GROUND = [9, 5];
/** 反射の点の高さ [km] */
const REFLECT_KM = 100;
/** つまみを並べる間 [px]。指の画面は広げる */
const GRIP_GAP = 27,
  GRIP_GAP_COARSE = 32;
/** 景色の空いた所の距離の数を出す、A 局と人の間の幅の下限 [px] */
const KM_LABEL_MIN = 96;

export class Stage {
  g!: Geo;
  private stars: [number, number, number, number][] = [];

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.layout();
  }

  /** 置いた大きさに合わせ、形を決め直す。大きさが変わったら true */
  layout(): boolean {
    const { w, h } = fitCanvas(this.canvas);
    if (this.g && this.g.w === w && this.g.h === h) return false;
    const mobile = w < 560,
      x0 = mobile ? 50 : 64,
      x1 = w - (mobile ? 18 : 30),
      gy = h - 62,
      top = mobile ? 10 : 16;
    this.g = { w, h, gy, ay: h - 44, H: gy - top, mobile, sc: distScale(x0, x1) };
    const r = xorshift32(77),
      n = mobile ? 40 : 90;
    this.stars = [];
    for (let i = 0; i < n; i++) this.stars.push([r() * w, r() * (gy - 40), 0.5 + r() * 1.1, r() * 6.28]);
    return true;
  }

  /** 高さ [km] → 縦の位置 [px] */
  private Y(alt: number): number {
    return this.g.gy - this.g.H * Math.sqrt(clamp(alt, 0, 400) / 360);
  }

  draw(f: SceneFrame, pal: Palette): Placed {
    const { q, w } = fitCanvas(this.canvas),
      { g } = this,
      { st, r, sky } = f,
      X = g.sc.X,
      A = r.info,
      dark = pal.dark,
      blue = dark ? pal.ch2 : mixColor(pal.ch2, pal.vfCh2, 1 - sky.dayF),
      orange = dark ? pal.accent : mixColor(pal.accent, pal.vfAccent, 1 - sky.dayF),
      qOf = (E: number) => strengthOf(E, r.nEff);

    /* 空 */
    const top = mixColor(pal.nightTop, pal.dayTop, sky.dayF),
      bot = mixColor(mixColor(pal.nightBottom, pal.dayBottom, sky.dayF), pal.dusk, sky.tw * 0.6),
      gr = q.createLinearGradient(0, 0, 0, g.gy);
    gr.addColorStop(0, top);
    gr.addColorStop(1, bot);
    q.fillStyle = gr;
    q.fillRect(0, 0, w, g.gy + 1);
    if (sky.dayF < 0.9) {
      q.fillStyle = pal.star;
      for (const [sx, sy, sr, ph] of this.stars) {
        q.globalAlpha = (1 - sky.dayF) * (0.35 + 0.35 * Math.sin(ph + f.t * 0.8));
        q.fillRect(sx, sy, sr, sr);
      }
      q.globalAlpha = 1;
    }
    this.sun(q, sky, top);
    this.layers(q, f, pal);

    /* 高さの目盛り（右端） */
    q.font = font(pal.mono, 10, 500);
    q.textAlign = 'right';
    q.textBaseline = 'middle';
    q.fillStyle = rgba(sky.dayF < 0.5 ? pal.white : pal.mark, 0.45);
    for (const a of [100, 200, 300]) {
      const yy = this.Y(a);
      if (yy < 60 && !g.mobile) continue;
      q.fillRect(w - 6, yy, 6, 1);
      q.fillText(`${a} km`, w - 9, yy);
    }

    if (st.storm) this.storm(q, f, pal);

    /* 空間波（自局は青、混信の局は橙） */
    const stations: { k: GripId; p: number; d: number; Es: number; col: string }[] = [
      { k: 'a', p: st.pa, d: st.d, Es: A.Es, col: blue },
    ];
    if (st.b.on) stations.push({ k: 'b', p: st.b.p, d: st.b.d, Es: A.intf[0].Es, col: orange });
    if (st.c.on) stations.push({ k: 'c', p: st.c.p, d: st.c.d, Es: A.intf[1].Es, col: orange });
    /* A 局の空間波の名前は、いちばん強い経路の反射の点の下に添える。どれも弱い（昼に D 層が吸う）ときは、
       1 回反射の折り返しの右に添える */
    let skyTag: [number, number] | null = null,
      skyBest = 0.06,
      skyWeak: [number, number] | null = null;
    for (const s of stations)
      skyHops(s.d).forEach((hp, j) => {
        const pts = this.rayPoints(s.p, st.pl, hp.hops, g.gy - 30),
          e = s.Es + hp.db + (s.k === 'a' ? (f.dev.paths[j + 1] ?? 0) : (f.dev.intf[s.k === 'b' ? 0 : 1] ?? 0));
        this.ray(q, pts, e, r.Lt, s.col, f.t, hp.hops, qOf);
        if (s.k === 'a' && qOf(e) > skyBest) {
          skyBest = qOf(e);
          skyTag = pts[1];
        }
        if (s.k === 'a' && !j) skyWeak = pts[1];
      });

    this.land(q, st, sky, pal);

    /* 地上波。縁取りの色は配色ではなく空の明るさで決める（明るい配色でも夜の空は暗い） */
    const nightSky = dark || sky.dayF < 0.5,
      gTag = this.groundLine(q, f.cov.gwA, blue, f.t, 0, nightSky, qOf);
    if (st.c.on) this.groundLine(q, f.cov.gwC, orange, f.t, 1, nightSky, qOf);
    if (st.b.on) this.groundLine(q, f.cov.gwB, orange, f.t, st.c.on ? 2 : 1, nightSky, qOf);

    /* 受信する人と建物。ラベルと線の名前を建物の上に描くため、先に描く */
    const lx0 = X(st.pl);
    this.person(q, f, pal, lx0);

    /* 局の塔とラベル。混信の局のラベルには周波数と電力を入れる */
    const tags: { x: number; y: number; col: string; ink: string; text: string }[] = [];
    for (const s of stations) {
      const x = X(s.p),
        hgt = s.k === 'a' ? 34 : 28;
      this.tower(q, x, s.col, hgt);
      const kHz = s.k === 'c' ? cFreq(st) : st.f,
        pkW = s.k === 'a' ? st.pkW : s.k === 'b' ? st.b.pkW : st.c.pkW;
      tags.push({
        x,
        y: g.gy - hgt - 14,
        col: s.col,
        ink: s.k === 'a' ? pal.ch2 : pal.accent,
        text: `${s.k.toUpperCase()} 局 ${kHz} kHz・${kwText(pkW)}`,
      });
    }
    tags.sort((a, b) => a.x - b.x);
    let lastR = -1e9,
      lift = 0;
    for (const tg of tags) {
      q.font = font(pal.sans, 11);
      const wdt = q.measureText(tg.text).width + 12;
      lift = tg.x - wdt / 2 < lastR + 4 ? lift + 21 : 0;
      const p = this.pill(q, tg.x, tg.y - lift, tg.text, tg.col, pal, { align: 'center', maxX: w, ink: tg.ink });
      lastR = p.x + p.w;
    }
    /* 線のそばに名前を添える（地上波は破線の上、空間波は反射の点の下）。ラベルの中にも線の見本を描く */
    if (gTag) this.lineTag(q, gTag[0], gTag[1] - 16, '地上波', true, blue, pal, [lx0 - 14, lx0 + 14, X(st.pa)]);
    const tagAt = skyTag as [number, number] | null,
      weakAt = skyWeak as [number, number] | null;
    if (tagAt) this.lineTag(q, tagAt[0], tagAt[1] + 18, '空間波', false, blue, pal);
    else if (weakAt) this.lineTag(q, weakAt[0] + 52, weakAt[1] + 6, '空間波', false, blue, pal);

    this.axis(q, st, pal);
    this.coverRows(q, f, pal, blue, qOf, lx0);
    return this.grips(q, f, pal, lx0);
  }

  /** 太陽か月（右上。高さは太陽の高さの目安） */
  private sun(q: Ctx, sky: SkyState, top: string): void {
    const { g } = this,
      sx = g.w - (g.mobile ? 92 : 120),
      sy = lerp(g.gy - 20, g.mobile ? 30 : 74, clamp(Math.abs(sky.el), 0, 1));
    if (sky.el > -0.05) {
      const sg = q.createRadialGradient(sx, sy, 4, sx, sy, 26);
      sg.addColorStop(0, rgba('#ffd27a', 0.5));
      sg.addColorStop(1, rgba('#ffd27a', 0));
      q.fillStyle = sg;
      q.fillRect(sx - 26, sy - 26, 52, 52);
      q.fillStyle = mixColor('#ff9d4a', '#ffd970', sky.el * 3);
      q.globalAlpha = clamp((sky.el + 0.05) * 8, 0, 1);
      q.beginPath();
      q.arc(sx, sy, 9, 0, 6.3);
      q.fill();
    } else {
      q.fillStyle = '#e9edf2';
      q.globalAlpha = clamp(-sky.el * 5, 0, 0.9);
      q.beginPath();
      q.arc(sx, sy, 7, 0, 6.3);
      q.fill();
      q.fillStyle = top;
      q.beginPath();
      q.arc(sx + 3.5, sy - 2, 6.5, 0, 6.3);
      q.fill();
    }
    q.globalAlpha = 1;
  }

  /** 電離層。D 層は昼の吸収（時刻の損失 Lt）、E・F 層は昼に濃く、夜は F 層が上がって 1 つになる */
  private layers(q: Ctx, f: SceneFrame, pal: Palette): void {
    const { sky } = f,
      { w } = this.g,
      lx = 8,
      layer = (a0: number, a1: number, col: string, dens: number, label: string) => {
        if (dens <= 0.02) return;
        const y0 = this.Y(a1),
          y1 = this.Y(a0),
          gg = q.createLinearGradient(0, y0, 0, y1);
        gg.addColorStop(0, rgba(col, 0));
        gg.addColorStop(0.5, rgba(col, 0.42 * dens));
        gg.addColorStop(1, rgba(col, 0));
        q.fillStyle = gg;
        q.fillRect(0, y0, w, y1 - y0);
        q.strokeStyle = rgba(col, 0.25 * dens);
        q.lineWidth = 1;
        q.beginPath();
        for (let x = 0; x <= w; x += 6) {
          const yy = (y0 + y1) / 2 + Math.sin(x / 47 + f.t * 0.15 + a0) * (y1 - y0) * 0.18;
          if (x) q.lineTo(x, yy);
          else q.moveTo(x, yy);
        }
        q.stroke();
        if (!label || dens <= 0.15) return;
        const ym = (y0 + y1) / 2;
        /* 上の数値の並びの高さにある層は、並びの続きに読めないよう、並びと右上のボタンの間に小さなラベルで表示する */
        if (f.over && ym < f.over.bottom) {
          this.pill(q, f.over.mid, ym, label, rgba(col, 0.9), pal, {
            align: 'center',
            font: font(pal.sans, 10.5, 700),
            ink: pal.ink,
          });
          return;
        }
        q.font = font(pal.sans, 10.5, 700);
        q.textBaseline = 'middle';
        q.textAlign = 'left';
        q.fillStyle = rgba(sky.dayF > 0.5 ? pal.mark : pal.white, 0.4 + 0.5 * dens);
        q.fillText(label, lx, ym);
      };
    layer(55, 92, pal.layerD, sky.D, 'D 層');
    layer(95, 130, pal.layerE, sky.E, 'E 層');
    if (sky.dayF > 0.05) {
      layer(160, 215, pal.layerF, 0.75 * sky.dayF, 'F1 層');
      layer(240, 340, pal.layerF, 0.55 + 0.35 * sky.dayF, 'F2 層');
    }
    if (sky.dayF < 0.95) layer(250, 345, pal.layerF, 0.75 * (1 - sky.dayF), sky.dayF < 0.5 ? 'F 層' : '');
  }

  /**
   * 雷雲と稲光。光るのは稲光の線とそのすぐ周りだけで、空や景色は光らせない。稲光は光る瞬間だけ描く
   * （動きを減らす設定でも光る間だけ描くが、細い線 1 本で、にじみも明るさの変化も付けない）
   */
  private storm(q: Ctx, f: SceneFrame, pal: Palette): void {
    const { g } = this,
      cx = clamp(g.sc.X(f.st.stormP), 52, g.w - 52),
      cy = g.gy - 66;
    q.fillStyle = pal.cloud;
    for (const [dx, dy, r] of [
      [-30, 6, 15],
      [-12, -8, 21],
      [12, -4, 19],
      [32, 6, 14],
      [0, 10, 17],
    ]) {
      q.beginPath();
      q.arc(cx + dx, cy + dy, r, 0, 6.3);
      q.fill();
    }
    if (!f.flash) return;
    const bolt = () => {
      q.beginPath();
      q.moveTo(cx + 2, cy + 24);
      q.lineTo(cx - 6, cy + 40);
      q.lineTo(cx + 3, cy + 41);
      q.lineTo(cx - 8, g.gy - 2);
      q.stroke();
    };
    q.save();
    q.lineJoin = 'round';
    q.lineCap = 'round';
    if (f.calm) {
      /* 明るい配色では空に溶けないよう濃い黄色 */
      q.strokeStyle = pal.dark ? pal.bolt : pal.glow;
      q.lineWidth = 1.4;
      bolt();
    } else {
      q.strokeStyle = rgba(pal.glow, 0.3);
      q.lineWidth = 10;
      bolt();
      q.strokeStyle = rgba(pal.glow, 0.65);
      q.lineWidth = 5;
      bolt();
      q.strokeStyle = pal.bolt;
      q.lineWidth = 2;
      bolt();
    }
    q.restore();
  }

  /** 経路（局 ps → 反射 → 地面 → 反射 → 受信する人 pl）の点。hops は 1 か 2。反射の点は位置 [km] の中点に置く */
  private rayPoints(ps: number, pl: number, hops: number, top: number): [number, number][] {
    const { sc, gy } = this.g,
      at = (u: number) => sc.X(ps + (pl - ps) * u),
      pts: [number, number][] = [[sc.X(ps), top]];
    for (let j = 0; j < hops; j++) {
      pts.push([at((2 * j + 1) / (2 * hops)), this.Y(REFLECT_KM)]);
      if (j < hops - 1) pts.push([at((j + 1) / hops), gy - 2]);
    }
    pts.push([sc.X(pl) + 5, gy - 14]);
    return pts;
  }

  /** 空間波を 1 本描く。D 層（60〜90 km）を通るたびに、昼の吸収（Lt を通る回数で割った分）が減っていく */
  private ray(
    q: Ctx,
    pts: [number, number][],
    eHere: number,
    Lt: number,
    col: string,
    t: number,
    hops: number,
    qOf: (E: number) => number,
  ): void {
    const per = Lt / (2 * hops),
      yD0 = this.Y(60),
      yD1 = this.Y(90),
      launch = eHere + Lt,
      vis: [number, number, number, number][] = [];
    let loss = 0;
    for (let k = 0; k < pts.length - 1; k++) {
      const [ax, ay] = pts[k],
        [bx, by] = pts[k + 1],
        n = 22;
      for (let i = 0; i < n; i++) {
        const u0 = i / n,
          u1 = (i + 1) / n,
          xa = lerp(ax, bx, u0),
          ya = lerp(ay, by, u0),
          xb = lerp(ax, bx, u1),
          yb = lerp(ay, by, u1);
        /* この小片が D 層の中を進んだ割合 */
        const inA = clamp((yD0 - ya) / (yD0 - yD1), 0, 1),
          inB = clamp((yD0 - yb) / (yD0 - yD1), 0, 1);
        loss += Math.abs(inB - inA) * per;
        const qv = qOf(launch - loss);
        if (qv <= 0.01) continue;
        /* 弱くても実線と読めるよう、濃さと太さに下限を付ける（進む向きの点だけが残って点線に見えないように） */
        q.strokeStyle = rgba(col, 0.42 + 0.5 * qv);
        q.lineWidth = 1.3 + 2.1 * qv;
        q.setLineDash([]);
        q.beginPath();
        q.moveTo(xa, ya);
        q.lineTo(xb, yb);
        q.stroke();
        vis.push([xa, ya, xb, yb]);
      }
    }
    /* 進む向きの点線（動きを減らす設定では止める）。点は実線が見えている小片の上だけに描く */
    const qe = qOf(eHere);
    if (qe <= 0.02) return;
    q.save();
    q.strokeStyle = rgba(col, 0.35 + 0.6 * qe);
    q.lineWidth = 1.2 + 2 * qe;
    q.setLineDash([2, 12]);
    q.lineDashOffset = -t * 40;
    q.lineCap = 'round';
    q.beginPath();
    let px: number | null = null,
      py: number | null = null;
    for (const [xa, ya, xb, yb] of vis) {
      if (px !== xa || py !== ya) q.moveTo(xa, ya);
      q.lineTo(xb, yb);
      px = xb;
      py = yb;
    }
    q.stroke();
    q.restore();
  }

  /** 地面（区間ごとの大地）と、町と木（飾り） */
  private land(q: Ctx, st: Setup, sky: SkyState, pal: Palette): void {
    const { g } = this,
      { w, h } = g,
      X = g.sc.X,
      colors: Record<string, string> = { land: pal.land, wet: pal.wet, dry: pal.dry, city: pal.city, sea: pal.sea };
    for (const [a, b, k] of groundSpans(st)) {
      const xa = a > 0 ? X(a) : 0,
        xb = b >= MAX_KM ? w : X(b);
      q.fillStyle = colors[k] ?? pal.land;
      q.fillRect(xa, g.gy, xb - xa + 1, 12);
      if (k !== 'sea') continue;
      q.fillStyle = pal.sea2;
      for (let x = xa + 4; x < xb - 4; x += 14) q.fillRect(x, g.gy + 3 + ((x / 14) % 2) * 3, 6, 1.2);
    }
    q.fillStyle = pal.soil;
    q.fillRect(0, g.gy + 12, w, g.ay - g.gy - 12);
    q.fillStyle = pal.soil2;
    q.fillRect(0, g.ay - 2, w, h - g.ay + 2);
    /* 並びは DECO に決めてあり、時刻でも人の位置でも変わらない。海には置かず、人が木造や鉄筋の建物の中にいるときだけ、
       その建物の下を空ける */
    const lxP = X(st.pl),
      under = st.wall === 'wood' ? 28 : st.wall === 'rc' || st.wall === 'rcDeep' ? 31 : 0;
    for (let i = 0; i < (g.mobile ? 26 : DECO.length); i++) {
      const it = DECO[i],
        x = X(it.p),
        kind = groundAt(st, it.p);
      if (kind === 'sea' || (under && x > lxP - under - 12 && x < lxP + under)) continue;
      if (kind === 'city' || it.town) {
        const bw = 5 + it.u[0] * 7,
          bh = 6 + it.u[1] * (kind === 'city' ? 22 : 9);
        q.fillStyle = it.u[2] > 0.5 ? pal.building : pal.building2;
        q.fillRect(x, g.gy - bh, bw, bh);
        /* 夜の窓の明かり。灯る窓は決めてあり、明るさだけが時刻で変わる */
        if (sky.dayF < 0.5) {
          q.fillStyle = pal.window;
          q.globalAlpha = 0.8 * (1 - sky.dayF);
          let k = 0;
          for (let yy = g.gy - bh + 3; yy < g.gy - 3; yy += 4, k++)
            if (it.win[k % it.win.length] > 0.45) q.fillRect(x + 1.5, yy, 1.6, 1.6);
          q.globalAlpha = 1;
        }
      } else {
        q.fillStyle = pal.tree;
        const s = 3 + it.u[3] * 3;
        q.beginPath();
        q.moveTo(x - s, g.gy);
        q.lineTo(x, g.gy - s * 2.6);
        q.lineTo(x + s, g.gy);
        q.fill();
      }
    }
  }

  /**
   * 地上波を 1 本描く。地面から少し浮かせ、局から人へ向かって流れる破線にする。縁取りで地面・木・家から切り離す。
   * 見えている部分の中央 [x, y] を返す（名前のラベルを添えるため）
   */
  private groundLine(
    q: Ctx,
    pts: [number, number][],
    col: string,
    t: number,
    lane: number,
    nightSky: boolean,
    qOf: (E: number) => number,
  ): [number, number] | null {
    const yl = this.g.gy - 9 - lane * 6;
    if (pts.length < 2) return null;
    let cum = 0,
      x0: number | null = null,
      x1 = 0;
    const edge = nightSky ? 'rgb(0 0 0 / .55)' : 'rgb(255 255 255 / .7)';
    q.save();
    q.setLineDash(DASH_GROUND);
    q.lineCap = 'butt';
    for (let i = 0; i < pts.length - 1; i++) {
      const [xa] = pts[i],
        [xb] = pts[i + 1],
        len = Math.abs(xb - xa),
        qv = qOf(pts[i][1]);
      if (qv > 0.01) {
        const lw = 2.2 + 3 * qv;
        q.lineDashOffset = cum - t * 30;
        q.strokeStyle = edge;
        q.lineWidth = lw + 3;
        q.beginPath();
        q.moveTo(xa, yl);
        q.lineTo(xb, yl);
        q.stroke();
        q.strokeStyle = rgba(col, 0.55 + 0.45 * qv);
        q.lineWidth = lw;
        q.beginPath();
        q.moveTo(xa, yl);
        q.lineTo(xb, yl);
        q.stroke();
        if (x0 === null) x0 = xa;
        x1 = xb;
      }
      cum += len;
    }
    q.restore();
    return x0 === null || Math.abs(x1 - x0) < 30 ? null : [(x0 + x1) / 2, yl];
  }

  private tower(q: Ctx, x: number, col: string, hgt: number): void {
    const y = this.g.gy;
    q.strokeStyle = col;
    q.lineWidth = 1.4;
    q.beginPath();
    q.moveTo(x - 5, y);
    q.lineTo(x, y - hgt);
    q.lineTo(x + 5, y);
    q.moveTo(x - 3.3, y - hgt * 0.35);
    q.lineTo(x + 3.3, y - hgt * 0.35);
    q.moveTo(x - 1.8, y - hgt * 0.65);
    q.lineTo(x + 1.8, y - hgt * 0.65);
    q.stroke();
    q.fillStyle = col;
    q.beginPath();
    q.arc(x, y - hgt, 2.2, 0, 6.3);
    q.fill();
  }

  /** ラベル。背景色の角丸に字を書き、置いた場所 [左端, 幅] を返す */
  private pill(
    q: Ctx,
    x: number,
    y: number,
    text: string,
    col: string,
    pal: Palette,
    o: { align?: 'center' | 'right'; maxX?: number; ink?: string; font?: string } = {},
  ): { x: number; w: number } {
    q.font = o.font ?? font(pal.sans, 11);
    const pw = q.measureText(text).width + 12,
      ph = 18;
    let px = o.align === 'right' ? x - pw : o.align === 'center' ? x - pw / 2 : x;
    px = clamp(px, 2, (o.maxX ?? 1e9) - pw - 2);
    q.fillStyle = pal.hud;
    q.strokeStyle = col;
    q.lineWidth = 1;
    q.beginPath();
    q.roundRect(px, y - ph / 2, pw, ph, 5);
    q.fill();
    q.stroke();
    q.fillStyle = o.ink ?? col;
    q.textBaseline = 'middle';
    q.textAlign = 'left';
    q.fillText(text, px + 6, y + 0.5);
    return { x: px, w: pw };
  }

  /**
   * 線に添える名前のラベル。ラベルの中にも線の見本を描く。avoid は [避ける左端, 右端, 局の位置]。受信する人の形とつまみに
   * 掛かるときは、局の側の隙間か人の向こう側へ寄せる
   */
  private lineTag(
    q: Ctx,
    x: number,
    y: number,
    text: string,
    dash: boolean,
    blue: string,
    pal: Palette,
    avoid?: [number, number, number],
  ): void {
    const { w } = this.g;
    q.font = font(pal.sans, 10.5, 700);
    const pw = q.measureText(text).width + 34;
    let px = clamp(x - pw / 2, 2, w - pw - 2);
    if (avoid) {
      const [z0, z1, sx] = avoid,
        hit = (a: number) => a < z1 && a + pw > z0,
        side = sx < z0 ? -1 : 1;
      if (hit(px)) {
        const near = side < 0 ? z0 - pw - 2 : z1 + 2,
          far = side < 0 ? z1 + 2 : z0 - pw - 2;
        /* 局の側の隙間は、塔に掛からないときだけ使う */
        if (side < 0 ? near >= Math.max(2, sx + 6) : near + pw <= Math.min(w - 2, sx - 6)) px = near;
        else if (far >= 2 && far + pw <= w - 2) px = far;
      }
    }
    q.fillStyle = pal.hud;
    q.strokeStyle = blue;
    q.lineWidth = 1;
    q.beginPath();
    q.roundRect(px, y - 9, pw, 18, 5);
    q.fill();
    q.stroke();
    q.save();
    q.strokeStyle = blue;
    q.lineWidth = 2.5;
    q.setLineDash(dash ? [5, 3] : []);
    q.beginPath();
    q.moveTo(px + 6, y);
    q.lineTo(px + 24, y);
    q.stroke();
    q.restore();
    q.fillStyle = pal.ch2;
    q.textAlign = 'left';
    q.textBaseline = 'middle';
    q.fillText(text, px + 28, y + 0.5);
  }

  /** 受信する人と建物・家電 */
  private person(q: Ctx, f: SceneFrame, pal: Palette, lx0: number): void {
    const { st, sky } = f,
      { gy } = this.g;
    if (st.wall === 'wood') {
      q.fillStyle = rgba(pal.building2, 0.9);
      q.fillRect(lx0 - 22, gy - 26, 44, 26);
      q.fillStyle = pal.building;
      q.beginPath();
      q.moveTo(lx0 - 27, gy - 26);
      q.lineTo(lx0, gy - 42);
      q.lineTo(lx0 + 27, gy - 26);
      q.fill();
    }
    if (st.wall === 'rc' || st.wall === 'rcDeep') {
      q.fillStyle = pal.building;
      q.fillRect(lx0 - 30, gy - 70, 60, 70);
      q.fillStyle = sky.dayF < 0.5 ? rgba(pal.window, 0.75) : rgba(pal.building2, 1);
      for (let yy = gy - 64; yy < gy - 10; yy += 12)
        for (let xx = lx0 - 24; xx < lx0 + 24; xx += 12) q.fillRect(xx, yy, 6, 6);
      q.fillStyle = rgba(pal.building2, st.wall === 'rcDeep' ? 1 : 0.6);
      q.fillRect(lx0 - 12, gy - 26, 24, 26);
    }
    const pc = st.wall === 'out' ? pal.person : pal.ink,
      px = lx0 - 4,
      py = gy;
    q.strokeStyle = pc;
    q.fillStyle = pc;
    q.lineWidth = 1.6;
    q.beginPath();
    q.arc(px, py - 19, 3, 0, 6.3);
    q.fill();
    q.beginPath();
    q.moveTo(px, py - 16);
    q.lineTo(px, py - 7);
    q.lineTo(px - 3, py);
    q.moveTo(px, py - 7);
    q.lineTo(px + 3, py);
    q.moveTo(px, py - 13);
    q.lineTo(px + 6, py - 14);
    q.stroke();
    q.fillStyle = pal.ch1;
    q.fillRect(px + 6, py - 18, 7, 9);
    if (!st.buzz) return;
    const bx = lx0 + 16,
      by = gy - 6;
    q.fillStyle = pal.building2;
    q.fillRect(bx - 4, by - 4, 9, 10);
    q.strokeStyle = rgba(pal.mark, 0.7);
    q.lineWidth = 1;
    q.beginPath();
    for (let i = 0; i < 3; i++) {
      const yy = by - 10 - i * 5,
        ph = f.calm ? 0 : Math.sin(f.t * 30 + i) * 1.5;
      q.moveTo(bx - 6, yy);
      for (let k = 0; k <= 6; k++) q.lineTo(bx - 6 + k * 2.2, yy + (k % 2 ? -2 : 2) + ph);
    }
    q.stroke();
  }

  /** 位置の軸（景色の左端からの km。ln(1 + 位置/10) の目盛り） */
  private axis(q: Ctx, _st: Setup, pal: Palette): void {
    const { g } = this,
      { sc } = g;
    q.fillStyle = rgba(pal.mark, 0.25);
    q.fillRect(sc.x0, g.ay, sc.x1 - sc.x0, 1);
    q.font = font(pal.mono, 10, 500);
    q.textBaseline = 'alphabetic';
    q.fillStyle = pal.ink2;
    /* 1000 と 1500 の間が狭い幅（768 px など）では 1000 を省く */
    const ticks = g.mobile
      ? [10, 30, 100, 300, 1500]
      : [5, 10, 25, 50, 100, 200, 300, 500, 750, 1000, 1500].filter((d) => d !== 1000 || sc.X(1500) - sc.X(1000) >= 70);
    for (const d of ticks) {
      const x = sc.X(d);
      q.fillRect(x, g.ay - 3, 1, 6);
      q.textAlign = d === 1500 ? 'right' : 'center';
      q.fillText(d === 1500 ? '1500 km' : String(d), d === 1500 ? x + 2 : x, g.ay + 14);
    }
    q.textAlign = 'center';
    q.fillText('0', sc.x0, g.ay + 14);
  }

  /** 届く範囲の図（人がその位置にいたら、A 局がどれだけ強いか）と、人のいる位置のマーク */
  private coverRows(q: Ctx, f: SceneFrame, pal: Palette, blue: string, qOf: (E: number) => number, lx0: number): void {
    const { g } = this,
      { h } = g,
      { cov } = f;
    q.font = font(pal.sans, 10, 500);
    q.textAlign = 'right';
    q.textBaseline = 'middle';
    q.fillStyle = pal.ink2;
    const rows: [Float32Array, number, string][] = [
      [cov.g, h - 21, '地上波'],
      [cov.s, h - 10, '空間波'],
    ];
    for (const [arr, yy, lab] of rows) {
      q.fillText(lab, g.sc.x0 - 6, yy);
      for (let i = 0; i < arr.length - 1; i++) {
        /* 地上波は破線に読めるよう、3 つおきに空ける */
        if (lab === '地上波' && i % 3 === 2) continue;
        const qv = qOf(arr[i]);
        q.fillStyle = qv > 0 ? rgba(blue, 0.12 + 0.88 * qv) : rgba(pal.mark, 0.06);
        q.fillRect(g.sc.x0 + i * cov.step, yy - 3, cov.step, 6);
      }
      q.fillStyle = pal.ink2;
    }
    q.fillStyle = pal.ink;
    q.beginPath();
    q.moveTo(lx0 - 4, h - 29);
    q.lineTo(lx0 + 4, h - 29);
    q.lineTo(lx0, h - 25);
    q.fill();
  }

  /**
   * つまみの位置。FM（stage.ts の grips）と同じく溝の上に横 1 列に並べ、重なるときは左右へ間をあけてずらす。絵の上には
   * 上げない。A 局と人の間に線を引き、間が広ければ真ん中に距離を書く
   */
  private grips(q: Ctx, f: SceneFrame, pal: Palette, lx0: number): Placed {
    const { st } = f,
      { g } = this,
      X = g.sc.X,
      yr = g.gy + 6,
      gap = f.coarse ? GRIP_GAP_COARSE : GRIP_GAP,
      all: { k: GripId; p: number; on: boolean; ox: number; x: number }[] = (
        [
          ['l', st.pl, true],
          ['a', st.pa, true],
          ['b', st.b.p, st.b.on],
          ['c', st.c.p, st.c.on],
        ] as const
      ).map(([k, p, on]) => ({ k, p, on, ox: X(p), x: X(p) })),
      row = all.filter((x) => x.on).sort((a, b) => a.x - b.x || (a.k === 'l' ? 1 : -1));
    for (let i = 0; i < row.length; i++) row[i].x = Math.max(row[i].x, i ? row[i - 1].x + gap : 13);
    for (let i = row.length - 1; i >= 0; i--)
      row[i].x = Math.min(row[i].x, i < row.length - 1 ? row[i + 1].x - gap : g.w - 13);
    const xa = X(st.pa);
    q.strokeStyle = rgba(pal.ink, 0.55);
    q.lineWidth = 2;
    q.lineCap = 'round';
    q.beginPath();
    q.moveTo(xa, yr);
    q.lineTo(lx0, yr);
    q.stroke();
    q.lineCap = 'butt';
    /* ずらしたつまみは、絵の足もとと点線でつなぐ */
    q.strokeStyle = rgba(pal.ink, 0.6);
    q.lineWidth = 1;
    q.setLineDash([2, 3]);
    q.beginPath();
    for (const it of row)
      if (Math.abs(it.x - it.ox) > 0.5) {
        q.moveTo(it.ox, g.gy - 2);
        q.lineTo(it.ox, g.gy + 1);
        q.lineTo(it.x, yr);
      }
    q.stroke();
    q.setLineDash([]);
    if (Math.abs(lx0 - xa) > KM_LABEL_MIN) {
      const text = kmText(st.d),
        mid = (xa + lx0) / 2;
      q.font = font(pal.mono, 11, 700);
      const tw = q.measureText(text).width + 12;
      q.fillStyle = groundAt(st, g.sc.Dof(mid)) === 'sea' ? pal.sea : pal.soil;
      q.fillRect(mid - tw / 2, yr - 8, tw, 16);
      q.fillStyle = pal.ink;
      q.textAlign = 'center';
      q.textBaseline = 'middle';
      q.fillText(text, mid, yr + 0.5);
    }
    const grips = new Map<GripId, GripAt>(all.map((it) => [it.k, { x: it.x, y: yr, p: it.p, on: it.on }]));
    const bodies = new Map<GripId, BodyAt>([
      ['l', { x: lx0 + 2 - 13, y: g.gy - 24, w: 26, h: 24 }],
      ['a', { x: xa - 10, y: g.gy - 36, w: 20, h: 36 }],
    ]);
    if (st.b.on) bodies.set('b', { x: X(st.b.p) - 10, y: g.gy - 30, w: 20, h: 30 });
    if (st.c.on) bodies.set('c', { x: X(st.c.p) - 10, y: g.gy - 30, w: 20, h: 30 });
    return { grips, bodies };
  }
}
