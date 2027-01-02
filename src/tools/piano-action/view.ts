/**
 * アクションの立体図。視点と部品の置き方を決めて描き（scene.ts・world.ts）、
 * 名前・接触の印・寸法線を 2D のキャンバスへ重ねる。WebGL を使えない間は、図を描かずに理由を出す
 */
import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import { GL_PAUSED, type GLNoticeEls, onContextLoss, showGLNotice } from '@lib/gfx/context-loss';
import { glFailText } from '@lib/gfx/gl';
import { ContextLostError } from '@lib/gfx/gl-program';
import type { M4, P3 } from '@lib/gfx/solid';
import { clamp } from '@lib/num/clamp';
import { perfNow } from '@lib/num/clock';
import type { FigureNotes } from '@lib/ui/figure-notes';
import { RM } from '@lib/ui/motion';
import { PARTS, partOf } from './build';
import { Camera, FOV, type Preset } from './camera';
import { type DimBox, dimFont, dimOf, dimShown, dimText, paintDim, placeDim } from './dims';
import { emphOf } from './focus';
import { contacts, type Force, type Mark, paintContacts, paintPush } from './marks';
import { pose, type Reg, type Rig } from './model';
import { Names } from './names';
import type { RegKey } from './params';
import { type Hit, listen } from './pointer';
import { type Cam, project, Scene, type Sel } from './scene';
import { spotsOf } from './spots';
import type { StageId } from './stages';
import { actZ, KEYS88, type Pedals, type Span, World } from './world';

/** 分解の度合いに掛ける、部品の動く長さ */
const BOOM = 1.12;
/** 選んだ部品と、指している部品の縁取りの色 */
const INK_ON: P3 = [1, 0.78, 0.3],
  INK_HOT: P3 = [1, 1, 1];
/** 弦の揺れの速さ [Hz] と、描くのをやめる幅 [mm] */
const SWING = 17,
  SWING_MIN = 0.03;
/** 解説の文が図の下の側に出る幅（figure-notes.css と同じ境目） */
const NARROW = 860;
const ALL: Span = { from: 0, to: KEYS88 - 1, hi0: 999, hi1: 999 };

/** 図に出す動き */
export interface State {
  /** 動いている鍵の姿勢 */
  move: Map<number, ArrayLike<number>>;
  /** 接触を示す鍵（選んでいる鍵）の力 */
  force: Force | null;
  /** ペダルで上げたダンパーの量 [mm] */
  lift: (n: number) => number;
  ped: Pedals;
}
export interface ViewEls extends GLNoticeEls {
  gl: HTMLCanvasElement;
  top: HTMLCanvasElement;
}
export interface ViewEvents {
  /** 描き直しを頼む */
  request: () => void;
  /** 鍵を押した・離した */
  key: (n: number, on: boolean, mouse: boolean) => void;
  /** 鍵でない所を押した */
  tap: (h: Hit | null) => void;
  /** マウスが動いた（図の左上からの px） */
  move: (x: number, y: number) => void;
  /** 視点が変わった */
  camera: () => void;
  /** 描けるようになった（初めと、GPU が復帰したとき） */
  ready: () => void;
}

export class View {
  readonly cam: Camera;
  /** 色分け・接触の印 */
  tint = false;
  marks = true;
  /** 指している整調の行と、見せている段階 */
  reg: RegKey | null = null;
  stage: StageId | null = null;
  readonly state: State = { move: new Map(), force: null, lift: () => 0, ped: { up: 0, rod: 0, side: 0 } };
  /** 重い端末で画素を減らす割合 */
  private res = 1;
  private scene: Scene | null = null;
  private world: World | null = null;
  private model: { rig: Rig; q0: ArrayLike<number>; reg: Reg; std: Rig } | null = null;
  private vp: M4 | null = null;
  private readonly names: Names;
  private readonly pluck = new Map<number, { t: number; a: number; tau: number }>();
  private hot: Hit | null = null;
  /** 直前に描いた接触の印（吹き出しに使う） */
  private touches: Mark[] = [];
  private gaps: number[] = [];
  private lastT = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly el: ViewEls,
    private readonly notes: FigureNotes,
    private readonly on: ViewEvents,
  ) {
    this.names = new Names(notes);
    this.cam = new Camera(() => notes.area(this.cam.w, this.cam.h));
    onContextLoss(el.gl, {
      lost: () => {
        this.scene = this.world = null;
        showGLNotice(el, GL_PAUSED);
        on.request();
      },
      restored: () => void this.start(),
    });
    /* GPU が落ちると、重ねる 2D のキャンバスも空になる */
    el.top.addEventListener('contextrestored', () => on.request());
    this.listen();
    new ResizeObserver(() => this.resize()).observe(el.view);
  }
  /** WebGL を用意する。使えなければ理由を出し、図のほかの操作はそのまま使える */
  async start(): Promise<void> {
    const { el } = this;
    try {
      const sc = new Scene(el.gl);
      await sc.init();
      const w = new World(sc);
      if (this.model) w.setRig(this.model.rig, this.model.q0, this.model.std);
      this.scene = sc;
      this.world = w;
      el.msg.hidden = true;
      el.view.classList.remove('nogl');
      this.names.clear();
      this.on.ready();
      this.on.request();
    } catch (e) {
      /* 準備の途中で文脈を失ったときは、失ったときのメッセージを残す */
      if (e instanceof ContextLostError) return;
      showGLNotice(el, glFailText(e, '立体図', '鍵盤・整調・計算結果・音は使えます。'));
    }
  }
  get ready(): boolean {
    return !!this.scene && !!this.model;
  }
  private resize(): void {
    const { cam, el } = this,
      w = el.view.clientWidth,
      h = el.view.clientHeight;
    if (!w || (w === cam.w && h === cam.h)) return;
    const jump = cam.w === 1 || Math.abs(cam.w - w) > 1;
    cam.w = w;
    cam.h = h;
    el.view.classList.toggle('pa-nar', w < NARROW);
    if (cam.preset) this.go(cam.preset, jump);
    this.on.request();
  }
  /** 整調と静止の姿勢を変える。std は標準の整調 */
  setRig(rig: Rig, q0: ArrayLike<number>, reg: Reg, std: Rig): void {
    this.model = { rig, q0, reg, std };
    this.world?.setRig(rig, q0, std);
    this.on.request();
  }

  /* ---------- 視点と見せ方 ---------- */
  go(p: Preset, now = false): void {
    this.cam.go(p, now);
    this.names.clear();
    this.on.camera();
    this.on.request();
  }
  follow(n: number): void {
    const old = this.cam.n;
    if (n === old) return;
    this.cam.follow(n);
    if (this.cam.one && this.hot?.n === old) this.hot = { ...this.hot, n };
    if (this.cam.moving) this.names.clear();
    this.on.request();
  }
  setOne(on: boolean): void {
    this.cam.one = on;
    this.on.request();
  }
  setBoom(b: number): void {
    this.cam.boom = b;
    this.cam.settle();
    this.names.clear();
    this.on.request();
  }
  zoom(k: number): void {
    this.cam.zoom(k);
    this.touched();
  }
  /** 自分で視点を動かした後、止まってから名前を置き直す */
  private touched(): void {
    this.on.camera();
    this.on.request();
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.names.clear();
      this.on.request();
    }, 160);
  }
  private listen(): void {
    const { cam, el } = this;
    listen(el.top, {
      pick: (u, v) => {
        const h = this.scene?.pick(u, v);
        return h ? { id: PARTS[h.part].id, n: h.n } : null;
      },
      rotate: (a, e) => {
        cam.rotate(a, e);
        this.touched();
      },
      pan: (x, y) => {
        cam.pan(x, y);
        this.touched();
      },
      zoom: (k, at) => {
        cam.zoom(k, at);
        this.touched();
      },
      home: () => this.go('ob'),
      key: this.on.key,
      tap: this.on.tap,
      hover: (h) => {
        if (h?.id === this.hot?.id && h?.n === this.hot?.n) return;
        this.hot = h;
        this.on.request();
      },
      move: (e) => {
        const r = el.view.getBoundingClientRect();
        this.on.move(e.clientX - r.left, e.clientY - r.top);
      },
      busy: () => this.state.move.size > 0,
    });
  }

  /* ---------- 弦 ---------- */
  /** 弦を揺らす。v はハンマーの速さ [m/s]。押し付けられた弦は短く揺れる */
  ring(n: number, v: number, blocked: boolean): void {
    this.pluck.set(n, { t: perfNow(), a: Math.min(1.5, 0.35 + v * 0.25), tau: blocked ? 0.06 : 0.9 });
    this.on.request();
  }
  /** ダンパーで弦を止める */
  hush(n: number): void {
    const p = this.pluck.get(n);
    if (p) p.tau = 0.05;
  }
  /** 今の弦のずれ [mm]。動きを減らす設定では揺らさない */
  private swing(now: number): Map<number, number> {
    const o = new Map<number, number>();
    for (const [n, p] of this.pluck) {
      const t = (now - p.t) / 1000,
        a = p.a * Math.exp(-Math.max(0, t) / p.tau);
      if (RM.matches || a < SWING_MIN) this.pluck.delete(n);
      else o.set(n, a * Math.sin(t * 2 * Math.PI * SWING));
    }
    return o;
  }

  /* ---------- 描く ---------- */
  /** 1 コマ描く。続けて描く必要があれば true */
  draw(dt: number, now: number): boolean {
    const { cam, notes, state } = this,
      { moving } = cam;
    let busy = cam.step(dt, () => this.on.camera());
    /* 動き始めに決めた名前の位置は、着いた視点では重なる */
    if (moving && !cam.moving) this.names.clear();
    const open = notes.open;
    if (notes.step(dt)) busy = true;
    if (notes.open !== open && cam.preset && !cam.moving) {
      cam.settle();
      this.names.clear();
    }
    const pluck = this.swing(now);
    if (pluck.size) busy = true;
    if (!this.scene || !this.world || !this.model) {
      this.blank();
      return busy;
    }
    const near = cam.boom < 0.02;
    this.world.place({
      span: this.span(),
      move: state.move,
      lift: state.lift,
      one: cam.one ? cam.n : null,
      ped: state.ped,
      pluck,
      strings: near,
    });
    const px = pixelRatio(2) * this.res,
      half = (cam.now.r / FOV) * Math.max(1, cam.w / cam.h);
    this.vp = this.scene.draw(Math.round(cam.w * px), Math.round(cam.h * px), {
      cam: this.shot(),
      tint: this.tint,
      boom: cam.boom * BOOM,
      lit: { c: cam.now.t, r: clamp(half * 1.5, 160, 900) },
      sel: this.reg ? null : this.selected(px),
      emph: emphOf(cam.n, this.reg, this.stage),
    });
    this.over();
    if (busy || state.move.size) this.pace(now);
    else this.gaps.length = 0;
    return busy;
  }
  /** 図を描けない間、重ねたものを消す */
  private blank(): void {
    const { cam, el } = this;
    this.vp = null;
    this.touches = [];
    this.notes.place([]);
    fitContext(el.top, cam.w, cam.h, pixelRatio(2))?.clearRect(0, 0, cam.w, cam.h);
  }
  private shot(): Cam {
    const { cam } = this,
      a = this.notes.area(cam.w, cam.h),
      { r, t } = cam.now;
    return {
      eye: cam.eye,
      to: t,
      f: FOV,
      sh: [(a.x * 2 + a.w) / cam.w - 1, 1 - (a.y * 2 + a.h) / cam.h],
      near: Math.max(8, r * 0.12),
      far: r * 3 + 1600,
    };
  }
  /** 縁取る部品。指している部品を先にし、なければ解説を出している部品 */
  private selected(px: number): Sel | null {
    const now = this.notes.now,
      on = !!now && (!this.hot || this.hot.id === now),
      d = partOf(on ? now : (this.hot?.id ?? ''));
    if (!d) return null;
    return {
      part: d.no,
      n: on ? this.cam.n : (this.hot?.n ?? -1),
      body: d.body,
      ink: on ? INK_ON : INK_HOT,
      w: 2.4 * px,
      a: on ? 1 : 0.8,
    };
  }
  /** 見せる鍵の範囲 */
  private span(): Span {
    const { cam } = this,
      { n } = cam;
    if (cam.one) return { from: n, to: n, hi0: n, hi1: n };
    const from = cam.cut ? Math.min(n, ...this.state.move.keys()) : 0,
      /* 1 px が何 mm か。遠くから見るときは、どの鍵も粗い形で描く */
      mm = 1 / cam.mm;
    if (mm > 1.15) return { ...ALL, from };
    const far = (i: number) => Math.abs(actZ(i) - cam.now.t[2]);
    let to = ALL.to;
    if (cam.cut) {
      const reach = Math.max(170, mm * cam.h * 1.2);
      while (to > from + 6 && far(to) > reach) to--;
    }
    let hi0 = KEYS88,
      hi1 = -1;
    for (let i = from; i <= to; i++)
      if (far(i) < 95) {
        hi0 = Math.min(hi0, i);
        hi1 = i;
      }
    return { from, to, hi0, hi1 };
  }
  /** 重い端末では画素を減らす */
  private pace(now: number): void {
    const d = now - this.lastT;
    this.lastT = now;
    if (d > 200 || d < 1) return;
    this.gaps.push(d);
    if (this.gaps.length < 24) return;
    const mid = this.gaps.sort((a, b) => a - b)[12];
    this.gaps = [];
    if (mid > 26) this.res = Math.max(0.5, this.res * 0.8);
  }

  /* ---------- 図に重ねるもの ---------- */
  private xy(p: P3): [number, number] {
    return this.vp ? project(this.vp, p, this.cam.w, this.cam.h) : [0, 0];
  }
  private over(): void {
    const { cam, el, model, reg, state } = this,
      g = fitContext(el.top, cam.w, cam.h, pixelRatio(2));
    if (!g || !model) return;
    g.clearRect(0, 0, cam.w, cam.h);
    this.touches = [];
    const z = actZ(cam.n) - state.ped.side;
    if (state.force && this.marks && cam.mm > 1 && cam.boom < 0.05) {
      const P = pose(state.force.q),
        at = (x: number, y: number) => this.xy([x, y, z]),
        s = clamp(cam.mm / 2.2, 0.75, 1.5);
      this.touches = contacts(P, model.rig, state.force.fn, at);
      g.globalAlpha = reg ? 0.15 : 1;
      paintContacts(g, this.touches, s);
      paintPush(g, P, state.force.push, at, s);
      g.globalAlpha = 1;
    }
    const dim = this.dim(g, z);
    this.label(dim);
    g.globalAlpha = reg ? 0.28 : 1;
    this.notes.paint(g);
    g.globalAlpha = 1;
    if (dim) paintDim(g, dim, this.font);
  }
  private get font(): string {
    return dimFont(getComputedStyle(this.el.view).getPropertyValue('--mono') || 'sans-serif');
  }
  /** 指している整調の行の寸法線 */
  private dim(g: CanvasRenderingContext2D, z: number): DimBox | null {
    const { cam, model, reg } = this;
    if (!reg || !model || !dimShown(cam)) return null;
    /* 描いた計算の整調に合わせる */
    const v = model.reg[reg] * 1000,
      d = dimOf(reg, v, model.rig, model.q0);
    if (!d) return null;
    const text = dimText(reg, v);
    g.font = this.font;
    return placeDim(
      d,
      reg,
      text,
      z,
      (p) => this.xy(p),
      this.notes.area(cam.w, cam.h),
      cam.w,
      g.measureText(text).width,
    );
  }
  private label(dim: DimBox | null): void {
    const { cam, model, state } = this;
    if (!model) return;
    if (!this.notes.on) {
      this.names.place(null);
      return;
    }
    const boom = cam.boom * BOOM,
      q = state.move.get(cam.n) ?? model.q0,
      points = (list: ReturnType<typeof spotsOf>) =>
        new Map(
          list
            .filter((s) => !s.none && (cam.boom < 0.02 || s.id !== 'string'))
            .map((s) => [s.id, this.xy(s.p)] as const),
        );
    this.names.place({
      w: cam.w,
      h: cam.h,
      area: this.notes.area(cam.w, cam.h),
      boom: cam.boom,
      mm: cam.mm,
      now: points(spotsOf(cam.n, q, boom, state.lift(cam.n))),
      rest: points(spotsOf(cam.n, model.q0, boom)),
      bulk: () => spotsOf(cam.n, q, boom, 0, true).map((s) => this.xy(s.p)),
      dim: dim?.box ?? null,
      key: `${cam.w}|${cam.h}|${cam.one ? '' : cam.n}|${dim?.text ?? ''}`,
    });
  }
  /** 力を伝えている接触のうち、点に近いもの */
  contactAt(x: number, y: number, reach: number): Mark | null {
    let best: Mark | null = null,
      near = reach;
    for (const m of this.touches) {
      const d = Math.hypot(m.x - x, m.y - y);
      if (d < near) {
        near = d;
        best = m;
      }
    }
    return best;
  }

  /* ---------- 段階の小さな絵 ---------- */
  /** 姿勢 q を w × h の小さな絵に描く。描けなければ null */
  thumb(q: ArrayLike<number>, stage: StageId, w: number, h: number): HTMLCanvasElement | null {
    const { scene, world, cam } = this;
    if (!scene || !world || !this.model) return null;
    const { n } = cam,
      t: P3 = [-142, 92, actZ(n)],
      r = FOV * Math.max((132 * h) / w, 96),
      a = (9 * Math.PI) / 180,
      e = (5 * Math.PI) / 180;
    world.place({
      span: { from: n, to: n, hi0: n, hi1: n },
      move: new Map([[n, q]]),
      lift: () => 0,
      one: n,
      ped: { up: 0, rod: 0, side: 0 },
    });
    scene.draw(w, h, {
      cam: {
        eye: [t[0] + r * Math.sin(a) * Math.cos(e), t[1] + r * Math.sin(e), t[2] + r * Math.cos(a) * Math.cos(e)],
        to: t,
        f: FOV,
        near: 60,
        far: 4000,
      },
      tint: this.tint,
      lit: { c: t, r: 200 },
      emph: emphOf(n, null, stage),
    });
    const o = document.createElement('canvas');
    o.width = w;
    o.height = h;
    o.getContext('2d')?.drawImage(scene.cv, 0, 0);
    return o;
  }
}
