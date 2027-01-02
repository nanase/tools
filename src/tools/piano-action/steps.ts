/**
 * 段階で見る: 決めた打鍵を段階に分けて再生する。段階の小さな絵・動きのグラフを兼ねる再生の位置・説明と数値を受け持つ。
 * 自動ではどの段階も 1.5〜4 秒で見せる
 */
import { Choice } from '@lib/ui/choice';
import { $, $$, esc, setText as txt } from '@lib/ui/dom';
import { reserveHeight } from '@lib/ui/keep-height';
import type { Force } from './marks';
import { dampOf } from './play';
import { dipAt, FRAME, fnAt, gapAt, headSpeed, qAt, type Run } from './sim';
import { D, type Events, events, type Stage, type StageId, type Strike, stages } from './stages';
import type { View } from './view';

/** うまくいかなかった段階 */
const BAD = new Set<StageId>(['hit2', 'block', 'miss', 'jam', 'fail']);
/** 小さな絵の大きさ [px] */
const THUMB = [260, 190] as const;
/** 表示の時刻が打弦を越えてから、弦を揺らすまでの遅れの上限 [s] */
const LATE = 0.02;
const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));
const lenText = (t: number): string => `${t < 0.01 ? (t * 1000).toFixed(1) : Math.round(t * 1000)} ms`;

export interface StepsEvents {
  request: () => void;
  /** 再生を始める操作 */
  start: () => void;
  /** 再生中に打弦を越えた */
  strike: (s: Strike) => void;
  /** 再生中にダンパーが弦に触れた */
  damped: () => void;
}

export class Steps {
  playing = false;
  private run: Run | null = null;
  private ev: Events | null = null;
  private list: Stage[] = [];
  /** 段階の番号と、段階の中の位置（0〜1） */
  private k = 1;
  private u = 0.85;
  private loop = false;
  /** 説明に出している段階の番号 */
  private shown = -1;
  /** 直前に描いた時刻と、直前に音を鳴らした時刻 [s]（飛んだあとは null） */
  private drawnT: number | null = null;
  private heard: number | null = null;
  private readonly speed = new Choice<string>($('#p-spd'));
  private readonly track = $('#tp-trk');
  private readonly ticks = $<SVGSVGElement>('#tp-tk');
  private readonly btn = $('#tp-pp');

  constructor(
    private readonly view: View,
    private readonly on: StepsEvents,
  ) {
    $('#frames').addEventListener('click', (e) => {
      const b = (e.target as Element).closest<HTMLElement>('.fr');
      if (!b) return;
      const k = Number(b.dataset.k),
        s = this.list[k];
      this.go(k, (this.keyTime(s) - s.t0) / (s.t1 - s.t0));
    });
    for (const [id, f] of [
      ['#tp-home', () => this.go(0, 0)],
      ['#tp-prev', () => this.go(this.k - 1, 0)],
      ['#tp-next', () => this.go(this.k + 1, 0)],
    ] as const)
      $(id).addEventListener('click', f);
    $('#tp-loop').addEventListener('click', () => {
      this.loop = !this.loop;
      $('#tp-loop').setAttribute('aria-pressed', String(this.loop));
    });
    this.btn.addEventListener('click', () => {
      if (!this.playing && this.k === this.list.length - 1 && this.u >= 1) this.go(0, 0);
      this.play(!this.playing);
    });
    this.seeking();
    new ResizeObserver(() => requestAnimationFrame(() => this.marks())).observe(this.track);
  }
  /**
   * 段階が変わるたびに説明の行数が変わり、下のパネルが動く。最も長い説明の高さを取っておく。
   * 隠れている間は測れないので、表示を替えた直後に呼ぶ（測るのを ResizeObserver に任せると、通知の中で高さが変わり、
   * window の error に「ResizeObserver loop completed with undelivered notifications」が出る）
   */
  reserve(): void {
    reserveHeight($('#cap-d'), Object.values(D));
  }
  /** 打鍵の記録を替える。同じ名前の段階があればそこに留まる */
  load(R: Run): void {
    const id = this.list.at(this.k)?.id;
    this.run = R;
    this.ev = events(R);
    this.list = stages(R, this.ev);
    const same = id ? this.list.findIndex((s) => s.id === id) : -1;
    this.k = same >= 0 ? same : Math.min(this.k, this.list.length - 1);
    this.shown = -1;
    this.drawnT = this.heard = null;
    txt('#tp-n', String(this.list.length));
    this.marks();
    this.curve();
  }
  play(on: boolean): void {
    this.playing = on;
    this.btn.classList.toggle('on', on);
    this.btn.setAttribute('aria-label', on ? '一時停止' : '再生');
    this.btn.title = on ? '一時停止' : '今の位置から再生';
    this.heard = null;
    if (on) this.on.start();
    this.on.request();
  }
  /** 飛び越えた所でダンパーが下りることがあるので、鳴っている音は止める */
  private go(k: number, u: number): void {
    this.on.damped();
    this.k = Math.max(0, Math.min(this.list.length - 1, k));
    this.u = clamp01(u);
    this.heard = null;
    this.on.request();
  }

  /* ---------- 段階の小さな絵 ---------- */
  /** 絵にする時刻（段階の中の代表の時刻） */
  private keyTime(s: Stage): number {
    const len = s.t1 - s.t0;
    if (s.id === 'let') return s.t0 + len * 0.6;
    if (s.id === 'hit' || s.id === 'hit2' || s.id === 'block') return s.t0 + Math.min(len * 0.5, 3e-4);
    const next = s.id === 'rep' ? this.ev?.strikes.find((x) => x.t > s.t0) : undefined;
    return next ? Math.max(s.t0, next.t - 1.5e-3) : s.t0 + len * 0.85;
  }
  /** コマは、番号・絵・名前・長さのバー（対数、0.1 ms〜1 s）・長さ */
  frames(): void {
    const R = this.run;
    if (!R) return;
    const box = $('#frames');
    box.style.setProperty('--nl', String(this.list.length));
    box.innerHTML = this.list
      .map((s, i) => {
        const len = s.t1 - s.t0,
          w = Math.max(3, Math.min(100, ((Math.log10(Math.max(1e-4, len)) + 4) / 4) * 100));
        return `<button type="button" class="fr${BAD.has(s.id) ? ' bad' : ''}" data-k="${i}" aria-pressed="${i === this.k}"><span class="fth"></span><span class="no">${i + 1}</span><b>${esc(s.name)}</b><span class="pa-ln"><i style="width:${w.toFixed(1)}%"></i></span><span class="len">${lenText(len)}</span></button>`;
      })
      .join('');
    const slots = $$('.fth', box);
    for (const [i, s] of this.list.entries()) {
      const pic = this.view.thumb(qAt(R, Math.round(this.keyTime(s) / FRAME)), s.id, ...THUMB);
      if (pic) slots[i].append(pic);
    }
    this.on.request();
  }

  /* ---------- 再生の位置 ---------- */
  /** 位置の欄での段階の区切り（0〜1）。段階の幅はどれも同じにして、上の絵とそろえる。短い打弦やレットオフも押せる */
  private edge(i: number): number {
    return i / Math.max(1, this.list.length);
  }
  private get pos(): number {
    return this.edge(this.k + this.u);
  }
  /** 段階の境の目盛り */
  private marks(): void {
    const w = this.track.clientWidth;
    this.ticks.setAttribute('viewBox', `0 0 ${w} 7`);
    (this.ticks.firstElementChild as SVGPathElement).setAttribute(
      'd',
      Array.from(
        { length: this.list.length + 1 },
        (_, i) => `M${(Math.round(this.edge(i) * (w - 1)) + 0.5).toFixed(1)} 0V7`,
      ).join(''),
    );
  }
  /** 位置の欄の背景のグラフ: 上がハンマーの頭と弦の間、下が鍵の前の沈み。段階ごとに横の縮尺が違う */
  private curve(): void {
    const R = this.run;
    if (!R) return;
    const W = 1000,
      /** 1 段階の点の数 */
      N = 48,
      /** 弦の線・ハンマーの振れ・鍵の静止の線・鍵の振れの高さ */
      [yS, hH, yK, hK] = [6, 50, 66, 28],
      dipMax = R.reg.dip * 1.08;
    let gMax = 0;
    for (let i = 0; i < R.n; i += 10) gMax = Math.max(gMax, gapAt(R, i));
    const ham: string[] = [],
      key: string[] = [];
    for (const [k, s] of this.list.entries())
      for (let j = 0; j <= N; j++) {
        const i = Math.min(R.n - 1, Math.round((s.t0 + ((s.t1 - s.t0) * j) / N) / FRAME)),
          x = (((k + j / N) / this.list.length) * W).toFixed(1);
        ham.push(`${x} ${(yS + (gapAt(R, i) / gMax) * hH).toFixed(2)}`);
        key.push(`${x} ${(yK + (dipAt(R, i) / dipMax) * hK).toFixed(2)}`);
      }
    const a = `M${ham.join('L')}`,
      b = `M${key.join('L')}`;
    $('#crv').innerHTML =
      `<path class="pa-c0" d="M0 ${yS}H${W}M0 ${yK}H${W}"/><path class="pa-hf" d="${a}L${W} ${yS}L0 ${yS}Z"/><path class="pa-kf" d="${b}L${W} ${yK}L0 ${yK}Z"/><path class="h" d="${a}"/><path class="pa-k" d="${b}"/>`;
  }
  /** 欄の位置 p（0〜1）へ移る */
  private seek(p: number): void {
    const at = clamp01(p) * this.list.length,
      k = Math.min(this.list.length - 1, Math.floor(at));
    this.go(k, at - k);
  }
  private seeking(): void {
    const { track } = this;
    let id: number | null = null,
      x0 = 0,
      moved = false;
    const at = (e: PointerEvent) => {
      const r = track.getBoundingClientRect();
      return (e.clientX - r.left) / Math.max(1, r.width);
    };
    track.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      id = e.pointerId;
      x0 = e.clientX;
      moved = false;
      /* タッチは横に動かしたときだけ位置を動かす（縦のスクロールを妨げない） */
      if (e.pointerType === 'touch') return;
      this.seek(at(e));
      track.setPointerCapture(id);
    });
    track.addEventListener('pointermove', (e) => {
      if (e.pointerId !== id || (!moved && Math.abs(e.clientX - x0) < 4)) return;
      if (!moved && e.pointerType === 'touch') track.setPointerCapture(id);
      moved = true;
      this.seek(at(e));
    });
    track.addEventListener('pointerup', (e) => {
      if (e.pointerId !== id) return;
      id = null;
      if (e.pointerType === 'touch' && !moved) this.seek(at(e));
    });
    track.addEventListener('pointercancel', () => {
      id = null;
    });
    const keys: Record<string, () => number> = {
      ArrowLeft: () => this.pos - 0.01,
      ArrowDown: () => this.pos - 0.01,
      ArrowRight: () => this.pos + 0.01,
      ArrowUp: () => this.pos + 0.01,
      PageDown: () => this.edge(Math.max(0, this.k - 1)),
      PageUp: () => this.edge(Math.min(this.list.length - 1, this.k + 1)),
      Home: () => 0,
      End: () => 1,
    };
    track.addEventListener('keydown', (e) => {
      const to = keys[e.key]?.();
      if (to === undefined) return;
      e.preventDefault();
      this.seek(to);
    });
  }

  /* ---------- 1 コマ ---------- */
  private get time(): number {
    const s = this.list[this.k];
    return s.t0 + (s.t1 - s.t0) * this.u;
  }
  /** 再生を dt [s] 進める */
  advance(dt: number): void {
    if (!this.playing || !this.run) return;
    const s = this.list[this.k],
      len = s.t1 - s.t0,
      v = this.speed.value,
      secs = v === 'auto' ? Math.max(1.5, Math.min(4, len * 50)) : len * Number(v);
    this.u += dt / secs;
    if (this.u >= 1) {
      if (this.loop) {
        this.u = 0;
        this.heard = null;
      } else if (this.k < this.list.length - 1) {
        this.k++;
        this.u = 0;
      } else {
        this.u = 1;
        this.hear();
        this.play(false);
        return;
      }
    }
    this.hear();
  }
  /** 前のコマから今までに起きた打弦と、ダンパーが下りたことを音にする */
  private hear(): void {
    const { run, ev, heard: a, time: t } = this;
    this.heard = t;
    if (!run || !ev || a === null || t <= a) return;
    for (const s of ev.strikes) if (s.t > a && s.t <= t) this.on.strike(s);
    const up = (x: number) => dampOf(qAt(run, Math.round(x / FRAME))) > 0.05;
    if (up(a) && !up(t)) this.on.damped();
  }
  /** 今の姿勢と力を返し、説明と数値を書き直す */
  show(n: number): { q: ArrayLike<number>; force: Force; stage: StageId } | null {
    const { run: R, ev } = this;
    if (!R || !ev) return null;
    const s = this.list[this.k],
      t = this.time,
      i = Math.min(R.n - 1, Math.round(t / FRAME)),
      q = qAt(R, i),
      { drawnT } = this;
    if (drawnT !== null && t > drawnT)
      for (const x of ev.strikes) if (x.t > drawnT && x.t <= t && t - x.t < LATE) this.view.ring(n, x.v, x.blocked);
    this.drawnT = t;
    const v = headSpeed(R, i);
    txt('#cap-t', (i * FRAME * 1000).toFixed(1));
    txt('#cap-v', Math.abs(v) < 0.005 ? '0.00' : v.toFixed(2).replace('-', '−'));
    txt('#cap-g', (Math.max(0, gapAt(R, i)) * 1000).toFixed(1));
    if (this.shown !== this.k) this.caption(s);
    const ms = `${(t * 1000).toFixed(2)} ms`,
      p = this.pos * 100;
    txt('#tp-t', ms);
    $('#tp-fill').style.width = `${p}%`;
    $('#tp-th').style.left = `${p}%`;
    this.track.setAttribute('aria-valuenow', String(Math.round(p)));
    this.track.setAttribute('aria-valuetext', `${this.k + 1} ${s.name}、${ms}`);
    return { q, force: { q, fn: (c) => fnAt(R, i, c), push: R.force[i] }, stage: s.id };
  }
  /** 説明を今の段階に替える */
  private caption(s: Stage): void {
    this.shown = this.k;
    txt('#cap-no', String(this.k + 1));
    txt('#cap-nm', s.name);
    txt('#cap-d', s.desc);
    txt('#tp-k', String(this.k + 1));
    for (const b of $$('#frames .fr')) b.setAttribute('aria-pressed', String(Number(b.dataset.k) === this.k));
  }
}
