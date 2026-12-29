/**
 * やり取りを時間の順に見せる進み方。画面には触らない。
 * 1 組のやり取りの中の位置 t は、0 送信・1 サーバに到着・2 レスポンスが到着・3 描画の終わり。
 * 画面の段のボタンと説明は、どちらも stage から決める（段と説明が食い違わないように）
 */
import {
  aboutHeader,
  type Exchange,
  isImage,
  type Kept,
  moves,
  type OpenOption,
  type Page,
  REASON,
  World,
} from './core';

export const STAGES = ['リクエスト送信', 'サーバの処理', 'レスポンス受信', 'ページの描画'] as const;
/** 今の段。cache は送信せずにキャッシュを使っている間、done は終わったやり取りを見ている間 */
export type Stage = 0 | 1 | 2 | 3 | 'cache' | 'done';
export type Spot = readonly [index: number, t: number];

/** 1 回の操作で開いたもの。やり取りは log の from 番目から始まる */
export interface Visit {
  from: number;
  page: Page;
  url: string;
  /** 履歴に足した */
  added: boolean;
}
/** 片道の時間 [s] */
const LEG = 0.7;
export const first = (e: Exchange): number => (e.cached ? 2 : 0);
export const last = (e: Exchange): number => (moves(e) ? 2 : 3);
const cmp = (a: Spot, b: Spot): number => a[0] - b[0] || a[1] - b[1];

export class Talk {
  readonly world = new World();
  readonly log: Exchange[] = [];
  readonly history: string[] = [];
  visit: Visit = { from: 0, page: 'top', url: '/', added: false };
  /** log のうち、もう始まったやり取りの数 */
  seen = 0;
  /** log のうち、レスポンスが届いたものの数 */
  got = 0;
  /** 今のページのやり取りの、それぞれの前のブラウザの状態 */
  private kept: Kept[] = [];
  /** 見ている位置 */
  i = 0;
  t = 0;
  /** 終わったやり取りを見ている */
  full = true;
  /** 表示が終わった直後 */
  ended = false;
  /** 止めて見ている */
  step = false;
  private goal: Spot | null = null;
  /** 段の変わり目で止まる残り時間 [s] */
  private dwell = 0;

  get now(): Exchange {
    return this.log[this.i];
  }
  get past(): boolean {
    return this.i < this.visit.from;
  }
  get moving(): boolean {
    return !this.full && (!this.step || !!this.goal);
  }
  get stage(): Stage {
    if (this.full) return 'done';
    if (this.t > 2) return 3;
    if (this.now.cached) return 'cache';
    return this.t < 1 ? 0 : this.t === 1 ? 1 : 2;
  }
  /** レスポンスの内容を見せてよい */
  get arrived(): boolean {
    return this.full || this.t >= 2;
  }
  /** n 番目のレスポンスがまだ届いていない。結果は届くまで見せない */
  waits(n: number): boolean {
    return n === this.i && !this.arrived;
  }

  /** 読み込みが終わっていない */
  get loading(): boolean {
    return this.got < this.log.length;
  }
  private arrive(): void {
    this.got = Math.max(this.got, this.i + (this.arrived ? 1 : 0));
  }
  /** 読み込みを途中でやめる。レスポンスが届いていないやり取りは、なかったことにする */
  private abort(): void {
    if (!this.loading) return;
    const { from, added } = this.visit;
    this.world.restore(this.kept[this.got - from]);
    this.log.length = this.got;
    if (added && !this.log.slice(from).some((e) => !moves(e))) this.history.pop();
  }
  open(path: string, o: OpenOption = {}): void {
    this.abort();
    const from = this.log.length,
      g = this.world.open(path, o);
    this.kept = [this.world.save()];
    let r = g.next();
    for (; !r.done; r = g.next()) {
      this.log.push(r.value);
      this.kept.push(this.world.save());
    }
    const url = this.log.findLast((e) => !isImage(e))?.path ?? path,
      added = this.history.at(-1) !== url;
    this.visit = { from, page: r.value, url, added };
    if (added) this.history.push(url);
    this.got = from;
    this.seen = from + 1;
    this.start();
  }
  back(): void {
    const n = this.history.length;
    if (n < 2) return;
    /* 読み込みをやめて前のページに戻ったなら、それが戻る先になる */
    this.abort();
    if (this.history.length === n) this.history.pop();
    this.open(this.history.at(-1) as string);
  }
  /** 今のページを開き始めから見せる */
  start(): void {
    this.i = this.visit.from;
    this.t = first(this.now);
    this.full = this.ended = false;
    this.goal = null;
    this.dwell = 0;
    this.arrive();
  }
  /** 記録の n 番目を見る。読み込みの途中なら、届いていないものを見せないように止める */
  view(n: number): void {
    if (this.loading && n >= this.visit.from) {
      this.pause();
      if (n !== this.i) this.jump([n, last(this.log[n])]);
      return;
    }
    if (this.loading) this.finish();
    this.show(n);
  }
  /** n 番目を、終わった状態で見る */
  private show(n: number): void {
    this.i = n;
    this.t = last(this.log[n]);
    this.full = true;
    this.ended = false;
    this.goal = null;
    this.dwell = 0;
  }
  /** 開き終える。転送や変更なしがあればそのやり取り、なければページの本体を見せる */
  finish(): void {
    const docs = this.log.map((e, n) => ({ e, n })).filter(({ e, n }) => n >= this.visit.from && !isImage(e));
    this.seen = this.got = this.log.length;
    this.show((docs.find(({ e }) => e.status !== 200) ?? docs[0]).n);
    this.ended = true;
  }
  pause(): void {
    this.goal = null;
    this.step = true;
  }
  /** 続きから進める。開き終えていれば開き始めから */
  play(): void {
    this.goal = null;
    this.step = false;
    if (this.full || !this.find(1)) this.start();
  }

  /** 前後の送りで止まる位置。画像は描いている途中で止める */
  stops(): Spot[] {
    const o: Spot[] = [];
    for (let k = this.visit.from; k < this.log.length; k++) {
      const e = this.log[k];
      if (!isImage(e)) for (let v = first(e); v <= last(e); v++) o.push([k, v]);
      else if (!e.cached) o.push([k, 2.5]);
    }
    const end: Spot = [this.log.length - 1, last(this.log[this.log.length - 1])];
    if (cmp(o[o.length - 1], end) < 0) o.push(end);
    return o;
  }
  find(d: 1 | -1): Spot | undefined {
    const at: Spot = [this.i, this.t],
      s = this.stops();
    return d > 0 ? s.find((q) => cmp(q, at) > 0) : s.findLast((q) => cmp(q, at) < 0);
  }
  /** 止まる位置へ動かす。前のやり取りへは、動かさずに移る */
  to(q: Spot): void {
    this.step = true;
    this.full = this.ended = false;
    this.dwell = 0;
    this.goal = q;
    if (q[0] < this.i) this.jump(q);
  }
  /** 途中を見せずに移る */
  jump(q: Spot | null = this.goal): void {
    if (!q) return;
    [this.i, this.t] = q;
    this.goal = null;
    this.seen = Math.max(this.seen, this.i + 1);
    this.arrive();
  }
  next(): void {
    const q = this.past ? undefined : this.find(1);
    if (this.past) this.view(this.i + 1);
    else if (q) this.to(q);
  }
  prev(): void {
    const q = this.past ? undefined : this.find(-1);
    if (q) this.to(q);
    else if (this.i > 0) this.view(this.i - 1);
  }
  get hasNext(): boolean {
    return this.past || !!this.find(1);
  }
  get hasPrev(): boolean {
    return this.i > 0 || (!this.past && !!this.find(-1));
  }

  /** 1 段にかける時間 [s] */
  private span(): number {
    const e = this.now;
    if (this.t < 2) return isImage(e) ? LEG / 3 : LEG;
    if (e.cached) return 0.12;
    return isImage(e) ? 0.35 + e.size / 60000 : 0.9;
  }
  /** dt 秒だけ進める。止まったら false */
  move(dt: number): boolean {
    const on = this.forward(dt);
    this.arrive();
    return on;
  }
  private forward(dt: number): boolean {
    if (!this.moving) return false;
    if (this.dwell > 0) {
      this.dwell -= dt;
      return true;
    }
    const e = this.now,
      v = dt / this.span(),
      was = this.t,
      doc = !isImage(e);
    if (this.goal?.[0] === this.i) {
      const g = this.goal[1];
      this.t = was < g ? Math.min(g, was + v) : Math.max(g, was - v);
      if (this.t !== g) return true;
      this.goal = null;
      return false;
    }
    this.t = Math.min(last(e), was + v);
    /* 変わり目を飛ばさない。サーバに着いたら少し止まる */
    if (!this.goal && doc && was < 1 && this.t >= 1) {
      this.t = 1;
      this.dwell = 0.35;
    } else if (was < 2 && this.t > 2) this.t = 2;
    if (this.t < last(e)) return true;
    if (this.i === this.log.length - 1) {
      this.finish();
      return false;
    }
    if (!this.goal && doc) this.dwell = 0.45;
    this.i++;
    this.t = first(this.now);
    this.seen = Math.max(this.seen, this.i + 1);
    return true;
  }

  /** ページの何割を描いたか。0 なら前のページのまま */
  get drawn(): number {
    if (this.full || this.past) return 1;
    const doc = this.log.findIndex((e, n) => n >= this.visit.from && !isImage(e) && !moves(e));
    return this.i > doc ? 1 : this.i === doc ? Math.max(0, this.t - 2) : 0;
  }
  /** 画像の何割が届いたか */
  imageDrawn(path: string): number {
    if (this.full || !this.drawn) return 1;
    const at = this.log.findIndex((e, n) => n >= this.visit.from && e.path === path);
    return this.i > at ? 1 : this.i === at ? Math.max(0, Math.min(1, this.t - 2)) : 0;
  }
  /** 読み込みの割合。終わっていれば 0 */
  get progress(): number {
    const n = this.log.length - this.visit.from;
    if (this.full || (this.i === this.log.length - 1 && this.t >= last(this.now))) return 0;
    return 0.05 + (0.95 * (this.i - this.visit.from + this.t / 3)) / n;
  }
}

/** ヘッダの説明 */
const header = (n: string, v: string): string => `${n}: ${aboutHeader(n, v)}`;
/** 段の名前と、その段の説明 */
export function explain(k: Talk): [label: string, text: string] {
  const e = k.now,
    s = k.stage,
    img = isImage(e);
  if (s === 0) {
    const h = e.req.find((x) => x[2]);
    return [
      STAGES[0],
      `${e.method === 'GET' ? 'GET: 指定した URL の内容を求めるメソッド' : 'POST: 入力したデータをサーバへ送るメソッド'}${h ? `　${header(h[0], h[1])}` : ''}`,
    ];
  }
  if (s === 1) return [STAGES[1], e.note];
  if (s === 'cache')
    return ['キャッシュの使用', img ? '保存済みの画像を使い、送信を省く' : '保存済みの 301 に従い、送信を省く'];
  if (s === 3) {
    if (img) return [STAGES[3], '届いた分だけ画像を上から表示'];
    const more = k.log.slice(k.i + 1).some((x) => !x.cached) ? '。画像のリクエストはこれから送信' : '';
    return [STAGES[3], `${e.status === 304 ? 'キャッシュした' : '届いた'} HTML から文字と配置を表示${more}`];
  }
  if (s === 2 && !k.arrived) return [STAGES[2], 'サーバからのレスポンスを受信中'];
  if (k.ended && e.status === 200) {
    const images = k.log.slice(k.visit.from).filter(isImage),
      n = images.filter((x) => !x.cached && x.status === 200).length,
      old = images.length - n;
    return ['表示が完了', `HTML ${n ? `と画像 ${n} 枚` : ''}を受信${old ? `。画像 ${old} 枚はキャッシュを使用` : ''}`];
  }
  const label = s === 2 ? STAGES[2] : '';
  if (e.cached) return [label, img ? '保存済みの画像を使い、送信を省いた' : '保存済みの 301 に従い、送信を省いた'];
  if (e.status === 200 && e.req.some((h) => h[0] === 'If-None-Match'))
    return [label, '200: 成功　ETag が変わったため本文も受信'];
  const h = e.res.find((x) => x[2]);
  return [
    label,
    `${e.status}: ${e.status === 301 ? e.note : REASON[e.status][1]}${h ? `　${header(h[0], h[1])}` : ''}`,
  ];
}
