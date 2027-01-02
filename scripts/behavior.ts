/**
 * ページの今の振る舞いを記録し、前後で比べる（特性テスト）。ソースを組み直す前に記録しておき、組み直した後に比べる。
 * 使い方は DEVELOPMENT.md の「振る舞いの記録」
 *
 *   bun run build && bun run behavior save <保存先> [ページ…]   dist を開いて記録する。保存先は空か、まだないフォルダ
 *   bun run build && bun run behavior <保存先> [ページ…]        もう一度記録して、保存先と比べる
 *     --par 4      同時に開くページの数
 *     --lines 40   差のある記録ごとに出す差分の行数
 *     --out <dir>  比べたときの記録も残す
 *
 * dist をこのスクリプトの中の HTTP サーバで / に置き、ヘッドレスのブラウザで開く。
 * ブラウザは環境変数 BROWSER が先で、なければ Edge、Chrome の順に探す（scripts/headless.ts）。
 * 揺れを除くため、どの回も次のように固定する（ページの中の差し替えは scripts/behavior-page.ts の prelude）
 * - ページの時計を独自に進める。読み込みが終わるまでは 0 に止め、その後は setTimeout・setInterval の期限へ順に進める。
 *   Date・performance.now もこの時計から作る。日時は EPOCH から始まる
 * - ブラウザは仮想時間（Emulation.setVirtualTimePolicy）で動かし、ネットワークの読み込みを待つ間は止める
 * - Math.random を種付きに、requestAnimationFrame を 16 ms のタイマーに、ResizeObserver・IntersectionObserver を
 *   16 ms ごとの見回りに、Element.animate を長さだけ待って終えるものに、AudioContext を偽物に置き換える。
 *   シェーダの並列コンパイル（KHR_parallel_shader_compile）は無いことにする
 * - CSS の transition を切り、animation を止める。宣言したフォントは時計を進める前に全部読む
 * - WebGL の文脈は preserveDrawingBuffer を付けて作る（画面へ合成する前の絵を読む）
 * - Worker のあるページは 1 コマずつ進め、Worker の計算が終わるまで待つ（Worker は時計の外で動く）
 * - WebGL は SwiftShader で、2D の canvas はソフトウェアで描く。幅 1280 px・明るい配色・日本時間
 * - 状態ごとにブラウザのプロファイルを分ける（localStorage を持ち越さない）
 * - 同時に開く窓ごとにホストを分ける（127.0.0.1、127.0.0.2 …。macOS は w1.localhost、w2.localhost …。scripts/page-driver.ts）
 *
 * 状態は、開いた直後の「既定」のほかに 2 つ作る。数値の行を PageDown 1 回・選択肢を前へ 1 回動かした「a」と、
 * そこから数値の行を PageUp 2 回・選択肢を次へ 2 回動かした「b」。動かした後の設定（settings:/<id>/）を保存先の
 * states.json に記録し、その設定を読み込みの前に書いて開き直したものを記録する。比べるときは保存先の states.json を使う。
 * 楽器のページ（AUDIO）は偽の AudioContext への呼び出しも記録し、既定の状態で演奏のボタンを押した「演奏」も記録する。
 * ページ名を省くと、揺れの残るページ（UNSTABLE）は記録しない
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { collect, deriveExpr, type Snap } from './behavior-page';
import { foldForDiff, normalizeHtml } from './dist-normalize';
import { failUsage, needEmptyDir, takeOpt } from './lib/cli';
import { endIfArgsOnly } from './lib/heavy-lock';
import { pageSlug } from './lib/page-names';
import { allPages, DIST, launchBrowser, openPage, serveDist, type Viewport } from './page-driver';
import { gitDiff } from './text-diff';

/** 演奏のボタンを押してから記録するまでの仮想時間 [ms] */
const PLAY_MS = 4000;
/** 窓の大きさ（デスクトップ）。配色は明るい端末 */
const VIEWPORT: Viewport = { width: 1280, height: 900, mobile: false };
/** 偽の AudioContext を差し込むページと、演奏のボタン */
const AUDIO: Record<string, string> = {
  piano: '#tp-pp',
  organ: '#tp-pp',
  guitar: '#tp-pp',
  'fm-synth': '#tp-pp',
  'fm-synthesizer': '#tp-pp',
};
/** 2 回続けて記録しても一致しないページと、その理由。ページ名を渡したときだけ記録する */
const UNSTABLE: Record<string, string> = {
  impact: 'Worker が計算を実時間で進めてコマを送り、届いたコマの数が canvas に出る',
};

/** 1 つの状態 */
interface State {
  name: string;
  /** 読み込みの前に書く設定（JSON）。null なら書かない */
  storage: string | null;
  /** 開いた後に押す演奏のボタン */
  play?: string;
}

/* ---------- 引数 ---------- */
function usage(msg?: string): never {
  failUsage(
    '使い方:\n  bun run behavior save <保存先> [ページ…]\n  bun run behavior <保存先> [ページ…] [--par N] [--lines N] [--out <dir>]',
    msg,
  );
}
const args = process.argv.slice(2);
const opt = (k: string) => takeOpt(args, k, usage);
const par = Number(opt('--par') ?? 4),
  maxLines = Number(opt('--lines') ?? 40),
  outOpt = opt('--out');
if (!Number.isInteger(par) || par < 1) usage('--par には 1 以上の整数を渡してください');
if (!Number.isInteger(maxLines) || maxLines < 1) usage('--lines には 1 以上の整数を渡してください');
const saving = args[0] === 'save';
if (saving) args.shift();
const dirArg = args.shift();
if (!dirArg) usage();
const dir = resolve(dirArg);
/** ページの記録のファイル名 */
const fileOf = (page: string): string => `${pageSlug(page)}.txt`;
const all = allPages();
for (const p of args) if (!all.includes(p)) usage(`${p} というページはありません`);
if (!existsSync(join(DIST, 'index.html'))) usage('dist がありません。先に bun run build を打ってください');

let baseStates: Record<string, State[]> = {};
if (saving) {
  needEmptyDir(dir, usage);
} else {
  const f = join(dir, 'states.json');
  if (!existsSync(f)) usage(`記録がありません: ${f}`);
  baseStates = JSON.parse(readFileSync(f, 'utf8'));
  for (const p of args)
    if (!(p in baseStates) || !existsSync(join(dir, fileOf(p)))) usage(`${p} の記録が保存先にありません`);
  if (outOpt && resolve(outOpt) === dir) usage('--out には保存先と別のフォルダを渡してください');
}
const pages = args.length ? args : (saving ? all : all.filter((p) => p in baseStates)).filter((p) => !(p in UNSTABLE));

endIfArgsOnly();

const srv = await serveDist(par);
const browser = await launchBrowser('behavior').catch((e: unknown) => {
  srv.close();
  throw e;
});

/** 1 回開いた結果 */
interface Visit {
  snap: Snap;
  errors: string[];
  /** 既定の状態から作った a・b の設定（作るよう求めたときだけ） */
  derived?: [string | null, string | null];
}

/** page を state で開き、仮想時間を進めて記録する */
function visit(page: string, state: State, makeStates: boolean, origin: string): Promise<Visit> {
  return openPage(
    browser,
    { page, origin, viewport: VIEWPORT, scheme: 'light', storage: state.storage, audio: page in AUDIO },
    async ({ run, advance, errors, key }) => {
      if (state.play) {
        await run(`document.querySelector(${JSON.stringify(state.play)})?.click()`);
        await advance(PLAY_MS);
      }
      const snap = await run<Snap>(`(${collect})()`);
      const out: Visit = { snap, errors: [...errors] };
      if (makeStates) {
        const a = await run<string | null>(deriveExpr(page, key, -1, 1));
        await advance(100);
        const b = await run<string | null>(deriveExpr(page, key, 1, 2));
        out.derived = [a, b];
      }
      return out;
    },
  );
}

/** Vite が Worker・AudioWorklet に付ける `名前-ハッシュ.js`（dist-normalize の `名前.ハッシュ.拡張子` とは区切りが違う） */
const WORKER_ASSET = /(_astro\/[^"'\s<>()?#\\]*?)-[A-Za-z0-9_-]{8}\.(js|mjs|wasm)(?![A-Za-z0-9_-])/g;

/** 1 つの状態の記録を文章にする。_astro/ のハッシュとサーバのポートは比べないので消す */
function format(state: State, v: Visit, origin: string): string {
  const { snap } = v;
  const parts = [
    `## 状態 ${state.name}`,
    '### 設定',
    state.storage ?? '(既定)',
    ...(state.play ? ['### 押したボタン', state.play] : []),
    '### エラー',
    ...(v.errors.length ? v.errors : ['(なし)']),
    '### 本文',
    snap.text,
    '### 操作の状態',
    ...snap.controls,
    '### canvas',
    ...(snap.canvases.length ? snap.canvases : ['(なし)']),
    ...snap.svgs.flatMap((x, i) => [`### svg ${i + 1}`, foldForDiff(x)]),
    ...(snap.audio ? ['### 音の予約', ...(snap.audio.length ? snap.audio : ['(なし)'])] : []),
  ];
  return normalizeHtml(parts.join('\n')).replace(WORKER_ASSET, '$1-[ハッシュ].$2').replaceAll(origin, '(サーバ)');
}

/** 1 ページの全状態を記録する */
async function record(page: string, origin: string): Promise<{ text: string; states: State[]; ms: number }> {
  const t0 = Date.now();
  const given = baseStates[page];
  const first: State = given?.[0] ?? { name: '既定', storage: null };
  const v0 = await visit(page, first, !given, origin);
  const states: State[] = given ?? [first];
  if (!given) {
    const [a, b] = v0.derived ?? [null, null];
    if (a) states.push({ name: 'a', storage: a });
    if (b && b !== a) states.push({ name: 'b', storage: b });
    const play = AUDIO[page];
    if (play) states.push({ name: '演奏', storage: null, play });
  }
  const texts = [format(first, v0, origin)];
  for (const st of states.slice(1)) texts.push(format(st, await visit(page, st, false, origin), origin));
  return { text: `# ${page}\n${texts.join('\n')}\n`, states, ms: Date.now() - t0 };
}

/* ---------- 記録して、保存するか比べる ---------- */
const outDir = saving ? dir : outOpt ? resolve(outOpt) : null;
if (outDir) mkdirSync(outDir, { recursive: true });
const tmp = mkdtempSync(join(tmpdir(), 'behavior-'));
/* Ctrl+C では scripts/headless.ts が process.exit を呼び、下の finally が走らない */
process.on('exit', () => rmSync(tmp, { recursive: true, force: true }));
const newStates: Record<string, State[]> = {};
const times: [string, number][] = [];
let same = 0,
  changed = 0,
  failed = 0;
const started = Date.now();
const queue = [...pages];
try {
  await Promise.all(
    Array.from({ length: Math.min(par, queue.length) }, async (_, w) => {
      for (let page = queue.shift(); page && !browser.closed; page = queue.shift()) {
        const r = await record(page, srv.origins[w] as string).catch((e: unknown) => {
          console.log(`── 記録できません ${page}: ${String(e).slice(0, 300)}`);
          failed++;
          return null;
        });
        if (!r) continue;
        times.push([page, r.ms]);
        newStates[page] = r.states;
        if (outDir) writeFileSync(join(outDir, fileOf(page)), r.text);
        if (saving) {
          console.log(`${page}  ${(r.ms / 1000).toFixed(1)} 秒  状態 ${r.states.length}`);
          continue;
        }
        const before = readFileSync(join(dir, fileOf(page)), 'utf8');
        if (before === r.text) {
          same++;
          console.log(`${page}  ${(r.ms / 1000).toFixed(1)} 秒  一致`);
          continue;
        }
        changed++;
        const body = gitDiff(tmp, before, r.text);
        console.log(`── 差分 ${page}  ${(r.ms / 1000).toFixed(1)} 秒`);
        for (const l of body.slice(0, maxLines)) console.log(l.length > 400 ? `${l.slice(0, 400)} …` : l);
        if (body.length > maxLines) console.log(`… 残り ${body.length - maxLines} 行（--lines で増やせます）`);
      }
    }),
  );
  if (browser.closed && queue.length) {
    console.log(`── ブラウザとの接続が切れたため、${queue.length} ページを開いていません: ${queue.join(' ')}`);
    failed += queue.length;
  }
} finally {
  browser.close();
  srv.close();
  rmSync(tmp, { recursive: true, force: true });
}
if (outDir) {
  const sorted = Object.fromEntries(Object.entries(newStates).sort(([a], [b]) => (a < b ? -1 : 1)));
  writeFileSync(join(outDir, 'states.json'), `${JSON.stringify(sorted, null, 1)}\n`);
}
times.sort((a, b) => b[1] - a[1]);
console.log(
  `\n${pages.length} ページ ${((Date.now() - started) / 1000).toFixed(0)} 秒（同時に ${par}）。遅い順: ${times
    .slice(0, 5)
    .map(([p, ms]) => `${p} ${(ms / 1000).toFixed(1)} 秒`)
    .join('、')}`,
);
if (!args.length) {
  for (const [p, why] of Object.entries(UNSTABLE))
    console.log(`記録しないページ ${p}: ${why}（名前を渡せば記録します）`);
  const fresh = saving ? [] : all.filter((p) => !(p in baseStates) && !(p in UNSTABLE));
  if (fresh.length) console.log(`基準の記録にないので比べていないページ: ${fresh.join(' ')}`);
}
if (saving) {
  console.log(
    `記録 ${pages.length - failed} ページを ${dir} へ保存しました${failed ? `（記録できないページ ${failed}）` : ''}`,
  );
  process.exit(failed ? 1 : 0);
}
console.log(`一致 ${same}、差分 ${changed}、記録できない ${failed}`);
process.exit(changed || failed ? 1 : 0);
