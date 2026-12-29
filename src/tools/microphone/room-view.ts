/** 「音の位置」の立体図: マイクを中心に、声を出す頭とスピーカ、床に指向性の形と距離の目盛りを描く */
import { RM } from '@lib/ui/motion';
import type { Pose } from '@lib/ui/turn';
import { identity, type M4, multiply, type V3 } from './matrix';
import { FLIP } from './mic-view';
import { condenser } from './mics/condenser';
import type { Item } from './paint';
import type { Pattern } from './pickup';
import { disc, FLOOR, person, ring, speaker, spin } from './room-parts';
import type { Pad, Stage } from './stage';

/** 置き場所。マイクの膜が原点で、正面は −x の向き。r は距離 [mm]、a は正面からの角 [rad] */
export interface Spot {
  r: number;
  a: number;
}
export const posOf = ({ r, a }: Spot): [number, number] => [-r * Math.cos(a), r * Math.sin(a)];
/** 広がる音の輪: 口なら 0、スピーカなら 1。出た時刻 [s] と濃さ */
export interface Puff {
  who: 0 | 1;
  t: number;
  k: number;
}
export interface Look {
  man: Spot;
  /** スピーカ。鳴らしていなければ null */
  box: Spot | null;
  pat: Pattern;
  pose: Pose;
  puffs: readonly Puff[];
  /** 頭かスピーカをつかんでいるか。つかんでいる間は視点を動かさない */
  held: boolean;
  /** 頭の上に書く音の名前 */
  said: string;
}

const FOV = 0.5,
  /** 距離の目盛り [mm] */
  RINGS = [100, 300, 1000, 2000],
  /** 指向性の形の大きさ [mm] */
  LOBE = 420,
  VOICE: V3 = [0.95, 0.72, 0.16],
  NOISE: V3 = [0.2, 0.6, 0.95],
  /** 輪の広がる速さ [mm/s]・濃さが 0 になる半径 [mm] */
  SPREAD = 520,
  LAST = 1300;
/** 輪を消すまでの時間 [s] */
export const PUFF_LIFE = 2.4;
/** 図の登場物のおよその中心。口・スピーカの前の面から奥へ [mm] */
const HEAD = 95,
  BOX = 90;
/** 置き場所から d だけ奥の点 */
const behind = (s: Spot, d: number): [number, number] => posOf({ r: s.r + d, a: s.a });

export class RoomView {
  private view: M4 = identity();
  /** なめらかに動かす視点の中心と、縦に入れる長さ [mm] */
  private readonly cam = { x: 0, y: 0, tall: 0 };
  /** なめらかに変える指向性の形 */
  private readonly lobe: [number, number];
  private readonly mic: readonly Item[];
  private readonly man = person();
  private readonly box = speaker();
  private readonly plane = disc();
  private readonly thin = ring(0.985);
  private readonly band = ring(0.93);
  constructor(
    private readonly stage: Stage,
    pat: Pattern,
  ) {
    this.lobe = [...pat];
    const { items } = condenser(FLOOR);
    this.mic = [
      ...items.filter((i) => !i.flat),
      ...items.filter((i) => !i.flat && !i.solo).map((i) => ({ ...i, at: multiply(FLIP, i.at ?? identity()) })),
    ];
  }
  /** マイク・頭・スピーカが入るように視点を寄せる。まだ動いている途中なら true */
  private aim({ man, box, pose, held }: Look, pad: Pad, dt: number): boolean {
    const { cam } = this,
      { w, h } = this.stage,
      /* 登場物ごとの中心と半径 */
      pts: [number, number, number][] = [
        [0, 0, 90],
        [...behind(man, HEAD), 190],
      ];
    if (box) pts.push([...behind(box, BOX), 150]);
    const lo = [0, 1].map((i) => Math.min(...pts.map((p) => p[i] - p[2]))),
      hi = [0, 1].map((i) => Math.max(...pts.map((p) => p[i] + p[2]))),
      wide = ((hi[0] - lo[0]) * (h - pad.top - pad.bottom)) / (w - pad.left - pad.right),
      deep = (hi[1] - lo[1]) * Math.sin(pose.pitch) + 430 * Math.cos(pose.pitch),
      tall = Math.max(deep, wide) * 1.04,
      k = !cam.tall ? 1 : held ? 0 : RM.matches ? 1 : 1 - Math.exp(-dt * 4);
    cam.x += ((lo[0] + hi[0]) / 2 - cam.x) * k;
    cam.y += ((lo[1] + hi[1]) / 2 - cam.y) * k;
    cam.tall += (tall - cam.tall) * k;
    return !held && Math.abs(tall - cam.tall) > 1;
  }
  private morph(to: Pattern, dt: number): boolean {
    let moving = false;
    for (const i of [0, 1] as const) {
      this.lobe[i] += (to[i] - this.lobe[i]) * (RM.matches ? 1 : 1 - Math.exp(-dt * 9));
      if (Math.abs(this.lobe[i] - to[i]) > 0.002) moving = true;
    }
    return moving;
  }
  /** 描く。視点か形が動いている途中なら true を返す */
  draw(o: Look, dt: number, now: number): boolean {
    const { stage, cam, lobe } = this,
      { painter, w } = stage;
    if (!w) return false;
    const pad: Pad = stage.small()
        ? { left: 10, right: 10, top: 96, bottom: 30 }
        : { left: 24, right: 330, top: 58, bottom: 78 },
      moving = [this.aim(o, pad, dt), this.morph(o.pat, dt)].some(Boolean),
      look: V3 = [cam.x, cam.y, -90],
      { eye, view } = stage.camera({ look, tall: cam.tall, pose: o.pose, fov: FOV, pad, near: 0.12, deep: 4000 });
    this.view = view;
    if (!painter) return moving;
    stage.fit();
    const sway = RM.matches ? 0 : Math.sin(now * 1.1) * 0.012,
      stand = (items: readonly Item[], s: Spot, turn = 0): Item[] => {
        const m = spin(...posOf(s), 0, turn - s.a);
        return items.map((i) => ({ ...i, at: i.at ? multiply(m, i.at) : m }));
      };
    painter.draw(
      [
        { shape: this.plane, at: spin(0, 0, FLOOR, 0, 9000), col: [0.052, 0.055, 0.062], rough: 0.85 },
        ...this.mic,
        ...stand(this.man, o.man, sway),
        ...(o.box ? stand(this.box, o.box) : []),
        ...this.marks(lobe),
        ...this.waves(o, now),
      ],
      {
        eye,
        view,
        back: [0.034, 0.038, 0.043],
        move: 0,
        px: 1,
        shut: 0,
        heat: 0,
        wave: null,
        lit: { c: look, r: cam.tall * 0.95 },
      },
    );
    this.words(o);
    return moving;
  }
  /** 床の、指向性の形と距離の目盛り */
  private marks(fan: Pattern): Item[] {
    return [
      {
        shape: this.plane,
        at: spin(0, 0, FLOOR + 1.2, 0, LOBE),
        fan,
        col: [0.32, 0.72, 0.5],
        glow: 0.5,
        alpha: 0.42,
      },
      { shape: this.band, at: spin(0, 0, FLOOR + 1.6, 0, LOBE), fan, col: [0.42, 0.95, 0.66], glow: 0.7, alpha: 0.9 },
      ...RINGS.map((r) => ({
        shape: this.thin,
        at: spin(0, 0, FLOOR + 0.8, 0, r),
        col: [0.55, 0.6, 0.65] as const,
        glow: 0.25,
        alpha: 0.42,
      })),
    ];
  }
  /** 口とスピーカから広がる音の輪 */
  private waves({ man, box, puffs }: Look, now: number): Item[] {
    return puffs.flatMap(({ who, t, k }): Item[] => {
      const from = who ? box : man,
        r = 60 + (now - t) * SPREAD,
        alpha = Math.min(0.75, k * (1 - r / LAST) * Math.min(1, 260 / r));
      if (!from || alpha <= 0.01) return [];
      return [{ shape: this.band, at: spin(...posOf(from), -4, 0, r), col: who ? NOISE : VOICE, glow: 0.8, alpha }];
    });
  }
  /** 距離・音の名前・声の出る向き */
  private words({ man, said }: Look): void {
    const { stage, view } = this,
      { w, h, sans } = stage,
      t = stage.letters();
    if (!t) return;
    const { g, word } = t,
      at = (x: number, y: number, z: number): [number, number] => stage.at(view, [x, y, z]);
    g.font = `600 12px ${sans}`;
    g.textAlign = 'center';
    let was = Infinity;
    for (const r of [...RINGS].reverse()) {
      const [x, y] = at(r * 0.42, -r * 0.907, FLOOR);
      if (x <= 20 || x >= w - 20 || y <= 60 || y >= h - 8 || was - y <= 16) continue;
      word(r >= 1000 ? `${r / 1000} m` : `${r / 10} cm`, x, y, '#c3ced8');
      was = y;
    }
    /* 口から膜まで */
    const [mx, my] = posOf(man),
      a = at(mx, my, 0),
      b = at(0, 0, 0);
    g.strokeStyle = '#f2c230';
    g.lineWidth = 2;
    g.setLineDash([5, 4]);
    g.beginPath();
    g.moveTo(...a);
    g.lineTo(...b);
    g.stroke();
    g.setLineDash([]);
    /* 口の前の弧 */
    const face = Math.atan2(-my, -mx);
    g.lineWidth = 2.6;
    g.lineCap = 'round';
    for (const [i, r] of [48, 78, 108].entries()) {
      if (r > man.r - 34) break;
      g.globalAlpha = 0.95 - i * 0.22;
      g.beginPath();
      for (let q = -0.62; q <= 0.63; q += 0.1)
        g.lineTo(...at(mx + r * Math.cos(face + q), my + r * Math.sin(face + q), 0));
      g.stroke();
    }
    g.globalAlpha = 1;
    g.lineCap = 'butt';
    /* 近いときは、マイクに重ならないように上へ離す */
    const near = Math.hypot(a[0] - b[0], a[1] - b[1]) < 60 ? Math.abs(b[1] - at(0, 0, 60)[1]) + 14 : 16;
    word(`${Math.round(man.r / 10)} cm`, (a[0] + b[0]) / 2, Math.min(a[1], b[1]) - near, '#ffd95a');
    const [x, y] = at(...behind(man, HEAD), 176);
    g.font = `600 15px ${sans}`;
    word(said, x, Math.max(14, y - 8), '#ffd95a');
  }
  /** 頭かスピーカを囲む正方形 [px]。小さくても指で押せる大きさにする */
  frameOf(s: Spot, who: 'man' | 'box'): { x: number; y: number; size: number } {
    const man = who === 'man',
      [x, y] = behind(s, man ? HEAD : BOX),
      [z, high] = man ? [20, 150] : [-120, 170],
      px = (dz: number): [number, number] => this.stage.at(this.view, [x, y, z + dz]),
      size = Math.max(48, Math.abs(px(high)[1] - px(-high)[1])),
      [X, Y] = px(0);
    return { x: X - size / 2, y: Y - size / 2, size };
  }
  /** 画面の点 [px] を、口の高さの平面の点 [mm] へ戻す */
  floorAt(px: number, py: number): [number, number] {
    const X = (px / this.stage.w) * 2 - 1,
      Y = 1 - (py / this.stage.h) * 2,
      m = this.view,
      a = m[0] - X * m[3],
      b = m[4] - X * m[7],
      c = X * m[15] - m[12],
      d = m[1] - Y * m[3],
      e = m[5] - Y * m[7],
      f = Y * m[15] - m[13],
      det = a * e - b * d || 1e-9;
    return [(c * e - b * f) / det, (a * f - c * d) / det];
  }
}
