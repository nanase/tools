/** 機械の全体の立体図。空気の噴き出し・音の名前・断面の位置を重ねて描く */
import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import { clamp } from '@lib/num/clamp';
import { $, setText } from '@lib/ui/dom';
import type { Machine } from './machine';
import { drag, Pane } from './pane';
import {
  base,
  DRUMS,
  floor,
  horn,
  lid,
  MOTORS,
  motor,
  partsOf,
  plunger,
  RINGX,
  RO,
  rotor,
  shaft,
  slotted,
  stator,
  Y,
} from './shapes';
import { alongX, dirOf, type P3, Solid } from './solid';
import { GEAR, TONES } from './spec';
import type { Turn } from './turn';

const TAU = Math.PI * 2;
type G = CanvasRenderingContext2D;
/** 見る向き。wide は図に入れる幅で、画面の縦横比がこれより狭ければ離れる */
interface Pose {
  yaw: number;
  pitch: number;
  dist: number;
  to: P3;
  wide: number;
}
const VIEW: Record<'music' | 'hand' | 'fog', Pose> = {
  music: { yaw: -0.4, pitch: 0.36, dist: 158, to: [-3, 10.5, 0], wide: 1.8 },
  hand: { yaw: -0.5, pitch: 0.3, dist: 160, to: [-2, 12, 0], wide: 1.3 },
  fog: { yaw: -0.62, pitch: 0.3, dist: 190, to: [2, 12, 0], wide: 1.7 },
};
/** 手回しサイレンと霧笛の筒の左端 */
const HAND = -14,
  FOG = -24;
const AIR = '168 224 255',
  INK = '#eef2f4',
  EDGE = '47 55 69';

export class Stage {
  private readonly over = $<HTMLCanvasElement>('#msr-over');
  private readonly face = $('#msr-face');
  private readonly pane = new Pane(
    {
      view: $('#msr-stage'),
      gl: $<HTMLCanvasElement>('#msr-gl'),
      face: this.face,
      busy: $('#msr-busy'),
      msg: $('#msr-msg'),
    },
    (put) => this.fill(put),
  );
  /** 手回しのハンドルの角度 */
  private crank = 0.6;
  private cam: Pose = VIEW.music;
  private goal: Pose = VIEW.music;
  /** 手で向きを変えた */
  private hand = false;
  constructor(
    private readonly c: Machine,
    private readonly turn: Turn,
    /** 筒を押した・離した */
    press: (i: number) => void,
    release: () => void,
  ) {
    void this.pane.start();
    drag(
      this.face,
      (dx, dy) => {
        this.hand = true;
        this.cam = {
          ...this.cam,
          yaw: clamp(this.cam.yaw - dx * 0.006, -1.5, 1.5),
          pitch: clamp(this.cam.pitch + dy * 0.005, 0.06, 1.35),
        };
      },
      {
        down: (e) => {
          const i = this.toneAt(e);
          if (i >= 0) press(i);
        },
        up: release,
      },
    );
  }
  /** 機械か穴の数が変わった */
  shape(): void {
    this.pane.shape();
  }
  /** 機械に合った向きへ移る */
  aim(): void {
    const { c } = this;
    this.hand = false;
    this.goal = VIEW[c.kind === 'music' ? 'music' : c.fog ? 'fog' : 'hand'];
  }
  private fill(put: (id: string, s: Solid) => void): void {
    const { c } = this;
    put('floor', floor());
    for (const j of [0, 1]) put(`lid${j}`, lid(j));
    if (c.kind === 'music') {
      DRUMS.forEach((d, i) => {
        put(`rotor${i}`, rotor(c.holes[d.t[0]], c.holes[d.t[1]]));
        put(`stator${i}`, stator(c.holes[d.t[0]], c.holes[d.t[1]]));
      });
      MOTORS.forEach(([a, b], i) => {
        put(`motor${i}`, motor(a, b));
      });
      put('shaft0', shaft(-50.5, 11));
      put('shaft1', shaft(13, 50.5));
      put('base', base(-51, 51, [-50, -26.8, -12.8, 11.2, 13.4, 24.8, 38.8, 50]));
      return;
    }
    const n = c.n(),
      ax = alongX(),
      d = dirOf(ax);
    if (c.kind === 'piston') {
      put('case', slotted(-25, 4, 3.2, 1.1, 8.2, 9, true));
      put('piston', plunger());
    } else {
      put('rotor0', rotor(n, n, c.kind === 'hand'));
      put('case', stator(n, n));
    }
    if (c.fog) {
      put('horn', horn(-9, 44, 4.6, 15));
      const pipe = new Solid();
      pipe.lathe(
        [
          [-10, 9.4],
          [-9, 9.4],
          [-9, 4.6],
          [-6, 4.4],
        ],
        48,
        alongX(Y, 0),
        d,
      );
      pipe.lathe(
        [
          [-60, 1.7],
          [-17, 1.7],
          [-17, 0],
        ],
        28,
        alongX(2.2, 0),
        d,
      );
      put('pipe', pipe.box(-19.6, -15.4, 0.4, 4.6, -2.1, 2.1));
      put('base', base(-28, 34, [-26.5, -8, 26]));
      return;
    }
    const rod = (a: number, b: number, r: number, end = r): Solid =>
      new Solid().lathe(
        [
          [a, 0],
          [a, r],
          [b, end],
          [b, 0],
        ],
        24,
        ax,
        d,
      );
    put('gear', rod(8, 11, 2.4).box(-2.6, 8, -6.2, 6.2, -5.4, 5.4));
    put('crank', rod(-2, 1, 1).box(-0.6, 0.6, -0.9, 0.9, -0.5, 9.4));
    put('grip', rod(-0.6, 6, 1.2, 1.35));
    put('base', base(-16, 10, [-14.6, -3.4, 7.6]));
  }
  draw(dt: number): void {
    const { c, pane, goal } = this;
    this.crank = (this.crank + (c.rps / GEAR) * TAU * dt) % TAU;
    const e = 1 - Math.exp(-dt * 5),
      m = (a: number, b: number): number => a + (b - a) * e,
      /* 手で変えた向きは戻さない。距離と見る点は機械に合わせ続ける */
      free = this.hand,
      k = this.cam;
    this.cam = {
      yaw: free ? k.yaw : m(k.yaw, goal.yaw),
      pitch: free ? k.pitch : m(k.pitch, goal.pitch),
      dist: m(k.dist, goal.dist),
      wide: m(k.wide, goal.wide),
      to: [m(k.to[0], goal.to[0]), m(k.to[1], goal.to[1]), m(k.to[2], goal.to[2])],
    };
    if (!pane.measure()) return;
    this.camera();
    const g = fitContext(this.over, pane.w, pane.h, pixelRatio(2));
    if (!g) return;
    g.clearRect(0, 0, pane.w, pane.h);
    if (!pane.gl) return;
    const parts = partsOf(c, this.turn.at, this.sway(), this.crank);
    pane.gl.draw(pane.vp, pane.eye, parts, pane.w, pane.h, pixelRatio(2));
    this.paint(g);
  }
  private camera(): void {
    const { cam, pane } = this,
      r = cam.dist * Math.max(1, cam.wide / (pane.w / pane.h)),
      k = Math.cos(cam.pitch),
      { to } = cam;
    pane.aim(
      [to[0] + r * k * Math.sin(cam.yaw), to[1] + r * Math.sin(cam.pitch), to[2] + r * k * Math.cos(cam.yaw)],
      to,
      0.2,
      10,
      1600,
    );
  }
  /** ピストンのずれ。溝の始まりが外側の筒と 1.4 違うので、1.4 で溝が重なる */
  private sway(): number {
    return 1.4 - 1.6 * (0.5 - 0.5 * Math.cos(TAU * this.turn.phase));
  }
  /** 筒の角度を、穴の間隔で数えた位置 */
  private pass(n: number, axis: number): number {
    return (n * this.turn.at[axis]) / TAU;
  }
  private paint(g: G): void {
    const { c, pane } = this,
      small = pane.w < 620,
      font = getComputedStyle(this.over).fontFamily;
    g.lineCap = 'round';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    if (c.kind === 'music') {
      for (const d of DRUMS)
        d.t.forEach((t, j) => {
          if (c.open[t] > 0.05) this.jets(g, d.x + RINGX[j], c.holes[t], TONES[t].g, c.open[t]);
        });
      this.tones(g, font, small);
    } else if (c.kind === 'hand') {
      const on = clamp(c.rps / 20, 0, 1);
      for (const x of RINGX) this.jets(g, HAND + x, c.n(), 0, on);
    } else this.fog(g);
    if (!small) this.names(g, font);
    if (c.kind !== 'piston') this.mark(g);
    setText(
      $('#msr-key'),
      (c.kind === 'piston' ? '' : `黄色い輪: 断面の位置　${c.kind === 'music' && !small ? '数字: 穴の数　' : ''}`) +
        (c.fog ? '筒を囲む圧縮空気のタンクは省略' : '外側の筒は一部を省略'),
    );
  }
  /** 1 列の穴から噴き出す空気。穴が重なるたびに 1 つずつ、筒の表面から離れていく */
  private jets(g: G, x: number, n: number, axis: number, on: number): void {
    const { cam, pane } = this,
      p = this.pass(n, axis);
    for (let k = 0; k < n; k++) {
      const th = (k / n) * TAU,
        facing = -Math.cos(th) * Math.cos(cam.yaw) * Math.cos(cam.pitch) + Math.sin(th) * Math.sin(cam.pitch);
      if (facing < -0.35) continue;
      const at = (q: number): P3 => [x, Y + q * Math.sin(th), -q * Math.cos(th)];
      for (let j = 0; j < 3; j++) {
        const s = (p - Math.floor(p) + j) / 3,
          r = RO + 0.4 + s * 15;
        g.strokeStyle = `rgb(${AIR} / ${on * (1 - s) ** 1.4 * Math.min(1, 14 / n) * 0.75})`;
        g.lineWidth = (2.2 + 9 * s) * Math.min(1.5, pane.w / 900) * (160 / cam.dist) ** 0.7;
        g.beginPath();
        g.moveTo(...pane.project(at(r)));
        g.lineTo(...pane.project(at(r + 2.2)));
        g.stroke();
      }
    }
  }
  /** 筒の下に並べる音の名前と穴の数。狭い画面では、鳴っている音と選んだ音だけ */
  private tones(g: G, font: string, small: boolean): void {
    const { c, pane } = this;
    let seen = -99;
    for (const d of DRUMS)
      d.t.forEach((t, j) => {
        const on = c.open[t] > 0.4,
          sel = t === c.view;
        if (small && !on && !sel) return;
        const [x0, y] = pane.project([d.x + RINGX[j] - 1.6, 1.2, 12.5]),
          x = Math.max(x0, seen + (small ? 27 : 34));
        seen = x;
        if (!small) {
          /* 音の名前と、その音の穴の列を結ぶ */
          g.strokeStyle = on ? 'rgb(255 203 107/.9)' : 'rgb(238 242 244/.45)';
          g.lineWidth = 1.2;
          g.beginPath();
          g.moveTo(...pane.project([d.x + RINGX[j], Y - 6.4, 6.6]));
          g.lineTo(x, y - 11);
          g.stroke();
        }
        g.font = `700 ${small ? 12 : 15}px ${font}`;
        if (on || sel) {
          const tw = small ? 24 : 32;
          g.fillStyle = on ? '#ffcb6b' : 'rgb(255 255 255/.16)';
          g.beginPath();
          g.roundRect(x - tw / 2, y - 11, tw, 22, 5);
          g.fill();
        }
        g.fillStyle = on ? '#17120a' : INK;
        g.fillText(TONES[t].name, x, y + 0.5);
        if (small) return;
        g.font = `500 12px ${font}`;
        g.lineJoin = 'round';
        g.lineWidth = 3;
        g.strokeStyle = `rgb(${EDGE}/.7)`;
        g.strokeText(`${c.holes[t]}個`, x, y + 22);
        g.fillStyle = INK;
        g.fillText(`${c.holes[t]}個`, x, y + 22);
      });
  }
  /** 霧笛: 管から入って筒の中へ進む圧縮空気と、ラッパの口から広がる音の波 */
  private fog(g: G): void {
    const { c, pane } = this,
      on = c.open[0],
      p = c.kind === 'piston' ? this.turn.phase : this.pass(c.n(), 0);
    const dash = (a: P3, b: P3, al: number): void => {
      const [x0, y0] = pane.project(a),
        [x1, y1] = pane.project(b),
        t = Math.atan2(y1 - y0, x1 - x0);
      g.strokeStyle = `rgb(${AIR} / ${al * on})`;
      g.lineWidth = 3.2;
      g.beginPath();
      g.moveTo(x0, y0);
      g.lineTo(x1, y1);
      for (const q of [-1, 1]) {
        g.moveTo(x1, y1);
        g.lineTo(x1 - 8 * Math.cos(t + q * 0.55), y1 - 8 * Math.sin(t + q * 0.55));
      }
      g.stroke();
    };
    for (let j = 0; j < 3; j++) {
      const s = (p - Math.floor(p) + j) / 3;
      dash([-76 + 15 * s, 2.2, 0], [-73.5 + 15 * s, 2.2, 0], 0.2 + 0.7 * s);
      for (const x of c.kind === 'piston' ? [-20.5, -14.5] : RINGX.map((q) => FOG + q))
        for (const t of [0.5, 0.95, 1.4, 1.85, 2.3]) {
          const r = RO + 9 - 8.5 * s,
            at = (v: number): P3 => [x, Y + v * Math.sin(t), v * Math.cos(t)];
          dash(at(r + 1.8), at(r), 0.15 + 0.6 * s);
        }
    }
    if (on < 0.03) return;
    for (let j = 0; j < 4; j++) {
      const s = (p - Math.floor(p) + j) / 4,
        r = 14 + s * 12;
      g.strokeStyle = `rgb(${AIR} / ${on * (1 - s) * 0.7})`;
      g.lineWidth = 2.5;
      g.beginPath();
      for (let i = 0; i <= 40; i++) {
        const th = (i / 40) * TAU;
        g.lineTo(...pane.project([45 + s * 26, Y + r * Math.sin(th), r * Math.cos(th)]));
      }
      g.stroke();
    }
  }
  /** 断面の図に映している位置の輪。筒の向こう側に隠れる所は薄くする */
  private mark(g: G): void {
    const { c, cam, pane } = this,
      d = DRUMS.find((q) => q.t.includes(c.view)) ?? DRUMS[0],
      x = c.kind === 'music' ? d.x + RINGX[d.t.indexOf(c.view)] : (c.kind === 'hand' ? HAND : FOG) + RINGX[0],
      r = RO + 1.5,
      N = 72,
      at = (t: number): [number, number] => pane.project([x, Y + r * Math.sin(t), r * Math.cos(t)]);
    g.lineWidth = 3;
    for (let i = 0; i < N; i++) {
      const a = (i / N) * TAU,
        front = Math.cos(a) * Math.cos(cam.pitch) + Math.sin(a) * Math.sin(cam.pitch) > -0.12;
      g.strokeStyle = front ? '#ffcb3d' : 'rgb(255 203 61 / .16)';
      g.beginPath();
      g.moveTo(...at(a));
      g.lineTo(...at(((i + 1.15) / N) * TAU));
      g.stroke();
    }
  }
  /** 部品の名前を、機械の外へ引き出す */
  private names(g: G, font: string): void {
    const { c, pane } = this,
      motorOf = (v: number): string => `モーター 毎秒 ${Number(v.toFixed(1))} 回転`,
      list: [name: string, at: P3, dx: number, dy: number][] =
        c.kind === 'music'
          ? [
              ['羽根', [DRUMS[0].x + 0.2, Y - 3, 1], -60, -86],
              ['外側の筒', [DRUMS[1].x + 5, Y - 3, 8.6], 8, -152],
              ['回る筒', [DRUMS[0].x + 5, Y + 6.6, 4.6], 30, -86],
              ['ふた', [DRUMS[2].x + RINGX[0], Y + 1, 9.2], 88, -124],
              [motorOf(c.rps), [-20, Y + 8.4, 0], 62, -62],
              [motorOf(c.rps * TONES[1].r), [31.7, Y + 8.4, 0], 30, -70],
            ]
          : c.kind === 'hand'
            ? [
                ['羽根', [HAND - 1, Y + 1, 3.4], -90, -70],
                ['外側の筒', [HAND + 5, Y - 5.4, 7.2], -150, 40],
                ['ギアボックス', [3, Y + 6, 0], 40, -70],
                ['ハンドル', [15.5, Y - 9 * Math.sin(this.crank), 9 * Math.cos(this.crank)], 90, 30],
              ]
            : [
                ['圧縮空気', [-58, 3.6, 0], -30, -60],
                [c.kind === 'piston' ? 'ピストン（往復する）' : '回る筒', [-19, Y + 6.6, 4.4], -90, -110],
                ['ラッパ', [20, Y + 8, 0], -40, -90],
              ];
    g.font = `700 14px ${font}`;
    g.lineJoin = 'round';
    for (const [s, p, ox, oy] of list) {
      const [x, y] = pane.project(p),
        half = g.measureText(s).width / 2 + 8,
        X = clamp(x + ox, half, pane.w - half),
        to = Math.max(18, y + oy),
        ty = to + (oy > 0 ? 11 : -10);
      g.strokeStyle = 'rgb(238 242 244/.6)';
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(X, to);
      g.stroke();
      g.fillStyle = INK;
      g.beginPath();
      g.arc(x, y, 2.6, 0, TAU);
      g.fill();
      g.lineWidth = 4;
      g.strokeStyle = `rgb(${EDGE}/.85)`;
      g.strokeText(s, X, ty);
      g.fillText(s, X, ty);
    }
  }
  /** 押した位置の穴の列。なければ −1 */
  private toneAt(e: PointerEvent): number {
    if (this.c.kind !== 'music') return -1;
    const r = this.face.getBoundingClientRect(),
      x = e.clientX - r.left,
      y = e.clientY - r.top;
    let best = -1,
      far = 34;
    for (const d of DRUMS)
      d.t.forEach((t, j) => {
        for (const [yy, z] of [
          [Y, RO],
          [Y + 7, 5],
          [Y - 7, 5],
          [1.2, 13.5],
        ]) {
          const [a, b] = this.pane.project([d.x + RINGX[j], yy, z]),
            q = Math.hypot(a - x, b - y);
          if (q < far) {
            far = q;
            best = t;
          }
        }
      });
    return best;
  }
}
