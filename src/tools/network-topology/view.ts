/** 図の表示範囲と操作。拡大と移動、ノードとエッジの選択、エッジの接続と切断を担当する。描く内容は paint.ts */
import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import { clamp } from '@lib/num/clamp';
import { RM } from '@lib/ui/motion';
import type { Live } from './live';
import type { Edge, Net, XY } from './net';

export type Item = { k: 'n'; i: number } | { k: 'e'; e: Edge };
export type Tool = 'sel' | 'add' | 'del';
/** 余白 [上, 右, 下, 左] */
export type Pad = readonly [number, number, number, number];
interface Cam {
  x: number;
  y: number;
  s: number;
}
interface Drag {
  /** 押した位置と、前の位置 */
  p0: XY;
  last: XY;
  item: Item | null;
  moved: boolean;
}
/** 余白 pad の内側にグラフの全体が入る表示 */
export function fitCam(net: Net, W: number, H: number, [t, r, b, l]: Pad): Cam {
  const P = [...net.pos, ...net.edges.filter((e) => e.h).map((e) => net.on(e, 0.5))],
    X = P.map((p) => p[0]),
    Y = P.map((p) => p[1]),
    [x0, x1, y0, y1] = [Math.min(...X), Math.max(...X), Math.min(...Y), Math.max(...Y)],
    w = W - l - r,
    h = H - t - b,
    s = Math.max(1, Math.min(w / Math.max(0.2, x1 - x0), h / Math.max(0.2, y1 - y0)));
  return { s, x: l + w / 2 - (s * (x0 + x1)) / 2, y: t + h / 2 - (s * (y0 + y1)) / 2 };
}
/** 左上の消失率・TTL の凡例・マークの凡例の、図の左上から見た右端と下端 [px]（style.css の .nt-big・.nt-lg・.nt-mks） */
const LEGEND: readonly XY[] = [
  [199, 127],
  [164, 156],
  [77, 222],
];
/** 余白 pad で全体を入れたとき、左上の消失率か凡例にノードがかかるか */
export function hitsLegend(net: Net, W: number, H: number, pad: Pad): boolean {
  const c = fitCam(net, W, H, pad),
    r = NODE_R * (net.n > MANY ? 0.72 : 1);
  return net.pos.some(([x, y]) => LEGEND.some(([w, h]) => x * c.s + c.x < w + r && y * c.s + c.y < h + r));
}
export interface ViewHooks {
  paint(g: CanvasRenderingContext2D, v: View): void;
  /** 選んだものが変わった */
  onSelect(): void;
  /** エッジをつないだか切った */
  onEdit(): void;
  /** ノードを動かし終えた */
  onMove(): void;
}

const NODE_R = 12;
/** これより動いたら、押したのではなくドラッグとみなす [px] */
const SLOP = 4;
const ZOOM = [0.4, 12] as const;
/** ノードが多いグラフと狭い画面で、ノードを小さくする境目 */
const MANY = 30;
const NARROW = 490;
/** 全体が入る表示へ寄せる速さの時定数 [秒] */
const GLIDE_T = 0.085;
/** 曲がったエッジを折れ線にする区間の数 */
const CURVE_N = 20;

export class View {
  w = 0;
  h = 0;
  /** 図の上の部品をよける余白 */
  private pad: Pad = [30, 30, 30, 30];
  sel: Item | null = null;
  hov: Item | null = null;
  tool: Tool = 'sel';
  /** 組の表で指している送信元と宛先 */
  pair: readonly [number, number] | null = null;
  /** 接続と切断で先に選んだノードと、続けて選んだがつなげない（切れない）ノード */
  pend = -1;
  private bad = -1;
  private g: CanvasRenderingContext2D | null = null;
  private cam: Cam = { x: 0, y: 0, s: 1 };
  /** 前に余白を決めたときの図の大きさ */
  private size: XY = [0, 0];
  /** 全体が入る表示。拡大率はこの倍率との比で数える */
  private whole: Cam = { x: 0, y: 0, s: 1 };
  /** 寄せている途中の行き先 */
  private to: Cam | null = null;
  /** 全体が入る表示のままか。拡大や移動をしたら false */
  private auto = true;
  private dirty = true;
  private drag: Drag | null = null;
  private pinch = 0;
  private readonly pts = new Map<number, XY>();

  constructor(
    readonly cv: HTMLCanvasElement,
    public net: Net,
    public live: Live,
    private readonly hooks: ViewHooks,
  ) {
    new ResizeObserver(() => this.resize()).observe(cv);
    this.resize();
    this.bind();
  }

  private resize(): void {
    const { width, height } = this.cv.getBoundingClientRect();
    if (!width) return;
    this.w = width;
    this.h = height;
    this.g = fitContext(this.cv, width, height, pixelRatio(2));
    if (this.auto) this.showAll();
    this.dirty = true;
  }

  /** 次のフレームで描き直す */
  touch(): void {
    this.dirty = true;
  }

  /* ---------- 表示範囲 ---------- */
  private home(W = this.w, H = this.h): Cam {
    return fitCam(this.net, W, H, this.pad);
  }
  /** 全体が入る表示に戻す */
  showAll(): void {
    this.cam = this.whole = this.home();
    this.to = null;
    this.auto = true;
    this.dirty = true;
  }
  /** グラフか余白の変化に合わせる。全体が入る表示ならなめらかに寄せ、拡大や移動をした後なら動かさない */
  glide(): void {
    this.whole = this.home();
    if (this.auto) this.to = this.whole;
    this.dirty = true;
  }
  /**
   * 余白を変える。resized は図の大きさも変わったとき（全画面など）で、拡大や移動をした後でも、
   * 全体が入る表示との比を保って見え方を合わせる。元の大きさに戻すと、元の表示に戻る
   */
  fit(pad: Pad, resized: boolean): void {
    const { cam } = this,
      a = this.home(...this.size);
    this.pad = pad;
    this.size = [this.w, this.h];
    this.glide();
    if (this.auto || !resized) return;
    const b = this.whole,
      k = b.s / a.s;
    this.cam = { s: cam.s * k, x: b.x + (cam.x - a.x) * k, y: b.y + (cam.y - a.y) * k };
  }
  zoom(f: number, x = this.w / 2, y = this.h / 2): void {
    const { cam } = this,
      s = clamp(cam.s * f, this.whole.s * ZOOM[0], this.whole.s * ZOOM[1]),
      k = s / cam.s;
    this.cam = { s, x: x - (x - cam.x) * k, y: y - (y - cam.y) * k };
    this.release();
  }
  private release(): void {
    this.auto = false;
    this.to = null;
    this.dirty = true;
  }
  /** グラフの座標 → 画面の座標 */
  toScreen([x, y]: XY): XY {
    return [x * this.cam.s + this.cam.x, y * this.cam.s + this.cam.y];
  }
  private toNet([x, y]: XY): XY {
    return [(x - this.cam.x) / this.cam.s, (y - this.cam.y) / this.cam.s];
  }

  /* ---------- 当たり判定 ---------- */
  /** ノードの半径 [px] */
  get r(): number {
    const z = clamp(Math.sqrt(this.cam.s / this.whole.s), 0.6, 2.4);
    return NODE_R * z * (this.net.n > MANY ? 0.72 : 1) * (this.w < NARROW ? 0.8 : 1);
  }
  /** エッジの画面の上の点の並び */
  line(e: Edge): XY[] {
    const n = e.h ? CURVE_N : 1;
    return Array.from({ length: n + 1 }, (_, i) => this.toScreen(this.net.on(e, i / n)));
  }
  private hitNode([x, y]: XY): number {
    let best = -1,
      m = Math.max(this.r + 6, 14);
    this.net.pos.forEach((p, i) => {
      const [a, b] = this.toScreen(p),
        d = Math.hypot(a - x, b - y);
      if (d < m) {
        m = d;
        best = i;
      }
    });
    return best;
  }
  private hitEdge([x, y]: XY): Edge | null {
    let best: Edge | null = null,
      m = 8;
    for (const e of this.net.edges) {
      const L = this.line(e);
      for (let i = 1; i < L.length; i++) {
        const [ax, ay] = L[i - 1],
          dx = L[i][0] - ax,
          dy = L[i][1] - ay,
          t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1), 0, 1),
          d = Math.hypot(ax + dx * t - x, ay + dy * t - y);
        if (d < m) {
          m = d;
          best = e;
        }
      }
    }
    return best;
  }
  private hit(p: XY): Item | null {
    const i = this.hitNode(p);
    if (i >= 0) return { k: 'n', i };
    const e = this.hitEdge(p);
    return e && { k: 'e', e };
  }

  /* ---------- 操作 ---------- */
  select(s: Item | null): void {
    this.sel = s;
    this.dirty = true;
    this.hooks.onSelect();
  }
  setTool(t: Tool): void {
    this.tool = t;
    this.pend = this.bad = -1;
    this.dirty = true;
  }
  setNet(net: Net, live: Live, pad: Pad): void {
    this.pad = pad;
    this.net = net;
    this.live = live;
    this.sel = this.hov = this.pair = null;
    this.pend = this.bad = -1;
    this.showAll();
  }
  /** エッジを切る */
  cut(e: Edge): void {
    this.net.remove(e);
    if (this.sel?.k === 'e' && this.sel.e === e) this.select(null);
    this.edited();
  }
  private join(a: number, b: number): void {
    if (this.net.add(a, b)) this.edited();
  }
  private edited(): void {
    this.hov = null;
    this.live.edited();
    this.hooks.onEdit();
    this.glide();
    this.dirty = true;
  }

  private bind(): void {
    const c = this.cv;
    const at = (e: MouseEvent): XY => {
      const r = c.getBoundingClientRect();
      return [e.clientX - r.left, e.clientY - r.top];
    };
    c.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.zoom(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0018)), ...at(e));
      },
      { passive: false },
    );
    c.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      c.setPointerCapture(e.pointerId);
      const p = at(e);
      this.pts.set(e.pointerId, p);
      if (this.pts.size === 1) this.drag = { p0: p, last: p, item: this.hit(p), moved: false };
      else {
        this.drag = null;
        this.pinch = this.spread();
      }
      this.dirty = true;
    });
    c.addEventListener('pointermove', (e) => {
      const p = at(e);
      if (this.pts.has(e.pointerId)) {
        this.pts.set(e.pointerId, p);
        if (this.pts.size > 1) this.pinchMove();
        else this.dragMove(p);
      } else this.hov = this.hit(p);
      c.dataset.cur = this.cursor();
      this.dirty = true;
    });
    const up = (e: PointerEvent): void => {
      const D = this.drag;
      this.pts.delete(e.pointerId);
      this.drag = null;
      this.dirty = true;
      if (!D || e.type === 'pointercancel') return;
      if (D.moved) {
        if (D.item?.k !== 'n') return;
        if (this.tool === 'add') this.drop(D.item.i, D.last);
        else if (this.tool === 'sel') this.hooks.onMove();
      } else this.tap(D.item);
    };
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', up);
    c.addEventListener('pointerleave', () => {
      if (!this.drag) this.hov = null;
      this.dirty = true;
    });
    c.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || !this.key(e.key)) return;
      e.preventDefault();
      this.dirty = true;
    });
  }
  /** 矢印キーでノードを移り、Enter で押し、Esc で途中の接続と選択をやめる。使わないキーなら false */
  private key(k: string): boolean {
    const dir = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }[k];
    if (dir) this.hov = { k: 'n', i: this.next(dir) };
    else if (k === 'Enter' || k === ' ') this.tap(this.hov);
    else if (k === 'Escape' && (this.pend >= 0 || this.sel)) {
      if (this.pend < 0) this.select(null);
      this.pend = this.bad = -1;
    } else return false;
    return true;
  }
  /** 今のノードから見て、向き [x, y] にある最も近いノード */
  private next([dx, dy]: number[]): number {
    const cur = this.hov?.k === 'n' ? this.hov.i : this.sel?.k === 'n' ? this.sel.i : -1,
      P = this.net.pos;
    if (cur < 0) return 0;
    let best = cur,
      m = Number.POSITIVE_INFINITY;
    P.forEach(([x, y], i) => {
      const ax = x - P[cur][0],
        ay = y - P[cur][1],
        along = ax * dx + ay * dy,
        side = Math.abs(ax * dy - ay * dx),
        score = along + 2 * side;
      if (along > 1e-3 && side < 2 * along && score < m) {
        m = score;
        best = i;
      }
    });
    return best;
  }
  private spread(): number {
    const [a, b] = [...this.pts.values()];
    return Math.hypot(a[0] - b[0], a[1] - b[1]) || 1;
  }
  private pinchMove(): void {
    const [a, b] = [...this.pts.values()],
      d = this.spread();
    this.zoom(d / this.pinch, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
    this.pinch = d;
  }
  private dragMove(p: XY): void {
    const D = this.drag;
    if (!D) return;
    if (!D.moved && Math.hypot(p[0] - D.p0[0], p[1] - D.p0[1]) <= SLOP) return;
    D.moved = true;
    if (D.item?.k === 'n' && this.tool === 'add') this.hov = this.hit(p);
    else if (D.item?.k === 'n' && this.tool === 'sel') {
      this.net.pos[D.item.i] = this.toNet(p);
      this.net.bend();
    } else {
      this.cam.x += p[0] - D.last[0];
      this.cam.y += p[1] - D.last[1];
      this.release();
    }
    D.last = p;
  }
  /** ノード a から引いた線を放した */
  private drop(a: number, p: XY): void {
    const b = this.hitNode(p);
    if (b >= 0) this.join(a, b);
  }
  private tap(it: Item | null): void {
    const { tool, pend } = this;
    this.bad = -1;
    if (tool === 'del' && it?.k === 'e') this.cut(it.e);
    else if (tool !== 'sel' && it?.k === 'n') {
      /* 2 つのノードを順に押す。できない組なら、先のノードを選んだまま相手に目印を付ける */
      if (pend < 0) this.pend = it.i;
      else if (pend === it.i) this.pend = -1;
      else if (!this.can(pend, it.i)) this.bad = it.i;
      else {
        const e = this.net.find(pend, it.i);
        this.pend = -1;
        if (e) this.cut(e);
        else this.join(pend, it.i);
      }
    } else {
      this.pend = -1;
      this.select(it);
    }
  }
  /** 今の道具で、2 つのノードをつなげるか（切れるか） */
  private can(a: number, b: number): boolean {
    return a !== b && !this.net.find(a, b) === (this.tool === 'add');
  }
  private cursor(): string {
    const { drag, tool, hov } = this;
    if (drag?.moved && !(tool === 'add' && drag.item?.k === 'n')) return 'grabbing';
    if (tool === 'add') return hov?.k === 'n' ? 'cross' : 'grab';
    if (tool === 'del') return hov ? 'hand' : 'grab';
    return hov ? 'hand' : 'grab';
  }

  /** 接続と切断の途中の目印。from は先のノード、to は引いている線の先、target は相手のノード、ok はつなげるか（切れるか） */
  get rubber(): { from: number; to: XY | null; target: number; ok: boolean } | null {
    const D = this.drag,
      { pend, hov } = this;
    const mk = (from: number, to: XY | null, i: number) => {
      const target = i === from ? -1 : i;
      return { from, to, target, ok: target < 0 || this.can(from, target) };
    };
    if (this.tool === 'add' && D?.moved && D.item?.k === 'n') return mk(D.item.i, D.last, this.hitNode(D.last));
    return pend < 0 ? null : mk(pend, null, hov?.k === 'n' ? hov.i : this.bad);
  }

  /* ---------- 描画 ---------- */
  /** moving は図の中の計算が進んでいるか。止まっていて変わりがなければ描かない。dt は前のフレームからの時間 [秒] */
  draw(moving: boolean, dt: number): void {
    const { g, to } = this;
    if (!g || !(moving || this.dirty || to)) return;
    this.dirty = false;
    if (to) {
      const near =
        RM.matches || Math.abs(to.x - this.cam.x) + Math.abs(to.y - this.cam.y) + Math.abs(to.s - this.cam.s) < 0.5;
      if (near) this.to = null;
      const go = (k: keyof Cam): number =>
        near ? to[k] : this.cam[k] + (to[k] - this.cam[k]) * (1 - Math.exp(-dt / GLIDE_T));
      this.cam = { x: go('x'), y: go('y'), s: go('s') };
    }
    g.clearRect(0, 0, this.w, this.h);
    this.hooks.paint(g, this);
  }
}
