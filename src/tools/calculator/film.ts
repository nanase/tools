/**
 * ふたを開けた電卓の映像。下のキャンバスに立体の部品、上のキャンバスに光る所と文字を描く。
 * 立体は、キーが動いたときと大きさが変わったときだけ描き直す。描けない環境では、同じ配置を平らな図で出す
 */
import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import { type Beat, isAdd, type View } from './flow';
import { FACE, isDigit, WIRE } from './keys';
import { cells, type Key, N, type Num, type Op, type Reg } from './machine';
import { type M4, move, mul, persp, project, type V3, view } from './matrix';
import {
  adderBoxes,
  build,
  CHIP,
  colX,
  DIE_Y,
  DISP,
  DISP_Y,
  FA_Y,
  KEY_Y,
  type KeyBox,
  keyBoxes,
  keyPaint,
  type Lay,
  lampX,
  PAINT,
  PITCH,
  ROW,
  type Scene,
  TALL,
  WIDE,
} from './scene';
import { LIT, SEGS, segPath } from './seg';
import type { Stage } from './stage';
import { bits } from './words';

const SANS = 'system-ui,-apple-system,"Hiragino Sans","Noto Sans JP",sans-serif',
  MONO = '"Fira Mono",ui-monospace,Menlo,monospace';
const REGS = ['A', 'B', 'C'] as const;
const COL: Readonly<Record<Reg | 'S', string>> = { A: '#eec07a', B: '#8ccbe4', C: '#b4cf8e', S: '#eda47c' };
const RED = '#ff5438',
  UNLIT = '#4a1a14',
  WHITE = '#ffffff',
  WIRE_OFF = '#55606b';
/** キーの沈む深さ [mm] */
const SINK = 3.6;
/** 目の遠さ [mm] */
const FAR = 900;
/** この長さより短い動きでは、線と札を省く [s] */
const QUICK = 0.12;
type P3 = [number, number, number];
type G = CanvasRenderingContext2D;

const clamp = (v: number): number => Math.max(0, Math.min(1, v)),
  ease = (v: number): number => {
    const c = clamp(v);
    return c * c * (3 - 2 * c);
  },
  mix = (a: number, b: number, t: number): number => a + (b - a) * t,
  bit = (v: number, k: number): boolean => ((v >> k) & 1) === 1;

/** 実際の速さで動かしているときの、押した跡。どれも 0〜1 で、押した後にゆっくり消える */
export interface Trace {
  key: Key | null;
  /** キーから IC への線 */
  line: number;
  /** 値の変わったけた */
  fresh: Readonly<Record<Reg, readonly number[]>>;
  /** 加算器を使った跡 */
  work: number;
}

export class Film {
  private stage: Stage | null = null;
  private scene: Scene | null = null;
  private lay: Lay = WIDE;
  private boxes: KeyBox[] = keyBoxes(WIDE);
  private w = 0;
  private h = 0;
  private vp: M4 = move(0, 0, 0);
  private g!: G;
  private readonly glows = new Map<string, HTMLCanvasElement>();
  private down: Key | null = null;
  /** 最後に描いた立体の大きさ。違えば描き直す */
  private solid = '';
  constructor(
    private readonly box: HTMLElement,
    private readonly over: HTMLCanvasElement,
  ) {}
  /** 立体を使い始める。null なら平らな図に戻す */
  use(st: Stage | null): void {
    this.stage = st;
    this.scene = st && build(st, this.lay);
    this.solid = '';
  }
  /** 立体を 1 度でも描いたか */
  get ready(): boolean {
    return this.solid !== '';
  }
  /** 大きさに合わせて配置と向きを決める。大きさが変わったら true */
  resize(): boolean {
    const w = this.box.clientWidth,
      h = this.box.clientHeight;
    if (!w || !h || (w === this.w && h === this.h)) return false;
    this.w = w;
    this.h = h;
    const lay = w < h * 1.2 ? TALL : WIDE;
    if (lay !== this.lay) {
      this.lay = lay;
      this.boxes = keyBoxes(lay);
      if (this.stage && this.scene) this.stage.free(this.scene.items);
      this.use(this.stage);
    }
    const asp = w / h,
      focus = lay.tall ? Math.min(6.25, 10 * asp) : 2 * Math.min(4.4, asp * 2.42);
    this.vp = mul(persp(focus, asp), view(this.eye, this.look));
    return true;
  }
  private get look(): V3 {
    return [0, 0, this.lay.tall ? 4 : 3.5];
  }
  private get eye(): V3 {
    const [x, y, z] = this.look,
      p = this.lay.tall ? 1.14 : 1.09;
    return [x, y + FAR * Math.sin(p), z + FAR * Math.cos(p)];
  }
  /** キーのボタンを重ねる所 [CSS px] */
  keyRects(): { key: Key; x: number; y: number; w: number; h: number }[] {
    return this.boxes.map((k) => {
      const c = [-1, 1].flatMap((a) => [-1, 1].map((b) => this.pt([k.x + (a * k.w) / 2, KEY_Y, k.z + (b * k.d) / 2]))),
        xs = c.map((p) => p[0]),
        ys = c.map((p) => p[1]),
        x = Math.min(...xs),
        y = Math.min(...ys);
      return { key: k.key, x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
    });
  }
  private pt(p: V3): [number, number] {
    return project(this.vp, p, this.w, this.h);
  }
  /** blink はエラーの点滅の明るさ */
  draw(s: View, trace: Trace | null, blink: number): void {
    const { w, h } = this;
    if (!w) return;
    const dpr = pixelRatio(2),
      size = `${w} ${h} ${dpr} ${s.held}`;
    if (this.stage && this.scene && size !== this.solid) {
      this.solid = size;
      for (const [k, v] of this.scene.keys) v.item.at = move(v.x, k === s.held ? -SINK : 0, v.z);
      this.stage.draw(this.scene.items, w, h, dpr, this.vp, this.eye);
    }
    this.down = s.held;
    const g = fitContext(this.over, w, h, dpr);
    if (!g) return;
    this.g = g;
    g.clearRect(0, 0, w, h);
    if (!this.stage) this.flat();
    this.legends(s);
    this.display(s, blink);
    this.registers(s, trace);
    this.adder(s, trace?.work ?? 0);
    if (trace?.key && trace.line > 0) this.wire(trace.key, trace.line);
    if (s.beat?.kind === 'code') this.signal(s.beat, s.u);
  }
  /** 立体の代わりの平らな図 */
  private flat(): void {
    const l = this.lay,
      /* 角を 5 点の弧にした輪郭を、1 点ずつ投影する */
      plate = (y: number, x: number, z: number, w: number, d: number, r: number, k: keyof typeof PAINT): void => {
        const { g } = this,
          o = new Path2D();
        for (let i = 0; i < 20; i++) {
          const q = (i / 5) | 0,
            t = ((q + (i % 5) / 4) * Math.PI) / 2,
            cx = q === 0 || q === 3 ? x + w - r : x + r,
            cz = q < 2 ? z + d - r : z + r;
          o.lineTo(...this.pt([cx + r * Math.cos(t), y, cz + r * Math.sin(t)]));
        }
        g.fillStyle = PAINT[k];
        g.fill(o);
      };
    plate(3, -l.w - 7, -l.d - 7, 2 * l.w + 14, 2 * l.d + 14, 16, 'shell');
    plate(4.4, -l.w + 3, -l.d + 3, 2 * l.w - 6, 2 * l.d - 6, 6, 'pcb');
    plate(DISP_Y, l.disp.x, l.disp.z, DISP.w, DISP.h, 2, 'led');
    plate(DIE_Y, l.chip.x - 3, l.chip.z - 3, CHIP.w + 6, CHIP.h + 6, 3, 'gold');
    plate(DIE_Y, l.chip.x - 1.6, l.chip.z - 1.6, CHIP.w + 3.2, CHIP.h + 3.2, 2, 'die');
    for (const f of adderBoxes(l)) plate(FA_Y, f.x, f.z, f.w, f.d, 2, 'adder');
    for (const k of this.boxes) plate(this.top(k.key), k.x - k.w / 2, k.z - k.d / 2, k.w, k.d, 4, keyPaint(k.key));
  }
  private top(k: Key): number {
    return k === this.down ? KEY_Y - SINK : KEY_Y;
  }
  /** 高さ y の面の上に、(x, z) を原点として mm で描けるようにする */
  private on([x, y, z]: V3, fn: (g: G) => void): void {
    const { g } = this,
      a = this.pt([x, y, z]),
      b = this.pt([x + 1, y, z]),
      c = this.pt([x, y, z + 1]);
    g.save();
    g.transform(b[0] - a[0], b[1] - a[1], c[0] - a[0], c[1] - a[1], a[0], a[1]);
    fn(g);
    g.restore();
  }
  private text(
    at: V3,
    t: string,
    size: number,
    color: string,
    o: { font?: string; w?: number; align?: CanvasTextAlign } = {},
  ): void {
    this.on(at, (g) => {
      g.font = `${o.w ?? 600} ${size}px ${o.font ?? SANS}`;
      g.textAlign = o.align ?? 'center';
      g.textBaseline = 'middle';
      g.fillStyle = color;
      g.fillText(t, 0, 0);
    });
  }
  private halo(at: V3, r: number, color: string, a: number): void {
    let s = this.glows.get(color);
    if (!s) {
      s = document.createElement('canvas');
      s.width = s.height = 64;
      const c = s.getContext('2d');
      if (!c) return;
      const q = c.createRadialGradient(32, 32, 0, 32, 32, 32);
      q.addColorStop(0, color);
      q.addColorStop(0.35, `${color}66`);
      q.addColorStop(1, `${color}00`);
      c.fillStyle = q;
      c.fillRect(0, 0, 64, 64);
      this.glows.set(color, s);
    }
    const img = s,
      { g } = this;
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha *= a;
    this.on(at, (c) => c.drawImage(img, -r, -r, 2 * r, 2 * r));
    g.restore();
  }
  private line(ps: readonly V3[], c: string, w: number, a = 1): void {
    const { g } = this;
    g.save();
    g.lineCap = g.lineJoin = 'round';
    g.strokeStyle = c;
    for (const [k, q] of [
      [w * 2.6, 0.22],
      [w, 1],
    ]) {
      g.lineWidth = k;
      g.globalAlpha = a * q;
      g.beginPath();
      for (const p of ps) g.lineTo(...this.pt(p));
      g.stroke();
    }
    g.restore();
  }
  private box2(at: V3, w: number, d: number, r: number, c: string, lw: number): void {
    this.on(at, (g) => {
      g.strokeStyle = c;
      g.lineWidth = lw;
      g.beginPath();
      g.roundRect(-w / 2, -d / 2, w, d, r);
      g.stroke();
    });
  }
  private legends(s: View): void {
    for (const k of this.boxes) {
      const ink = keyPaint(k.key) === 'num' ? '#24282b' : '#f6f3ea';
      this.text([k.x, this.top(k.key), k.z + 0.6], FACE[k.key], k.key === 'E' ? 11 : 15, ink, { w: 700 });
    }
    const b = s.beat;
    if (b?.kind !== 'scan' && b?.kind !== 'code') return;
    /* 走査: D1〜D9 の線に順に電圧をかける。速く入れる数字では、見つけた線だけを示す */
    const d = WIRE[b.key].d,
      at = b.kind === 'code' || b.dur < 0.15 ? d : Math.min(d, 1 + Math.floor(clamp(s.u / 0.86) * d));
    for (const k of this.boxes) {
      const hit = at === d && k.key === b.key;
      if (hit || (b.kind === 'scan' && WIRE[k.key].d === at)) this.ring(k, hit ? WHITE : '#a5d8ee', `D${at}`);
    }
  }
  private ring(k: KeyBox, c: string, tag: string): void {
    const at: P3 = [k.x, this.top(k.key), k.z];
    this.box2(at, k.w - 2, k.d - 2, 3, c, 1.5);
    this.halo(at, 24, c, 0.3);
    this.on(at, (g) => {
      const x = -k.w / 2 + 1,
        z = -k.d / 2 + 1;
      g.fillStyle = '#0d1a24';
      g.beginPath();
      g.roundRect(x, z, 9.5, 7, 2);
      g.fill();
      g.fillStyle = c;
      g.font = `700 5.6px ${MONO}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(tag, x + 4.8, z + 3.8);
    });
  }
  private display(s: View, blink: number): void {
    const l = this.lay,
      { g } = this,
      b = s.beat,
      sweep = b?.kind === 'light' ? b : null,
      cs = cells(sweep ? sweep.after : s.shown),
      base = (b?.kind === 'ev' || b?.kind === 'code' ? 0.42 : 1) * blink,
      at = sweep ? s.u * 1.25 * N : N;
    for (const [i, c] of cs.entries()) {
      const x = colX(l, i),
        z = l.disp.z + 3.6,
        lit = at >= i ? base : 0,
        on = lit ? (LIT[c.ch] ?? '') : '';
      this.on([x - 5.5, DISP_Y, z], (q) => {
        const fill = (v: boolean): void => {
          q.globalAlpha = v ? lit : 0.35;
          q.fillStyle = v ? RED : UNLIT;
          q.fill();
        };
        for (const k of SEGS) {
          q.beginPath();
          for (const [u, v] of segPath(k)) q.lineTo(u * 11, v * 11);
          q.closePath();
          fill(on.includes(k));
        }
        q.beginPath();
        q.arc(12.6, 18.8, 1.1, 0, 7);
        fill(c.dot && lit > 0);
      });
      if (on) this.halo([x, DISP_Y, z + 9.9], 15, RED, 0.38 * lit);
      if (sweep && at >= i && at < i + 1.1) {
        /* レジスタ A のけたから真上の表示へ */
        this.line(
          [
            [x, DIE_Y, l.chip.z + ROW.A + 6],
            [x, DISP_Y, l.disp.z + 25.5],
          ],
          COL.A,
          2.4,
        );
        this.columnMark(i, 'A');
      }
    }
    g.globalAlpha = 1;
    /* エラーの印は点滅させない。数が暗いときも、止まった理由が残る */
    const { op, error } = sweep ?? s;
    if (error) this.sign('E', 1);
    else if (op) this.sign(op, base);
    this.text([l.disp.x + DISP.w - 2, DISP_Y, l.disp.z + 36.2], '7 セグメント表示', l.tall ? 5 : 4.4, '#c9a59d', {
      align: 'right',
    });
  }
  /** 数字の下の段の左端に出す記号。演算か、エラーの E */
  private sign(k: Op | 'E', a: number): void {
    const { x, z } = this.lay.disp,
      at: V3 = [x + 9, DISP_Y, z + 31.6];
    this.on(at, (g) => {
      g.globalAlpha = a;
      g.strokeStyle = RED;
      g.lineWidth = 2;
      g.lineCap = 'round';
      g.lineJoin = 'round';
      g.stroke(new Path2D(SIGN[k]));
      if (k === 'E') return;
      if (k === '/') {
        g.fillStyle = RED;
        g.beginPath();
        g.arc(0, -4, 1.2, 0, 7);
        g.arc(0, 4, 1.2, 0, 7);
        g.fill();
      }
      /* 線で囲み、負の数の「−」と見分けられるようにする */
      g.globalAlpha = a * 0.5;
      g.lineWidth = 0.7;
      g.beginPath();
      g.roundRect(-7, -6.4, 14, 12.8, 2.5);
      g.stroke();
    });
    this.halo(at, 13, RED, 0.4 * a);
  }
  private columnMark(i: number, r: Reg): void {
    this.box2([colX(this.lay, i), DIE_Y, this.lay.chip.z + ROW[r] + 14.3], PITCH - 1, 17.2, 1.6, WHITE, 0.7);
  }
  /** 1 けた分の数字と 4 つのランプ。hot は値が変わった跡 */
  private digit(x: number, z: number, d: number, c: string, a: number, dot: boolean, hot: number): void {
    const { g } = this;
    if (a <= 0) return;
    g.save();
    g.globalAlpha = a;
    if (hot > 0) this.halo([x, DIE_Y, z + 13], 13, c, 0.42 * hot);
    this.text([x, DIE_Y, z + 12], d === 14 ? '−' : String(d), 11.5, d ? WHITE : '#66707c', { w: 700 });
    if (dot) this.on([x + PITCH / 2, DIE_Y, z + 15.4], (q) => disc(q, 1.25, WHITE));
    for (let k = 0; k < 4; k++) this.lamp([x + (1.5 - k) * 3.5, DIE_Y, z + 20.6], bit(d, k), c, 1.6);
    g.restore();
  }
  private lamp(at: V3, on: boolean, c: string, r: number): void {
    this.on(at, (g) => {
      disc(g, r, on ? c : '#1c2530');
      g.lineWidth = r * 0.24;
      g.strokeStyle = on ? '#fff8' : '#56626f';
      g.stroke();
    });
    if (on) this.halo(at, r * 2.7, c, 0.45);
  }
  private registers(s: View, trace: Trace | null): void {
    const l = this.lay,
      ev = s.beat?.kind === 'ev' ? s.beat.ev : null,
      e = ease(s.u),
      small = l.tall ? 5.2 : 4.6;
    for (const r of REGS) {
      const z = l.chip.z + ROW[r],
        hot = ev && !ev.d && (ev.r === r || (ev.t === 'swap' && r !== 'C')) ? ev : null,
        set = hot && (hot.t === 'copy' || hot.t === 'set'),
        after = hot && set && e > 0.5 ? hot.s : s.regs,
        n: Num = after[r],
        mark = r === 'B' && after.mark,
        dx = hot?.t === 'shl' ? -PITCH * e : hot?.t === 'shr' ? PITCH * e : 0,
        dz = hot?.t === 'swap' ? (r === 'A' ? 1 : -1) * (ROW.B - ROW.A) * e : 0,
        a = set ? Math.abs(1 - 2 * e) : 1,
        sign = (r === 'A' && s.regs.sa) || (r === 'B' && s.regs.sb && !mark);
      this.text([l.chip.x + 3.5, DIE_Y, z + 2.6], `レジスタ ${r}`, small, COL[r], { align: 'left', w: 700 });
      /* 印の説明は、ゆっくり再生のときだけ出す */
      if (mark && s.beat)
        this.text([l.chip.x + CHIP.w - 3.5, DIE_Y, z + 2.6], '小数点の位置の印', small * 0.92, '#9fb0be', {
          align: 'right',
        });
      else if (sign && !n.m.includes(14))
        this.text([l.chip.x + 36, DIE_Y, z + 2.6], '負', small, '#f0a898', { w: 700 });
      const some = !mark && n.e > 0 && n.m.some(Boolean);
      for (const [i, d] of n.m.entries()) {
        const out = (dx < 0 && i === 0) || (dx > 0 && i === N - 1) ? Math.max(0, 1 - 2.5 * e) : 1;
        this.digit(
          colX(l, i) + dx,
          z + dz,
          d,
          COL[r],
          a * out * (mark ? (s.beat ? 0.6 : 0.3) : 1),
          some && i === N - 1 - n.e,
          trace?.fresh[r][i] ?? 0,
        );
      }
    }
  }
  private adder(s: View, work: number): void {
    const l = this.lay,
      b = isAdd(s.beat) ? s.beat : null,
      st = b?.step ?? null,
      ev = b?.ev ?? null,
      { u } = s,
      z0 = l.chip.z + ROW.add,
      x0 = l.chip.x,
      fs = adderBoxes(l),
      fix = fs[4],
      sub = ev?.t === 'sub' || ev?.t === 'cmp',
      quick = !!b && b.dur < QUICK,
      done = (t: number): boolean => !!st && (quick || u > t),
      big = l.tall ? 1.1 : 1;
    this.text([x0 + 3.5, DIE_Y, z0 + 2.4], '加算器', 4.6 * big, COL.S, { align: 'left', w: 700 });
    if (work > 0) for (const f of fs) this.halo([f.x + f.w / 2, FA_Y, f.z + 14], 22, COL.S, 0.34 * work);
    if (b) {
      if (!quick) this.feed(b, u);
      this.columnMark(b.step.i, b.ev.r);
      this.columnMark(b.step.i, 'B');
    }
    for (let k = 0; k < 4; k++) {
      const f = fs[3 - k],
        cx = f.x + f.w / 2,
        ready = done(0.32 + k * 0.07),
        over = ready && st?.c[k + 1] === 1;
      this.lamp([f.x + 6, FA_Y, f.z + 4.6], done(0.2) && bit(st?.x ?? 0, k), COL[ev?.r ?? 'A'], 1.7);
      this.lamp([f.x + 13, FA_Y, f.z + 4.6], done(0.2) && bit(st?.yy ?? 0, k), COL.B, 1.7);
      this.text([cx, FA_Y, f.z + 12.6], '全加算器', 3.9, '#dbe4ec');
      this.text([f.x + f.w - 3, FA_Y, f.z + 21], String(1 << k), 4.2, '#9fb0be', { w: 700 });
      this.lamp([cx, FA_Y, f.z + 21], ready && bit(st?.raw ?? 0, k), COL.S, 2);
      /* 桁上がりは左の全加算器へ */
      this.carry(f.x - 0.5, f.x - 4, f.z + 21, over);
    }
    /* 一番下のビットへ入る 1（前のけたの桁上がりか、引き算で足す 1） */
    const cin = st?.c[0] === 1,
      r0 = fs[3].x + fs[3].w;
    this.carry(fix.x - 1, r0 + 0.5, fix.z + 21, cin);
    if (st)
      this.text([(r0 + fix.x) / 2, FA_Y, fix.z + 14.5], String(st.c[0]), 6, cin ? WHITE : '#8b98a5', {
        font: MONO,
        w: 700,
      });
    const add = done(0.6) ? (st?.fix ?? 0) : 0;
    this.text([fix.x + fix.w / 2, FA_Y, fix.z + 6], '補正', 4.6, '#dbe4ec');
    this.text(
      [fix.x + fix.w / 2, FA_Y, fix.z + 17],
      done(0.6) ? (add ? `+${add}` : '±0') : '—',
      9,
      add ? WHITE : '#7d8a96',
      {
        font: MONO,
        w: 700,
      },
    );
    /* 上のけたへ送る 1 */
    const out = done(0.62) && st?.carry === 1,
      o: P3 = [x0 + 11.5, DIE_Y, fs[0].z + 14.5];
    this.text([o[0], DIE_Y, fs[0].z + 4.6], sub ? '桁借り' : '桁上がり', 4.4, out ? WHITE : '#8b98a5');
    this.text(o, out ? '1' : '0', 11, out ? WHITE : '#5d6975', { font: MONO, w: 700 });
    if (out) this.halo(o, 11, WHITE, 0.35);
    /* 1 けたの答えをレジスタへ戻す */
    if (b && b.ev.t !== 'cmp' && !quick && u > 0.66) {
      const t = ease((u - 0.86) / 0.13),
        x = mix(fix.x + fix.w / 2, colX(l, b.step.i), t),
        z = mix(fix.z - 9, l.chip.z + ROW[b.ev.r] + 12, t);
      this.token([x, FA_Y, z], String(b.step.out), b.step.out, COL.S);
    }
  }
  private carry(x1: number, x2: number, z: number, on: boolean): void {
    this.line(
      [
        [x1, FA_Y, z],
        [x2, FA_Y, z],
      ],
      on ? WHITE : WIRE_OFF,
      on ? 2.6 : 1.3,
    );
  }
  /** 2 つのレジスタの 1 けたから加算器への線。引き算では、B のビットを加算器の手前で反転する */
  private feed(
    { ev, step: st }: { ev: { r: Reg; t: string }; step: { i: number; x: number; y: number; yy: number } },
    u: number,
  ): void {
    const l = this.lay,
      z0 = l.chip.z + ROW.add,
      fs = adderBoxes(l),
      a = clamp(u / 0.22);
    for (let k = 0; k < 4; k++) {
      const f = fs[3 - k],
        from = lampX(l, st.i, k),
        go = (r: Reg, x: number, lane: number, on: boolean, after: boolean): void => {
          const z = z0 + lane + k * 0.75,
            seg = (ps: V3[], v: boolean): void =>
              this.line(ps, v ? COL[r] : '#5b6a78', v ? 1.7 : 1, a * (v ? 0.95 : 0.5));
          seg(
            [
              [from, DIE_Y, l.chip.z + ROW[r] + 21],
              [from, DIE_Y, z],
              [x, DIE_Y, z],
            ],
            on,
          );
          seg(
            [
              [x, DIE_Y, z],
              [x, FA_Y, z0 + 14],
            ],
            after,
          );
        };
      go(ev.r, f.x + 6, 4.4, bit(st.x, k), bit(st.x, k));
      go('B', f.x + 13, 7.6, bit(st.y, k), bit(st.yy, k));
      if (ev.t !== 'add') this.text([f.x + 13, FA_Y, z0 + 12], '○', 4.4, '#dff4ff', { w: 700 });
    }
  }
  private token(at: V3, t: string, v: number | null, c: string): void {
    this.halo(at, 18, c, 0.45);
    this.on(at, (g) => {
      g.fillStyle = '#10161dee';
      g.strokeStyle = c;
      g.lineWidth = 0.9;
      g.beginPath();
      g.roundRect(-9, -8.6, 18, 17.2, 2.4);
      g.fill();
      g.stroke();
      g.fillStyle = WHITE;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = `700 10px ${MONO}`;
      g.fillText(t, 0, v === null ? 0.5 : -2.4);
      if (v === null) return;
      g.font = `700 5.6px ${MONO}`;
      g.fillStyle = c;
      g.fillText(bits(v), 0, 5.4);
    });
  }
  /** 押したキーから IC までの道。数字は A の右端、ほかのキーは IC の端まで */
  private way(key: Key): [P3, P3, P3] {
    const l = this.lay,
      k = this.boxes.find((q) => q.key === key) ?? this.boxes[0],
      gate: P3 = l.tall ? [k.x, DIE_Y, l.chip.z + CHIP.h] : [l.chip.x - 6, DIE_Y, k.z],
      goal: P3 = isDigit(key)
        ? [colX(l, N - 1), DIE_Y, l.chip.z + ROW.A + 12]
        : l.tall
          ? [k.x, DIE_Y, l.chip.z + CHIP.h - 10]
          : [l.chip.x + 10, DIE_Y, Math.max(k.z, l.chip.z + 10)];
    return [[k.x, KEY_Y, k.z], gate, goal];
  }
  private wire(key: Key, a: number): void {
    this.line(this.way(key), isDigit(key) ? COL.A : WHITE, 1.6, 0.55 * a);
  }
  private signal(b: Beat, u: number): void {
    const way = this.way(b.key),
      num = isDigit(b.key),
      t = ease(u * 1.1),
      [p, q, k] = t < 0.4 ? [way[0], way[1], t / 0.4] : [way[1], way[2], (t - 0.4) / 0.6];
    this.line(way, WHITE, 1.4, 0.5);
    this.token(
      [mix(p[0], q[0], k), FA_Y + 3, mix(p[2], q[2], k)],
      FACE[b.key],
      num ? Number(b.key) : null,
      num ? COL.A : WHITE,
    );
  }
}
/** 演算とエラーの記号の線。原点を中心に、上下 5 mm に収める。÷ の点は sign が打つ */
const SIGN: Readonly<Record<Op | 'E', string>> = {
  '+': 'M-4.4 0H4.4M0 -4.4V4.4',
  '-': 'M-4.4 0H4.4',
  '*': 'M-3.4 -3.4L3.4 3.4M3.4 -3.4L-3.4 3.4',
  '/': 'M-4.4 0H4.4',
  E: 'M3 -4.6H-3V4.6H3M-3 0H2.2',
};
function disc(g: G, r: number, c: string): void {
  g.fillStyle = c;
  g.beginPath();
  g.arc(0, 0, r, 0, 7);
  g.fill();
}
