/**
 * 出力のスナップショットテストに使う補助。リファクタリングの前後で、計算結果と描画が変わっていないことを確かめる。
 *
 * - 数値は桁を丸めて文字にする（下の SIG・PX）。calc と fig は、数を許容誤差つきで照合する（tolerant.ts）
 * - Canvas 2D の呼び出しは Recorder で記録し、件数とハッシュで固定する
 * - 乱数と時刻は lib/num/rng.ts・lib/num/clock.ts の差し替え口で固定する（pin）
 * - DOM の代わりに、描画に要るだけの最小の偽物を globalThis に置く（installDom）
 *
 * スナップショットの置き場所は test/snapshot/__file_snapshots__/ の 1 か所（params・fig・calc・chart・art の下）
 */
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { vi } from 'vitest';
import { setEpochSource, setPerfSource } from '../../src/lib/num/clock';
import { mulberry32, setRandomSource } from '../../src/lib/num/rng';
import { headOf, numbersIn, skeleton } from './tolerant';

/**
 * 数値を丸める有効桁。9 桁にしてある。
 * 倍精度の有効桁は約 15.9 桁で、足す順や式の組み替えで生じる誤差は 1e-15〜1e-13 の相対値に収まる。
 * 9 桁なら、その誤差を 4 桁以上の余裕で吸収し、実際の計算の変更（多くは 1e-6 より大きい差）は見逃さない。
 * 丸めの境目にたまたま乗った値は、誤差で桁が繰り上がる。その差は tolerant.ts の許容誤差で吸収する
 */
export const SIG = 9;

/**
 * 描画の座標・長さを丸める小数の桁。3 桁（0.001 px）にしてある。
 * 画面では 1/1000 px の差は見えず、座標の式を組み替えたときの誤差（1e-12 px 程度）は吸収できる
 */
export const PX = 3;

/** 配列の中で、最大値のこの割合より小さい値は 0 とみなす。0 になるはずの値が 1e-17 になる差を消す */
export const REL_FLOOR = 1e-12;

/* ---------- 数値と値の文字化 ---------- */

/** 有効 SIG 桁へ丸める。-0 は 0、floor より小さい絶対値も 0 */
export function r9(x: number, floor = 0): number {
  if (!Number.isFinite(x)) return x;
  if (Math.abs(x) <= floor) return 0;
  const v = Number(x.toPrecision(SIG));
  return v === 0 ? 0 : v;
}

const numStr = (x: number, floor = 0): string => {
  const v = r9(x, floor);
  return Object.is(v, NaN) ? 'NaN' : String(v);
};

const isNumArray = (v: unknown): v is ArrayLike<number> =>
  Array.isArray(v) ? v.every((x) => typeof x === 'number') : ArrayBuffer.isView(v) && !(v instanceof DataView);

const sha = (s: string): string => createHash('sha1').update(s).digest('hex').slice(0, 12);

/**
 * 数の列の要約: 長さ・最小・最大・平均・RMS・16 等分した区間ごとの RMS・先頭 8 個・等間隔の 8 個。
 * 小数の列は値のハッシュを取らない。最後のビットが環境で違うと、丸めても境目にかかる値で変わるため（tolerant.ts）
 */
export function summary(a: ArrayLike<number>, name: string): string {
  const n = a.length;
  let mn = Infinity,
    mx = -Infinity,
    s = 0,
    s2 = 0,
    am = 0;
  for (let i = 0; i < n; i++) if (Number.isFinite(a[i])) am = Math.max(am, Math.abs(a[i]));
  const floor = am * REL_FLOOR;
  const vals: number[] = new Array(n);
  for (let i = 0; i < n; i++) {
    const x = r9(a[i], floor);
    vals[i] = x;
    if (Number.isFinite(x)) {
      if (x < mn) mn = x;
      if (x > mx) mx = x;
      s += x;
      s2 += x * x;
    }
  }
  const head = vals.slice(0, 8).join(' '),
    stride = Math.max(1, Math.floor(n / 8)),
    spread = Array.from({ length: 8 }, (_, i) => vals[Math.min(n - 1, i * stride)]).join(' ');
  const nb = Math.min(16, n);
  const blocks = Array.from({ length: nb }, (_, b) => {
    const lo = Math.floor((n * b) / nb),
      hi = Math.floor((n * (b + 1)) / nb);
    let t = 0,
      k = 0;
    for (let i = lo; i < hi && i < n; i++)
      if (Number.isFinite(vals[i])) {
        t += vals[i] * vals[i];
        k++;
      }
    return numStr(Math.sqrt(t / Math.max(1, k)), floor);
  }).join(' ');
  /* 整数だけの列（ラベル・画素など）は丸めの境目が無く、環境で変わらないので、値のハッシュも残す */
  const exact = Array.from(a).every(Number.isInteger) ? ` sha ${sha(Array.from(a).join(','))}` : '';
  return `${name}(${n}) {min ${numStr(mn)} max ${numStr(mx)} mean ${numStr(s / n, floor)} rms ${numStr(Math.sqrt(s2 / n))}${exact} blocks [${blocks}] head [${head}] spread [${spread}]}`;
}

/**
 * 値を人が読める文字へ固定する。オブジェクトのキーは並べ替え、数値は SIG 桁へ丸める。
 * 24 個以下の数の列は全部、それより長ければ summary にする
 */
export function show(v: unknown, indent = 0, seen = new Set<unknown>()): string {
  const pad = '  '.repeat(indent),
    pad1 = '  '.repeat(indent + 1);
  if (v === null || v === undefined) return String(v);
  if (typeof v === 'number') return numStr(v);
  if (typeof v === 'bigint') return `${v}n`;
  if (typeof v === 'string') return JSON.stringify(v);
  if (typeof v === 'boolean') return String(v);
  if (typeof v === 'function') return '[function]';
  if (typeof v === 'symbol') return v.toString();
  if (seen.has(v)) return '[循環]';
  if (isNumArray(v)) {
    const name = Array.isArray(v) ? 'Array' : (v as object).constructor.name;
    if (v.length <= 24) {
      let am = 0;
      for (let i = 0; i < v.length; i++) if (Number.isFinite(v[i])) am = Math.max(am, Math.abs(v[i]));
      const f = am * REL_FLOOR;
      return `[${Array.from(v as ArrayLike<number>, (x) => numStr(x, f)).join(', ')}]`;
    }
    return summary(v, name);
  }
  seen.add(v);
  try {
    if (v instanceof Map) return show([...v.entries()], indent, seen);
    if (v instanceof Set) return show([...v.values()], indent, seen);
    if (v instanceof Date) return `Date(${v.toISOString()})`;
    if (Array.isArray(v)) {
      if (!v.length) return '[]';
      const inline = v.every((x) => x === null || typeof x !== 'object') && v.length <= 12;
      if (inline) return `[${v.map((x) => show(x, indent, seen)).join(', ')}]`;
      return `[\n${v.map((x) => pad1 + show(x, indent + 1, seen)).join(',\n')}\n${pad}]`;
    }
    const keys = Object.keys(v as object).sort();
    if (!keys.length) return '{}';
    const rec = v as Record<string, unknown>;
    return `{\n${keys.map((k) => `${pad1}${k}: ${show(rec[k], indent + 1, seen)}`).join(',\n')}\n${pad}}`;
  } finally {
    seen.delete(v);
  }
}

/** 1 つの題と値の組。題の行の下に値を置く */
export const entry = (title: string, v: unknown): string => `## ${title}\n${show(v)}\n`;

/** 題と値の組を並べた文章（スナップショットの本体）。実行して得た順ではなく書いた順に並ぶ */
export function doc(parts: [string, unknown][]): string {
  return `${parts.map(([t, v]) => entry(t, v)).join('\n')}`;
}

/** スナップショットの置き場所 */
export const snapPath = (kind: 'params' | 'fig' | 'calc' | 'chart' | 'art', name: string): string =>
  `./__file_snapshots__/${kind}/${name}.txt`;

/* ---------- 乱数と時刻の固定 ---------- */

/** 乱数と時刻を固定する。呼ぶたびに同じ並びから始まる */
export function pin(seed = 20261206): void {
  setRandomSource(mulberry32(seed));
  /* 時刻は一定で、呼ぶたびに進めない（描画が「今」に依らず同じになる） */
  setPerfSource(() => 123456.789);
  setEpochSource(() => Date.UTC(2026, 11, 6, 3, 0, 0));
}

/** pin の解除 */
export function unpin(): void {
  setRandomSource(null);
  setPerfSource(null);
  setEpochSource(null);
}

/* ---------- Canvas 2D の記録 ---------- */

/** 引数を 1 つの文字にする。数は PX 桁で丸め、キャンバス・画素の配列は大きさとハッシュにする */
function arg(a: unknown): string {
  if (typeof a === 'number') {
    if (!Number.isFinite(a)) return String(a);
    const v = Number(a.toFixed(PX));
    return String(v === 0 ? 0 : v);
  }
  if (typeof a === 'string') return JSON.stringify(a);
  if (a === null || a === undefined || typeof a === 'boolean') return String(a);
  if (Array.isArray(a)) return `[${a.map(arg).join(',')}]`;
  if (a instanceof FakeCanvas) return `canvas#${a.id}(${a.width}x${a.height})`;
  if (a instanceof FakeGradient) return `gradient#${a.id}`;
  if (a instanceof FakePath2D) return `Path2D(${sha(a.d)})`;
  if (a instanceof FakeImageData) return `imagedata(${a.width}x${a.height},${sha(Array.from(a.data).join(','))})`;
  if (ArrayBuffer.isView(a))
    return `${(a as object).constructor.name}(${(a as unknown as ArrayLike<number>).length},${sha(Array.from(a as unknown as ArrayLike<number>).join(','))})`;
  if (typeof a === 'object' && a && 'width' in a && 'height' in a)
    return `img(${(a as { width: number }).width}x${(a as { height: number }).height})`;
  return `[${typeof a}]`;
}

/** 記録の行。キャンバスをまたいで通し番号を振るので、複数のキャンバスの順序も固定される */
export class Log {
  lines: string[] = [];
  private nCanvas = 0;
  private nGrad = 0;
  nextCanvas = (): number => ++this.nCanvas;
  nextGrad = (): number => ++this.nGrad;
  add(s: string): void {
    this.lines.push(s);
  }
  reset(): void {
    this.lines = [];
    this.nCanvas = 0;
    this.nGrad = 0;
  }
}

let LOG = new Log();
/** 今の記録 */
export const log = (): Log => LOG;

/** Node にない Path2D の偽物。図柄の形（path の文字）をハッシュで記録に残す */
export class FakePath2D {
  readonly d: string;
  constructor(d: string | FakePath2D = '') {
    this.d = typeof d === 'string' ? d : d.d;
  }
}

export class FakeGradient {
  readonly id: number;
  constructor() {
    this.id = LOG.nextGrad();
  }
  addColorStop(o: number, c: string): void {
    LOG.add(`gradient#${this.id}.addColorStop(${arg(o)},${arg(c)})`);
  }
}

export class FakeImageData {
  readonly data: Uint8ClampedArray;
  constructor(
    readonly width: number,
    readonly height: number,
  ) {
    this.data = new Uint8ClampedArray(Math.max(0, Math.round(width * height * 4)));
  }
}

/** 作った絵を使い回す部品（lib/circuit/carrier.ts の粒など）が、絵が消えたときに呼ぶ関数 */
const lost: (() => void)[] = [];
/** 使い回しの絵をすべて捨てさせる。前に動かしたツールによって、絵を作る手順が記録に入ったり抜けたりするのを防ぐ */
export function dropSprites(): void {
  for (const f of lost.splice(0)) f();
}

/** 値を返す描画メソッド。それ以外は undefined を返す */
const RETURNS: Record<string, (c: FakeCanvas, a: unknown[]) => unknown> = {
  measureText: (_c, a) => {
    /* 幅は文字数に比例させる（全角は 2 倍）。フォントには依らない。実測ではないので、折り返しの位置は実機と違ってよい */
    const s = String(a[0] ?? '');
    let w = 0;
    for (const ch of s) w += ch.charCodeAt(0) > 0xff ? 12 : 6;
    return {
      width: w,
      actualBoundingBoxAscent: 9,
      actualBoundingBoxDescent: 3,
      actualBoundingBoxLeft: 0,
      actualBoundingBoxRight: w,
    };
  },
  createLinearGradient: () => new FakeGradient(),
  createRadialGradient: () => new FakeGradient(),
  createConicGradient: () => new FakeGradient(),
  createPattern: () => ({ setTransform: () => undefined }),
  createImageData: (_c, a) =>
    typeof a[0] === 'object'
      ? new FakeImageData((a[0] as FakeImageData).width, (a[0] as FakeImageData).height)
      : new FakeImageData(Number(a[0]), Number(a[1])),
  getImageData: (_c, a) => new FakeImageData(Number(a[2]), Number(a[3])),
  getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
  isPointInPath: () => false,
  isPointInStroke: () => false,
  getLineDash: () => [],
};

/** 設定の初期値（読み返されるもの） */
const CTX_DEFAULT: Record<string, unknown> = {
  fillStyle: '#000000',
  strokeStyle: '#000000',
  lineWidth: 1,
  lineCap: 'butt',
  lineJoin: 'miter',
  miterLimit: 10,
  globalAlpha: 1,
  globalCompositeOperation: 'source-over',
  font: '10px sans-serif',
  textAlign: 'start',
  textBaseline: 'alphabetic',
  direction: 'ltr',
  shadowBlur: 0,
  shadowColor: 'rgba(0, 0, 0, 0)',
  shadowOffsetX: 0,
  shadowOffsetY: 0,
  imageSmoothingEnabled: true,
  lineDashOffset: 0,
  filter: 'none',
};

/** 偽のキャンバス。描画の呼び出しは getContext('2d') の返す Proxy が Log に積む */
export class FakeCanvas {
  readonly id: number;
  readonly style: Record<string, string> = {};
  readonly dataset: Record<string, string> = {};
  readonly classList = {
    add: () => undefined,
    remove: () => undefined,
    toggle: () => undefined,
    contains: () => false,
  };
  private w: number;
  private h: number;
  /** CSS 上の大きさ。getBoundingClientRect・clientWidth が返す */
  cssW: number;
  cssH: number;
  private ctx: CanvasRenderingContext2D | null = null;

  constructor(cssW = 0, cssH = 0) {
    this.id = LOG.nextCanvas();
    this.cssW = cssW;
    this.cssH = cssH;
    this.w = 300;
    this.h = 150;
  }

  get width(): number {
    return this.w;
  }
  set width(v: number) {
    this.w = v;
    LOG.add(`canvas#${this.id}.width=${arg(v)}`);
  }
  get height(): number {
    return this.h;
  }
  set height(v: number) {
    this.h = v;
    LOG.add(`canvas#${this.id}.height=${arg(v)}`);
  }
  get clientWidth(): number {
    return this.cssW;
  }
  get clientHeight(): number {
    return this.cssH;
  }
  get offsetWidth(): number {
    return this.cssW;
  }
  get offsetHeight(): number {
    return this.cssH;
  }
  get parentElement(): { clientWidth: number; clientHeight: number } {
    return { clientWidth: this.cssW, clientHeight: this.cssH };
  }
  getBoundingClientRect() {
    return { x: 0, y: 0, left: 0, top: 0, right: this.cssW, bottom: this.cssH, width: this.cssW, height: this.cssH };
  }
  setAttribute(): void {}
  getAttribute(): null {
    return null;
  }
  addEventListener(type?: string, f?: () => void): void {
    if (type === 'contextlost' && f) lost.push(f);
  }
  removeEventListener(): void {}
  toDataURL(): string {
    return 'data:image/png;base64,';
  }
  getContext(kind: string): CanvasRenderingContext2D | null {
    if (kind !== '2d') return null;
    if (this.ctx) return this.ctx;
    const store: Record<string, unknown> = { ...CTX_DEFAULT, canvas: this };
    const id = this.id;
    this.ctx = new Proxy({} as CanvasRenderingContext2D, {
      get(_t, p) {
        if (typeof p !== 'string') return undefined;
        if (p in store) return store[p];
        return (...a: unknown[]) => {
          const r = RETURNS[p]?.(null as never, a);
          LOG.add(`c${id}.${p}(${a.map(arg).join(',')})${r instanceof FakeGradient ? `=>gradient#${r.id}` : ''}`);
          return r;
        };
      },
      set(_t, p, v) {
        if (typeof p === 'string') {
          store[p] = v;
          LOG.add(`c${id}.${p}=${arg(v)}`);
        }
        return true;
      },
    });
    return this.ctx;
  }
}

/** 偽の DOM の要素。属性・子の追加は何もせず、描画の確認に要る最低限だけ持つ */
export class FakeEl {
  readonly style: Record<string, string> = {};
  readonly dataset: Record<string, string> = {};
  readonly children: FakeEl[] = [];
  textContent = '';
  innerHTML = '';
  readonly attrs = new Map<string, string>();
  constructor(readonly tag: string) {}
  setAttribute(k: string, v: string): void {
    this.attrs.set(k, String(v));
  }
  getAttribute(k: string): string | null {
    return this.attrs.get(k) ?? null;
  }
  appendChild(c: FakeEl): FakeEl {
    this.children.push(c);
    return c;
  }
  append(...c: FakeEl[]): void {
    this.children.push(...c);
  }
  addEventListener(): void {}
  removeEventListener(): void {}
  querySelector(): null {
    return null;
  }
  querySelectorAll(): FakeEl[] {
    return [];
  }
  closest(): null {
    return null;
  }
  getBoundingClientRect() {
    return { x: 0, y: 0, left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 };
  }
  classList = { add: () => undefined, remove: () => undefined, toggle: () => undefined, contains: () => false };
}

/** CSS の変数の名前から決まる色。名前が違えば色も違うので、色の取り違えも固定の対象になる */
export const colorOf = (name: string): string => `#${sha(name).slice(0, 6)}`;

/** 描画に要る DOM の偽物を globalThis に置く。FakeCanvas を作るときは、作る前に resetLog() を呼ぶ */
export function installDom(): void {
  const doc = {
    documentElement: new FakeEl('html'),
    activeElement: null,
    body: new FakeEl('body'),
    createElement: (tag: string) => (tag === 'canvas' ? new FakeCanvas(0, 0) : new FakeEl(tag)),
    createElementNS: (_ns: string, tag: string) => new FakeEl(tag),
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener: () => undefined,
    getElementById: () => null,
    fonts: { ready: Promise.resolve() },
  };
  vi.stubGlobal('document', doc);
  vi.stubGlobal('devicePixelRatio', 1);
  vi.stubGlobal('getComputedStyle', () => ({
    getPropertyValue: (k: string) => colorOf(k),
  }));
  vi.stubGlobal('ImageData', FakeImageData);
  vi.stubGlobal('Path2D', FakePath2D);
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    },
  );
  vi.stubGlobal('window', globalThis);
}

/** 記録を空にして、キャンバスと階調の番号を 1 から振り直す */
export function resetLog(): void {
  LOG = new Log();
}

/** 大きさ（CSS の px）を持つ偽のキャンバス */
export const canvas = (w: number, h: number): HTMLCanvasElement => new FakeCanvas(w, h) as unknown as HTMLCanvasElement;

/**
 * 記録の要約: 呼び出し数・手順だけのハッシュ・全体のハッシュ・メソッドごとの回数。
 * 座標は PX 桁（0.001 px）に丸めてある。環境の差による誤差（1e-13 px 程度）より丸めの幅が十分大きいので、全体をハッシュにしても環境では変わらない。
 * カオスやしきい値で差が画素まで広がる場面だけは、envDependent を true にして全体のハッシュを出さない（fig-suite.ts の ENV_DEPENDENT）
 */
export function logSummary(lines = LOG.lines, envDependent = false): string {
  const count = new Map<string, number>();
  const names: string[] = [];
  for (const l of lines) {
    const m = /^(?:c\d+\.|canvas#\d+\.|gradient#\d+\.)([A-Za-z]+)([=(])/.exec(l);
    const nm = m ? (m[2] === '=' ? `${m[1]}=` : m[1]) : l.slice(0, 12);
    names.push(nm);
    count.set(nm, (count.get(nm) ?? 0) + 1);
  }
  const hist = [...count.entries()]
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
    .map(([k, v]) => `${k}×${v}`)
    .join(' ');
  return `ops ${lines.length}  steps ${sha(names.join(','))}  all ${envDependent ? '（環境で変わる）' : sha(lines.join('\n'))}\n  ${hist}`;
}

/**
 * 全部の記録を scratch へ出す。落ちた原因を調べるとき、環境変数 SNAPSHOT_DUMP にフォルダを渡すと、
 * 場面ごとに 1 ファイルを書く（前後で diff を取る）
 */
export function dumpLog(name: string): void {
  const dir = process.env.SNAPSHOT_DUMP;
  if (!dir) return;
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `${name.replace(/[^\w.-]+/g, '_')}.log`), `${LOG.lines.join('\n')}\n`);
}

/** 場面の一覧。場面ごとに、描画の記録と戻り値を固定する */
export type Scenes = Record<string, () => unknown>;

/**
 * 長い文字列（SVG・HTML など）の要約: 長さ・ハッシュ・先頭。丸めはしないので、計算した小数を含むときは、
 * 呼ぶ側で丸めてから渡す（roundNums。0.001 px なら環境の差による誤差より十分粗い）か、strTol を使う
 */
export function str(s: string): string {
  return `${s.length} chars sha ${sha(s)} ${JSON.stringify(s.slice(0, 80))}`;
}

/**
 * 計算した小数を丸めずに含む文字の要約: 骨格の長さ・fingerprint・先頭。数は許容誤差で比べる（tolerant.ts）。
 * 1 つの数だけが少し変わるような小さな変化は、要約に埋もれて拾えないことがある
 */
export function strTol(s: string): string {
  return `${skeleton(s).length} chars ${fingerprint(s)} ${JSON.stringify(headOf(s, 80))}`;
}

/**
 * 丸めていない小数を含む文字（JSON など）の指紋: 数を除いた骨格のハッシュと、中の数の要約。
 * sin・exp・pow などを通った値のハッシュの代わりに使う。整数や固定のデータは、そのままハッシュにしてよい
 */
export function fingerprint(s: string): string {
  const nums = numbersIn(s);
  return `skel ${sha(skeleton(s))}${nums.length ? ` ${summary(nums, 'nums')}` : ''}`;
}

/** SVG 文字列の中の小数を PX 桁へ丸める（座標の式を組み替えたときの誤差を吸収する） */
export const roundNums = (s: string): string =>
  s.replace(/-?\d+\.\d+(?:e[+-]?\d+)?/g, (m) => String(Number(Number(m).toFixed(PX))));

/** 偽の要素（createElementNS が返すもの）を文字にする。タグ・属性・文字・子を順に書き、数は丸める */
export function dumpEl(e: FakeEl): string {
  const attrs = [...e.attrs.entries()].map(([k, v]) => ` ${k}="${roundNums(v)}"`).join('');
  const kids = e.children.map(dumpEl).join('');
  return `<${e.tag}${attrs}>${e.textContent ? roundNums(e.textContent) : ''}${kids}</${e.tag}>`;
}
