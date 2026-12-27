/**
 * 管と鍵盤の図。実際のコンソールと同じく、第 2 手鍵盤・第 1 手鍵盤を上下に重ね、ペダルを一番下に置いて、3 つの鍵盤を
 * 同時に描く（押している鍵は赤）。その上に、鍵盤ごとの管をオルガンの正面の形に立てる（管の長さと太さは実際に比例させ、
 * 図に収まるように鍵盤ごとに縮める）。配置と描画は fig-scene.ts と fig-pipe.ts が担当する。
 * 管は鍵の真上に並ばないので、鍵を指すとその管に、管を指すとその鍵にもマークを付ける。
 * 鳴っている管には、管の中の音圧の分布（定在波）を描く。残像は振れる範囲、スローは瞬間の分布。
 * 鍵を押したまま動かすとグリッサンドになる（押し始めた鍵盤の中で。ポインタごとに別々に動く）
 */

import { isBlack } from '@lib/music/note';
import { svgEl } from '@lib/ui/dom';
import { svgPt } from '@lib/ui/svg-point';
import { bodyPath, footPath, type Mat, type Placed } from './fig-pipe';
import { keyRect as rectOf, type Scene, sceneOf } from './fig-scene';
import { type Div, divOf } from './stops';

/** 分布を描く点の数・残像の位相の数・倍音の数 */
const PTS = 28,
  PHASES = 8,
  HARM = 12;
/** 弁を閉じてから、鳴っている管のマークを消すまでの時間 [s] */
const OFF_S = 0.08;
/** 弾いた口から広がる輪 */
const RIP_S = 0.5,
  RIP_R = 22;

/** 1 本の管の形 */
export interface PipeGeo {
  /** 管の長さ（口の上端から） [m]・内径 [m]（リード管は先端の内径と、リード側の内径） */
  l: number;
  d: number;
  d0?: number;
  kind: 'open' | 'stopped' | 'cone' | 'cyl';
  /** 鳴らすモード（ハーモニック・フルートは 2。省くと 1） */
  mode?: number;
}

/** 鳴っている管 */
export interface Sounding {
  /** 鍵の位置の何番目の管か（ミクスチュアは複数） */
  slot: number;
  /** 基本周波数 [Hz]・倍音ごとの管の中の音圧の振幅（最大で 1）と位相 */
  f: number;
  amp: readonly number[];
  ph: readonly number[];
  /** 弁を開いた時刻・閉じた時刻 [s]（閉じていなければ Infinity）と、立ち上がりの時定数 [s] */
  t0: number;
  t1: number;
  rise: number;
}

export interface KeysOpt {
  onKey(div: Div, key: number, down: boolean): void;
  now(): number;
}

const el = <K extends keyof SVGElementTagNameMap>(tag: K, cls: string, parent: Element): SVGElementTagNameMap[K] => {
  return svgEl(tag, { class: cls }, parent);
};
const kk = (d: Div, key: number) => `${d}:${key}`;

/** 1 つの鍵とその管のマーク */
interface Mark {
  key: SVGRectElement;
  pipe: SVGPathElement;
  at: { div: Div; key: number } | null;
}

/** 鍵盤 1 つの管の列 */
interface Rank {
  div: Div;
  /** 鍵盤の範囲（MIDI の番号） */
  lo: number;
  hi: number;
  /** 鍵ごとの管（ミクスチュアは複数）と、図の中の位置 */
  pipes: PipeGeo[][];
  placed: Placed[][];
  mat: Mat;
  /** 鳴っている管（鍵 → 列） */
  snd: Map<number, Sounding[]>;
  g: SVGGElement;
  title: SVGTextElement;
}

export class Keys {
  private sc: Scene = sceneOf(false);
  private compact = false;
  private readonly ranks: Rank[];
  private exag = 1;
  private mode: 'blur' | 'slow' = 'blur';
  private slow = 50;
  private readonly down = new Set<string>();
  private rips: { x: number; y: number; t0: number }[] = [];
  private readonly gBack: SVGGElement;
  private readonly gFront: SVGGElement;
  private readonly gCore: SVGPathElement;
  private readonly gFoot: SVGPathElement;
  private readonly gVib: SVGPathElement;
  private readonly gRip: SVGGElement;
  private readonly gKeys: SVGGElement;
  private readonly gLbl: SVGGElement;
  private readonly keyEls = new Map<string, SVGGElement>();
  /** マウスで指している鍵と、矢印キーで選んでいる鍵のマーク（鍵の矩形と、その鍵の管） */
  private readonly hover: Mark;
  private readonly cursor: Mark;
  private raf = 0;
  private cur: { div: Div; key: number } = { div: 'I', key: 60 };
  /** ポインタごとに押している鍵と、押し始めたのが管の図か（なぞる範囲は押し始めた鍵盤の段か、管の図の中だけ） */
  private readonly ptr = new Map<number, { div: Div; key: number; pipe: boolean }>();

  constructor(
    readonly svg: SVGSVGElement,
    private readonly opt: KeysOpt,
  ) {
    svg.setAttribute('viewBox', `0 0 ${this.sc.w} ${this.sc.h}`);
    this.gBack = el('g', 'og-back', svg);
    const gs = this.sc.rows.map(() => el('g', 'og-st', svg));
    this.gFront = el('g', 'og-front', svg);
    this.ranks = this.sc.rows.map((r, i) => {
      const { lo, hi } = divOf(r.div);
      return {
        div: r.div,
        lo,
        hi,
        pipes: [],
        placed: [],
        mat: 'tin',
        snd: new Map(),
        g: gs[i],
        title: el('text', 'kb-t', svg),
      };
    });
    this.gCore = el('path', 'og-core', svg);
    this.gFoot = el('path', 'og-foot', svg);
    this.gVib = el('path', 'og-v', svg);
    this.gRip = el('g', 'og-rips', svg);
    this.gLbl = el('g', 'og-lbls', svg);
    this.gKeys = el('g', 'og-keys', svg);
    const mark = (cls: string): Mark => ({
      key: el('rect', cls, svg),
      pipe: el('path', `${cls} og-mp`, svg),
      at: null,
    });
    this.hover = mark('og-hv');
    this.cursor = mark('og-cur');
    this.showMark(this.hover, null);
    this.showMark(this.cursor, null);
    this.drawScene();
    this.bind();
  }

  /* ---------- 座標 ---------- */
  private rankOf(d: Div): Rank {
    return this.ranks.find((r) => r.div === d) ?? this.ranks[0];
  }
  private rowOf(d: Div) {
    return this.sc.rows.find((r) => r.div === d) ?? this.sc.rows[0];
  }
  private keyRect(d: Div, key: number): [number, number, number, number] {
    return rectOf(this.rowOf(d), key);
  }

  /* ---------- 設定 ---------- */
  /** 鍵盤 div の列の、鍵ごとの管 */
  setRank(div: Div, pipes: PipeGeo[][], mat: Mat): void {
    const r = this.rankOf(div);
    r.pipes = pipes;
    r.mat = mat;
    r.snd.clear();
    this.drawStatic(r);
    this.kick();
  }
  /** 狭い画面向けに管を短くする・戻す。押している鍵と鳴っている管はそのまま */
  setCompact(on: boolean): void {
    if (on === this.compact) return;
    this.compact = on;
    this.sc = sceneOf(on);
    this.svg.setAttribute('viewBox', `0 0 ${this.sc.w} ${this.sc.h}`);
    for (const r of this.ranks) this.drawStatic(r);
    this.rips = [];
    /* 鍵の位置が変わるので、マウスで指しているマークは消す。矢印キーで選んだ鍵のマークは、drawStatic が新しい位置へ移している */
    this.showMark(this.hover, null);
    this.drawScene();
    for (const k of this.down) this.keyEls.get(k)?.classList.add('on');
    this.center();
    this.kick();
  }
  /** 狭い画面では、図の中央（2 つの手鍵盤の管と名前）が見える所から始める */
  private center(): void {
    const box = this.svg.parentElement;
    if (box) box.scrollLeft = (box.scrollWidth - box.clientWidth) / 2;
  }
  /** 列の上に書く名前。off なら列を薄くする（鍵盤のストップがすべて切れている） */
  setTitle(div: Div, s: string, off: boolean): void {
    const r = this.rankOf(div);
    if (r.title.textContent !== s) r.title.textContent = s;
    r.title.classList.toggle('off', off);
    r.g.classList.toggle('off', off);
  }
  setExag(k: number): void {
    this.exag = k;
    this.kick();
  }
  setMode(m: 'blur' | 'slow'): void {
    this.mode = m;
    this.kick();
  }
  setSlow(n: number): void {
    this.slow = n;
    this.kick();
  }
  /** 鍵盤 div の鍵 key を押している（赤く塗る） */
  setDown(div: Div, key: number, on: boolean): void {
    const k = kk(div, key);
    if (on) this.down.add(k);
    else this.down.delete(k);
    this.keyEls.get(k)?.classList.toggle('on', on);
  }
  /** 鍵盤 div の列の鍵 key の管を鳴らす（同じ鍵の前の音は置きかえる） */
  set(div: Div, key: number, s: Sounding[]): void {
    if (!s.length) return;
    const r = this.rankOf(div);
    r.snd.set(key, s);
    const p = r.placed[key - r.lo]?.[0];
    if (p) this.rips.push({ x: p.x, y: p.mouth, t0: s[0].t0 });
    this.kick();
  }
  /** 鍵盤 div の列の鍵 key の弁を時刻 t に閉じる */
  release(div: Div, key: number, t: number): void {
    for (const s of this.rankOf(div).snd.get(key) ?? []) if (s.t1 > t) s.t1 = t;
    this.kick();
  }
  /** 管の振動と、押している鍵のマークを消す */
  clear(): void {
    for (const r of this.ranks) r.snd.clear();
    for (const k of this.down) this.keyEls.get(k)?.classList.remove('on');
    this.down.clear();
    this.kick();
  }

  /* ---------- 描画 ---------- */
  private drawStatic(r: Rank): void {
    r.placed = this.sc.place(r.div, r.pipes);
    r.g.innerHTML = this.sc.rank(r.div, r.placed, r.mat);
    for (const m of [this.hover, this.cursor]) if (m.at?.div === r.div) this.showMark(m, m.at);
  }

  /** 管のほかの動かない図と、名前・ラベル・鍵 */
  private drawScene(): void {
    const { sc } = this;
    this.gBack.innerHTML = sc.back();
    this.gFront.innerHTML = sc.front();
    const label = ([x, y]: [number, number], s: string, on: boolean) =>
      `<rect class="kb-l${on ? ' on' : ''}" x="${x - 14}" y="${y - 12}" width="28" height="24" rx="4"/>` +
      `<text class="kb-lt${on ? ' on' : ''}" x="${x}" y="${y + 4.5}" text-anchor="middle">${s}</text>`;
    let h = '';
    for (const r of this.ranks) {
      const { short } = divOf(r.div),
        t = sc.title(r.div),
        tg = sc.tag(r.div);
      r.title.setAttribute('x', String(t.x));
      r.title.setAttribute('y', String(t.y));
      h += label(tg.pipes, short, true) + label(tg.keys, short, false);
    }
    this.gLbl.innerHTML = h;
    this.gKeys.replaceChildren();
    this.keyEls.clear();
    this.drawKeys();
  }

  private drawKeys(): void {
    for (const r of this.sc.rows) {
      const { lo, hi } = divOf(r.div),
        g = el('g', `kb og-kb-${r.div}`, this.gKeys),
        order = [];
      for (let k = lo; k <= hi; k++) if (!isBlack(k)) order.push(k);
      for (let k = lo; k <= hi; k++) if (isBlack(k)) order.push(k);
      for (const k of order) {
        const e = el('g', isBlack(k) ? 'kk b' : 'kk w', g);
        e.dataset.k = kk(r.div, k);
        e.innerHTML = this.sc.key(r.div, k, this.keyRect(r.div, k));
        if (k % 12 === 0) {
          const [x, , w] = this.keyRect(r.div, k);
          e.insertAdjacentHTML(
            'beforeend',
            `<text class="kb-n" x="${(x + w / 2).toFixed(1)}" y="${r.y + r.wh - 8}" text-anchor="middle">C${k / 12 - 1}</text>`,
          );
        }
        this.keyEls.set(kk(r.div, k), e);
      }
    }
  }

  private kick(): void {
    if (!this.raf) this.raf = requestAnimationFrame(() => this.frame());
  }

  private frame(): void {
    this.raf = 0;
    const now = this.opt.now();
    let d = '',
      core = '',
      foot = '';
    let sounding = false;
    for (const r of this.ranks) {
      for (const [key, list] of r.snd) {
        let alive = false;
        for (const s of list) {
          const p = this.drawPipe(r, key, s, now);
          if (p !== null) {
            d += p;
            const q = p && r.placed[key - r.lo]?.[s.slot];
            /* 弁を閉じた管のマークは、音圧が見えなくなる前に消す */
            if (q && now < s.t1 + OFF_S) {
              core += bodyPath(q);
              foot += footPath(q, r.mat);
            }
            alive = true;
          }
        }
        if (!alive) r.snd.delete(key);
      }
      if (r.snd.size) sounding = true;
    }
    this.gCore.setAttribute('d', core);
    this.gFoot.setAttribute('d', foot);
    this.gVib.setAttribute('d', d);
    this.gVib.classList.toggle('band', this.mode !== 'slow');
    const rip = this.drawRips(now);
    if (sounding || rip) this.raf = requestAnimationFrame(() => this.frame());
  }

  private drawRips(now: number): boolean {
    this.rips = this.rips.filter((r) => now - r.t0 < RIP_S);
    let h = '';
    for (const r of this.rips) {
      const u = Math.max(0, now - r.t0) / RIP_S;
      if (now < r.t0) continue;
      h += `<circle class="og-rip" cx="${r.x.toFixed(1)}" cy="${r.y.toFixed(1)}" r="${(2 + RIP_R * u ** 0.6).toFixed(1)}" opacity="${(1 - u).toFixed(3)}"/>`;
    }
    if (this.gRip.innerHTML !== h) this.gRip.innerHTML = h;
    return this.rips.length > 0;
  }

  /**
   * 管の中の音圧の分布（第 m 倍音、u は口・リードの側からの位置 0〜1）。開管は両端が圧力の節で sin(mπu)
   * （第 2 モードで鳴らすハーモニック・フルートは sin(2mπu)）、
   * 閉管は口が節で閉じた端が腹の sin(mπu/2)（m が奇数のときが共鳴）、円筒の共鳴管はリードの側が腹で cos(mπu/2)、
   * 円錐は頂点から測った距離 r で sin(mπr)/(mπr)（リードの側は頂点を切り取った位置 r = 0.08）
   */
  private shape(g: PipeGeo, m: number, u: number): number {
    if (g.kind === 'open') return Math.sin(m * (g.mode ?? 1) * Math.PI * u);
    if (g.kind === 'stopped') return Math.sin((m * Math.PI * u) / 2);
    if (g.kind === 'cyl') return Math.cos((m * Math.PI * u) / 2);
    const r = 0.08 + 0.92 * u;
    return Math.sin(m * Math.PI * r) / (m * Math.PI * r);
  }

  /** 鳴っている管の path。消えたら null */
  private drawPipe(r: Rank, key: number, s: Sounding, now: number): string | null {
    const p = r.placed[key - r.lo]?.[s.slot];
    if (!p) return null;
    const t = now - s.t0;
    if (t < 0) return '';
    const env = (1 - Math.exp(-t / s.rise)) * (now > s.t1 ? Math.exp(-(now - s.t1) / 0.04) : 1);
    if (env < 2e-3 && now > s.t1) return null;
    const { x, w, g, len } = p,
      /* 細い管では見える幅まで広げる。隣の管に重ならないように、管の太さは超えない */
      half = Math.max(Math.min(2.4, w / 2), (w + p.w0) * 0.22) * this.exag,
      bot = p.mouth,
      ys = (j: number) => (bot - (j / PTS) * len).toFixed(1),
      nh = Math.min(HARM, s.amp.length),
      val = (to: number) => {
        const out = new Float64Array(PTS + 1);
        for (let h = 0; h < nh; h++) {
          const a = s.amp[h];
          if (!a) continue;
          const m = h + 1,
            c = a * Math.cos(2 * Math.PI * m * s.f * to + s.ph[h]);
          for (let j = 0; j <= PTS; j++) out[j] += c * this.shape(g, m, j / PTS);
        }
        return out;
      };
    let d = '';
    if (this.mode === 'slow') {
      const v = val(t / this.slow);
      for (let j = 0; j <= PTS; j++) d += `${j ? 'L' : 'M'}${(x + v[j] * env * half).toFixed(1)} ${ys(j)}`;
    } else {
      const T1 = 1 / s.f,
        hi = new Float64Array(PTS + 1).fill(-Infinity),
        lo = new Float64Array(PTS + 1).fill(Infinity);
      for (let p = 0; p < PHASES; p++) {
        const v = val(t + (p / PHASES) * T1);
        for (let j = 0; j <= PTS; j++) {
          if (v[j] > hi[j]) hi[j] = v[j];
          if (v[j] < lo[j]) lo[j] = v[j];
        }
      }
      for (let j = 0; j <= PTS; j++) d += `${j ? 'L' : 'M'}${(x + hi[j] * env * half).toFixed(1)} ${ys(j)}`;
      for (let j = PTS; j >= 0; j--) d += `L${(x + lo[j] * env * half).toFixed(1)} ${ys(j)}`;
      d += 'Z';
    }
    return d;
  }

  /* ---------- 操作 ---------- */
  /** 点 (x, y) の鍵（鍵盤の鍵か、列の管） */
  private hit(x: number, y: number): { div: Div; key: number } | null {
    for (const r of this.sc.rows) {
      if (y < r.y || y > r.y + r.wh || x < r.x0 || x > r.x1) continue;
      const { lo, hi } = divOf(r.div);
      if (y <= r.y + r.bh)
        for (let k = lo; k <= hi; k++) {
          if (!isBlack(k)) continue;
          const [bx, , bw] = this.keyRect(r.div, k);
          if (x >= bx && x <= bx + bw) return { div: r.div, key: k };
        }
      for (let k = lo; k <= hi; k++) {
        if (isBlack(k)) continue;
        const [wx, , ww] = this.keyRect(r.div, k);
        if (x >= wx && x <= wx + ww) return { div: r.div, key: k };
      }
      return null;
    }
    /* 管: 足の下端から管の先まで。点に最も近い管の鍵 */
    for (const rk of this.ranks) {
      const k = this.nearest(rk, x, y);
      if (k !== null) return { div: rk.div, key: k };
    }
    return null;
  }
  /** 点 (x, y) にある管の鍵。any なら高さを問わず、最も近い管 */
  private nearest(r: Rank, x: number, y: number, any = false): number | null {
    let best: number | null = null,
      bd = any ? Infinity : 9;
    r.placed.forEach((ps, i) => {
      for (const p of ps) {
        if (!any && (y > p.base || y < p.mouth - p.len - 6)) continue;
        const d = Math.max(0, Math.abs(x - p.x) - p.w / 2);
        if (d < bd) {
          bd = d;
          best = i + r.lo;
        }
      }
    });
    return best;
  }

  /**
   * なぞっている点 (x, y) の鍵。押し始めた鍵盤の段の中だけで探す（上下の段へ移らない。段の外は段の端に寄せ、
   * 左右の端より外は端の鍵）。管の図で押し始めたら、その列の管の並びで探す
   */
  private slide(s: { div: Div; pipe: boolean }, x: number, y: number): number {
    const { lo, hi } = divOf(s.div);
    if (s.pipe) return this.nearest(this.rankOf(s.div), x, y, true) ?? lo;
    const r = this.rowOf(s.div),
      xx = Math.min(r.x1 - 0.5, Math.max(r.x0 + 0.5, x)),
      yy = Math.min(r.y + r.wh - 0.5, Math.max(r.y + 0.5, y));
    if (yy <= r.y + r.bh)
      for (let k = lo; k <= hi; k++) {
        if (!isBlack(k)) continue;
        const [bx, , bw] = this.keyRect(s.div, k);
        if (xx >= bx && xx <= bx + bw) return k;
      }
    for (let k = lo; k <= hi; k++) {
      if (isBlack(k)) continue;
      const [wx, , ww] = this.keyRect(s.div, k);
      if (xx >= wx && xx <= wx + ww) return k;
    }
    return hi;
  }

  private showMark(m: Mark, at: { div: Div; key: number } | null): void {
    const { key: rc, pipe } = m;
    m.at = at && { ...at };
    rc.style.display = pipe.style.display = at ? '' : 'none';
    if (!at) return;
    const r = this.rankOf(at.div);
    pipe.setAttribute('d', (r.placed[at.key - r.lo] ?? []).map((p) => `${bodyPath(p)}${footPath(p, r.mat)}`).join(''));
    const [x, y, w, h] = this.keyRect(at.div, at.key);
    rc.setAttribute('x', (x + 1).toFixed(1));
    rc.setAttribute('y', String(y + 1));
    rc.setAttribute('width', (w - 2).toFixed(1));
    rc.setAttribute('height', String(h - 2));
    rc.setAttribute('rx', '2');
  }

  private bind(): void {
    const { svg } = this;
    const at = (e: PointerEvent) => {
      const p = svgPt(svg, e);
      return p ? this.hit(p.x, p.y) : null;
    };
    /** ポインタ id の鍵を離す（ほかのポインタが同じ鍵を押していれば、音は止めない） */
    const lift = (id: number, div: Div, key: number) => {
      if (![...this.ptr].some(([i, x]) => i !== id && x.div === div && x.key === key)) this.opt.onKey(div, key, false);
    };
    const up = (e: PointerEvent) => {
      const k = this.ptr.get(e.pointerId);
      if (k === undefined) return;
      this.ptr.delete(e.pointerId);
      lift(e.pointerId, k.div, k.key);
    };
    svg.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      const p = svgPt(svg, e),
        k = p ? this.hit(p.x, p.y) : null;
      if (!p || k === null) return;
      e.preventDefault();
      try {
        svg.setPointerCapture(e.pointerId);
      } catch {
        /* 合成したイベントなど、捕まえられないポインタ */
      }
      this.ptr.set(e.pointerId, { ...k, pipe: p.y <= this.sc.pipesEnd });
      this.opt.onKey(k.div, k.key, true);
    });
    /*
     * 鍵の上で始めたタッチは、スクロールさせずにグリッサンドにする。SVG の中の要素の touch-action に対応しないブラウザが
     * あるので、touchstart を止める（管の図で始めたタッチは、図を横にスクロールする）
     */
    svg.addEventListener(
      'touchstart',
      (e) => {
        const t = e.changedTouches[0],
          p = t && svgPt(svg, t);
        if (!p) return;
        if (p.y > this.sc.pipesEnd && this.hit(p.x, p.y)) e.preventDefault();
      },
      { passive: false },
    );
    svg.addEventListener('pointerup', up);
    svg.addEventListener('pointercancel', up);
    svg.addEventListener('pointermove', (e) => {
      const s = this.ptr.get(e.pointerId);
      if (!s) {
        if (e.pointerType !== 'mouse' || this.ptr.size) return;
        const k = at(e);
        this.showMark(this.hover, k);
        svg.style.cursor = k !== null ? 'pointer' : '';
        return;
      }
      /* グリッサンド: 押したまま動かすと、入った鍵を押して前の鍵を離す。図の外へ出たら離す */
      const r = svg.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) {
        up(e);
        return;
      }
      const p = svgPt(svg, e);
      if (!p) return;
      const key = this.slide(s, p.x, p.y);
      if (key === s.key) return;
      const old = s.key;
      s.key = key;
      if (e.pointerType === 'mouse') this.showMark(this.hover, { div: s.div, key });
      this.opt.onKey(s.div, key, true);
      lift(e.pointerId, s.div, old);
    });
    svg.addEventListener('pointerleave', () => this.showMark(this.hover, null));
    svg.addEventListener('focus', () => this.showMark(this.cursor, this.cur));
    svg.addEventListener('blur', () => this.showMark(this.cursor, null));
    let held: { div: Div; key: number } | null = null;
    svg.addEventListener('keydown', (e) => {
      const c = this.cur,
        ri = this.sc.rows.findIndex((r) => r.div === c.div);
      if (e.key === 'ArrowLeft') c.key--;
      else if (e.key === 'ArrowRight') c.key++;
      else if (e.key === 'PageDown') c.key -= 12;
      else if (e.key === 'PageUp') c.key += 12;
      else if (e.key === 'ArrowUp') c.div = this.sc.rows[Math.max(0, ri - 1)].div;
      else if (e.key === 'ArrowDown') c.div = this.sc.rows[Math.min(this.sc.rows.length - 1, ri + 1)].div;
      else if (e.key === 'Enter' || e.key === ' ') {
        if (!e.repeat && held === null) {
          held = { ...c };
          this.opt.onKey(held.div, held.key, true);
        }
      } else return;
      e.preventDefault();
      const { lo, hi } = divOf(c.div);
      c.key = Math.min(hi, Math.max(lo, c.key));
      this.showMark(this.cursor, c);
    });
    svg.addEventListener('keyup', (e) => {
      if ((e.key === 'Enter' || e.key === ' ') && held !== null) {
        this.opt.onKey(held.div, held.key, false);
        held = null;
      }
    });
  }
}
