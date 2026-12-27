/** 音の階段。段の高さが音の高さで、玉が旋律のとおりに跳ねる。文字は、立体に重ねた 2D のキャンバスに描く */
import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import { watchGLLoss } from '@lib/gfx/context-loss';
import { isUnsupportedGL } from '@lib/gfx/gl';
import { $ } from '@lib/ui/dom';
import { RM } from '@lib/ui/motion';
import type { Hit, Player } from './player';
import { full } from './scales';
import { look, type M4, move, mul, type P3, persp, Solid } from './solid';
import { type Mat, type Part, StageGL } from './stage-gl';

/** 階段の幅・奥行きと、1 セントの高さ・いちばん下の段の高さ */
const W = 900,
  D = 200,
  UP = 0.4,
  LOW = 46;
/** 階段の左端と、鍵盤の壁の手前の面 */
const X0 = -W / 2,
  WALL = -D / 2 - 6;
/** 段の数の上限（7 音と、上のド） */
const SLOTS = 8;
/** 玉の半径 */
const R = 21;
/** 黒い鍵盤の音 */
const BLACKS = [1, 3, 6, 8, 10];
const NAMES = [
  [0, 'ド'],
  [200, 'レ'],
  [400, 'ミ'],
  [500, 'ファ'],
  [700, 'ソ'],
  [900, 'ラ'],
  [1100, 'シ'],
  [1200, 'ド'],
] as const;
const WOOD: Mat = { c: [0.6, 0.42, 0.25], rough: 0.55, kind: 1 },
  CORE: Mat = { c: [0.27, 0.13, 0.07], rough: 0.5, kind: 1 },
  OFF: Mat = { c: [0.3, 0.32, 0.33], rough: 0.8 },
  WHITE: Mat = { c: [0.66, 0.66, 0.62], rough: 0.5 },
  BLACK: Mat = { c: [0.035, 0.037, 0.04], rough: 0.4 },
  BALL: Mat = { c: [0.75, 0.2, 0.05], rough: 0.28 },
  FLOOR: Mat = { c: [0.1, 0.115, 0.125], rough: 0.9, kind: 2 };
/** 鳴っている段の色 */
const LIT: P3 = [0.95, 0.62, 0.12];
/** 図の上の文字と線の色。背景は明暗のどちらのテーマでも暗い */
const INK = '#dfe5e6',
  GOLD = '#f2c230',
  PALE = '#ffe08a',
  EDGE = 'rgb(20 24 28 / .85)';
const SANS = 'system-ui,-apple-system,"Hiragino Sans","Noto Sans JP",sans-serif';
/** これより狭い図では、文字を小さくし、少し正面に寄せる [px] */
const NARROW = 560;

interface Step {
  /** 左端・右端・いちばん下の音からの高さ [セント] */
  a: number;
  b: number;
  y: number;
}
const top = (s: Step): number => LOW + s.y * UP;
const mix = (a: number, b: number, u: number): number => a + (b - a) * u;

/** 点が、角を順に並べた凸の四角形の中にあるか。並びの向きは問わない */
function within(q: readonly (readonly [number, number])[], x: number, y: number): boolean {
  const side = q.map(([ax, ay], i) => {
    const [bx, by] = q[(i + 1) % q.length];
    return (bx - ax) * (y - ay) - (by - ay) * (x - ax);
  });
  return side.every((v) => v >= 0) || side.every((v) => v <= 0);
}

export class Stage {
  private readonly over = $<HTMLCanvasElement>('#wsc-over');
  private readonly face = $('#wsc-face');
  private gl: StageGL | null = null;
  private vp: M4 = move(0, 0, 0);
  private w = 0;
  private h = 0;
  /** 今の段の形（動いている途中の値） */
  private readonly cur: Step[] = Array.from({ length: SLOTS }, () => ({ a: 0, b: 0, y: 0 }));
  private readonly lit = new Float32Array(SLOTS);
  /** 段の形を GPU へ送り直すか */
  private reshape = true;
  /** 動きが止まったあとに描く残りの枚数 */
  private left = 2;
  private seen = '';
  /** 矢印キーで選んでいる段 */
  private pick = 0;

  constructor(private readonly p: Player) {
    this.snap();
    p.onNote = (h: Hit) => {
      this.lit[h.i] = 1;
      this.pick = h.i;
    };
    this.face.addEventListener('click', (e) => {
      const r = this.face.getBoundingClientRect(),
        i = this.hit(e.clientX - r.left, e.clientY - r.top);
      if (i >= 0) this.ring(i);
    });
    this.face.addEventListener('keydown', (e) => {
      const v = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key];
      if (!v || e.altKey || e.ctrlKey || e.metaKey) return;
      e.preventDefault();
      this.ring(Math.min(p.scale.c.length, Math.max(0, this.pick + v)));
    });
  }
  /** 段を押したとき */
  ring: (i: number) => void = () => undefined;
  /** 止まっている間でも、もう一度描く */
  touch(): void {
    this.left = 2;
  }
  async start(): Promise<void> {
    const cv = $<HTMLCanvasElement>('#wsc-gl'),
      busy = $('#wsc-busy'),
      loss = watchGLLoss(
        cv,
        { msg: $('#wsc-msg'), view: $('#wsc-stage'), busy },
        {
          kept: () => false,
          stop: () => {
            this.gl = null;
            this.touch();
          },
        },
      );
    try {
      const gl = new StageGL(cv),
        put = (id: string, f: (s: Solid) => void): void => {
          const s = new Solid();
          f(s);
          gl.mesh(id, s);
        };
      await gl.init();
      if (loss.lost) return;
      put('ball', (s) => s.ball(R));
      put('floor', (s) => s.quad([-1500, 0, 1200], [1500, 0, 1200], [1500, 0, -1200], [-1500, 0, -1200]));
      put('key', (s) => s.block(X0 - 86, X0 + W + 4, 100 * UP - 2.4, WALL - 20, WALL, 2));
      this.gl = gl;
      this.touch();
      busy.hidden = true;
    } catch (e) {
      loss.fail(
        e,
        isUnsupportedGL(e)
          ? 'このブラウザでは WebGL2 を使えないため、立体図を表示できません。音は再生できます。'
          : '立体図を準備できませんでした。音は再生できます。',
      );
    }
  }

  /** 段 i の行き先。使わない段は、右端に幅のない段として置く */
  private goal(i: number): Step {
    const { scale, now } = this.p,
      f = full(scale),
      w = W / f.length;
    if (i >= f.length) return { a: X0 + W, b: X0 + W, y: f[f.length - 1] };
    return { a: X0 + w * i, b: X0 + w * (i + 1), y: (now?.down && scale.down?.[i]) || f[i] };
  }
  private snap(): void {
    this.cur.forEach((c, i) => {
      Object.assign(c, this.goal(i));
    });
    this.reshape = true;
  }
  /** 段を行き先へ寄せる。まだ動いていれば true */
  private slide(dt: number): boolean {
    if (RM.matches) {
      this.snap();
      return false;
    }
    const k = 1 - Math.exp(-dt / 0.11);
    let far = 0;
    this.cur.forEach((c, i) => {
      const g = this.goal(i);
      for (const q of ['a', 'b', 'y'] as const) {
        far = Math.max(far, Math.abs(g[q] - c[q]));
        c[q] = mix(c[q], g[q], k);
      }
    });
    if (far > 0.2) this.reshape = true;
    return far > 0.2;
  }
  /** 見る向きを決める。狭い図では文字が重ならないよう、少し正面に寄せる */
  private aim(): P3 {
    const slim = this.w < NARROW,
      yaw = slim ? -0.3 : -0.42,
      pitch = slim ? 0.2 : 0.22,
      to: P3 = slim ? [-24, 250, 0] : [-14, 246, 0],
      f = 4.4,
      dist = (Math.max(700, ((slim ? 1110 : 1160) * this.h) / this.w) / 2) * f,
      eye: P3 = [
        to[0] + Math.sin(yaw) * Math.cos(pitch) * dist,
        to[1] + Math.sin(pitch) * dist,
        to[2] + Math.cos(yaw) * Math.cos(pitch) * dist,
      ];
    this.vp = mul(persp(f, this.w / this.h, 80, 14000), look(eye, to));
    return eye;
  }
  /** 立体の点が、図のどこに見えるか [px] */
  private at(x: number, y: number, z: number): [number, number] {
    const m = this.vp,
      q = [0, 1, 3].map((i) => m[i] * x + m[4 + i] * y + m[8 + i] * z + m[12 + i]);
    return [((q[0] / q[2] + 1) / 2) * this.w, ((1 - q[1] / q[2]) / 2) * this.h];
  }
  /** 図の点にある段。なければ −1 */
  private hit(x: number, y: number): number {
    const z = D / 2,
      /* 手前の面は、床にある番号の所まで広げる */
      floor = z + 44;
    /* 左の段ほど手前に見えるので、左から順に確かめる */
    for (let i = 0; i <= this.p.scale.c.length; i++) {
      const { a, b } = this.cur[i],
        h = top(this.cur[i]),
        faces: P3[][] = [
          [
            [a, h, z],
            [b, h, z],
            [b, 0, floor],
            [a, 0, floor],
          ],
          [
            [a, h, -z],
            [b, h, -z],
            [b, h, z],
            [a, h, z],
          ],
          [
            [a, h, -z],
            [a, h, z],
            [a, 0, z],
            [a, 0, -z],
          ],
        ];
      if (
        faces.some((f) =>
          within(
            f.map((q) => this.at(...q)),
            x,
            y,
          ),
        )
      )
        return i;
    }
    return -1;
  }
  /** 玉の場所と、縦のつぶれ */
  private ball(): { at: P3; squash: number } | null {
    const { p, cur } = this,
      h = p.now,
      m = p.scale.c.length,
      on = (i: number): P3 => [(cur[i].a + cur[i].b) / 2, top(cur[i]) + R, D * 0.2];
    if (!h) return { at: on(0), squash: 0 };
    if (h.i > m) return null;
    const a = on(h.i),
      t = p.clock,
      x = p.next,
      /* 次の音が鳴る時刻に、ちょうど次の段へ着く */
      hop = Math.min(0.42, h.s * 0.92),
      go = h.t + h.s - hop;
    if (p.moving && !RM.matches && x && x.i <= m && t > go) {
      const b = on(x.i),
        u = Math.min(1, (t - go) / hop),
        v = mix(u, u * u * (3 - 2 * u), 0.35),
        hi = 46 + Math.abs(b[1] - a[1]) * 0.35;
      return { at: [mix(a[0], b[0], v), mix(a[1], b[1], v) + 4 * hi * u * (1 - u), a[2]], squash: 0 };
    }
    return { at: a, squash: RM.matches ? 0 : 0.22 * Math.max(0, 1 - Math.max(0, t - h.t) / 0.12) };
  }

  draw(dt: number): void {
    const { p, cur, lit } = this,
      sliding = this.slide(dt),
      n = p.scale.c.length + 1;
    let bright = false;
    for (let i = 0; i < SLOTS; i++) {
      lit[i] = Math.max(0, lit[i] - dt * 2.2);
      if (lit[i] > 0) bright = true;
    }
    this.w = this.over.clientWidth;
    this.h = this.over.clientHeight;
    if (!this.w || !this.h) return;
    const dpr = pixelRatio(2),
      size = `${this.w} ${this.h} ${dpr}`;
    if (p.moving || sliding || bright || size !== this.seen) this.left = 2;
    /* GPU が前の 1 枚を描き終えていなければ、次のフレームで描く */
    if (this.left <= 0 || (this.gl && !this.gl.free())) return;
    this.left--;
    this.seen = size;
    const eye = this.aim();
    if (this.gl) {
      if (this.reshape) {
        this.reshape = false;
        cur.forEach((c, i) => {
          if (c.b - c.a <= 3) return;
          const s = new Solid();
          s.block(c.a + 1.5, c.b - 1.5, top(c), -D / 2, D / 2, 5);
          this.gl?.mesh(`s${i}`, s);
        });
      }
      const parts: Part[] = [{ mesh: 'floor', mat: FLOOR, at: move(0, 0, 0) }];
      for (let j = -1; j < 13; j++)
        parts.push({
          mesh: 'key',
          mat: BLACKS.includes((j + 12) % 12) ? BLACK : WHITE,
          at: move(0, LOW + (j - 0.5) * 100 * UP + 1, 0),
        });
      cur.forEach((c, i) => {
        if (c.b - c.a <= 3) return;
        /* いちばん上の段は、いちばん下の音の 1 オクターブ上なので、同じ色にする */
        const j = i === n - 1 ? 0 : i,
          mat = !p.uses(j) ? OFF : p.scale.core.includes(j) ? CORE : WOOD,
          u = lit[i] * 0.55,
          col: P3 = [mix(mat.c[0], LIT[0], u), mix(mat.c[1], LIT[1], u), mix(mat.c[2], LIT[2], u)];
        parts.push({ mesh: `s${i}`, mat: { ...mat, c: col }, glow: lit[i] * 0.16, at: move(0, 0, 0), seed: i * 0.7 });
      });
      const b = this.ball();
      if (b)
        parts.push({
          mesh: 'ball',
          mat: BALL,
          at: move(b.at[0], b.at[1] - R * b.squash, b.at[2], 1 + b.squash / 2, 1 - b.squash),
        });
      this.gl.draw(this.vp, eye, parts, this.w, this.h, dpr);
    }
    this.text(n, dpr);
  }
  /** 段の番号・段の差・鍵盤の音の名前 */
  private text(n: number, dpr: number): void {
    const g = fitContext(this.over, this.w, this.h, dpr);
    if (!g) return;
    g.clearRect(0, 0, this.w, this.h);
    if (!this.gl) return;
    const slim = this.w < NARROW,
      tag = (
        s: string,
        [x, y]: [number, number],
        size: number,
        col: string,
        al: CanvasTextAlign,
        edge = true,
      ): void => {
        g.font = `${size > 12 ? 700 : 600} ${size}px ${SANS}`;
        g.textAlign = al;
        g.textBaseline = 'middle';
        if (edge) {
          g.lineJoin = 'round';
          g.strokeStyle = EDGE;
          g.lineWidth = 4;
          g.strokeText(s, x, y);
        }
        g.fillStyle = col;
        g.fillText(s, x, y);
      };
    for (const [c, s] of NAMES) tag(s, this.at(X0 - 70, LOW + c * UP, WALL), slim ? 9 : 12, '#2a2f33', 'left', false);
    for (let i = 0; i < n; i++) {
      const c = this.cur[i],
        mid = (c.a + c.b) / 2;
      tag(`${i === n - 1 ? 1 : i + 1}`, this.at(mid, 0, D / 2 + 26), slim ? 12 : 15, INK, 'center');
      if (!i) continue;
      const lo = top(this.cur[i - 1]),
        hi = top(c),
        x = c.a + 8,
        [ax, ay] = this.at(x, lo, D / 2 + 1),
        [bx, by] = this.at(x, hi, D / 2 + 1);
      g.strokeStyle = GOLD;
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(ax - 4, ay);
      g.lineTo(ax + 4, ay);
      g.moveTo(ax, ay);
      g.lineTo(bx, by);
      g.moveTo(bx - 4, by);
      g.lineTo(bx + 4, by);
      g.stroke();
      const gap = `${Math.round(c.y - this.cur[i - 1].y)}`;
      tag(
        gap,
        this.at(slim ? mid + 6 : x + 10, (lo + hi) / 2, D / 2 + 1),
        slim ? 11 : 15,
        PALE,
        slim ? 'center' : 'left',
      );
    }
  }
}
