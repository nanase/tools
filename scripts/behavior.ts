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
 * dist をこのスクリプトの中の HTTP サーバで /tools/ に置き、ヘッドレスの Edge（なければ環境変数 BROWSER のブラウザ）で開く。
 * 揺れを除くため、どの回も次のように固定する（ページの中の差し替えは scripts/behavior-page.ts の prelude）
 * - ページの時計を自前で進める。読み込みが終わるまでは 0 に止め、その後は setTimeout・setInterval の期限へ順に進める。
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
 * - 同時に開く窓ごとにホストを分ける（127.0.0.1、127.0.0.2 …）
 *
 * 状態は、開いた直後の「既定」のほかに 2 つ作る。数値の行を PageDown 1 回・選択肢を前へ 1 回動かした「a」と、
 * そこから数値の行を PageUp 2 回・選択肢を次へ 2 回動かした「b」。動かした後の設定（settings:/tools/<id>/）を保存先の
 * states.json に控え、その設定を読み込みの前に書いて開き直したものを記録する。比べるときは保存先の states.json を使う。
 * 楽器のページ（AUDIO）は偽の AudioContext への呼び出しも記録し、既定の状態で演奏のボタンを押した「演奏」も記録する。
 * ページ名を省くと、揺れの残るページ（UNSTABLE）は記録しない
 */
import {
  createReadStream,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { collect, derive, fakeAudio, observers, type PreludeCfg, pageClock, prelude, type Snap } from './behavior-page';
import { foldForDiff, normalizeHtml } from './dist-normalize';
import { launchHeadless } from './headless';
import { gitDiff } from './text-diff';

const DIST = fileURLToPath(new URL('../dist', import.meta.url));
/** 仮想時間の始まり（2026-01-01 00:00 UTC）[s] */
const EPOCH = 1767225600;
/** 読み込みが終わってから記録するまでの仮想時間 [ms] */
const OPEN_MS = 1000;
/** 演奏のボタンを押してから記録するまでの仮想時間 [ms] */
const PLAY_MS = 4000;
/** 仮想時間を一度に進める幅 [ms] */
const CHUNK = 100;
/** 読み込みが終わるのを待つ回数の上限（1 回に CHUNK だけ進める） */
const LOAD_STEPS = 300;
/** ページの時計を 1 回進めるときに、仮想時間を CHUNK ずつ進める回数の上限（時計が進まないページで止まらないように） */
const ADVANCE_LIMIT = 1000;
/** 1 コマの間隔 [ms] */
const FRAME = 16;
/** 仮想時間が CHUNK だけ進むのを待つ実時間の上限 [ms] */
const STALL = 600000;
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
  if (msg) console.error(msg);
  console.error(
    '使い方:\n  bun run behavior save <保存先> [ページ…]\n  bun run behavior <保存先> [ページ…] [--par N] [--lines N] [--out <dir>]',
  );
  process.exit(2);
}
const args = process.argv.slice(2);
const opt = (k: string) => {
  const i = args.indexOf(k);
  if (i < 0) return undefined;
  const v = args[i + 1];
  if (v === undefined) usage(`${k} の値がありません`);
  args.splice(i, 2);
  return v;
};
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
const all = readdirSync(new URL('../src/pages/', import.meta.url))
  .filter((f) => f.endsWith('.astro'))
  .map((f) => f.slice(0, -6))
  .sort();
for (const p of args) if (!all.includes(p)) usage(`${p} というページはありません`);
if (!existsSync(join(DIST, 'index.html'))) usage('dist がありません。先に bun run build を打ってください');

let baseStates: Record<string, State[]> = {};
if (saving) {
  if (existsSync(dir) && (!statSync(dir).isDirectory() || readdirSync(dir).length > 0))
    usage(`保存先が空のフォルダではありません: ${dir}`);
} else {
  const f = join(dir, 'states.json');
  if (!existsSync(f)) usage(`記録がありません: ${f}`);
  baseStates = JSON.parse(readFileSync(f, 'utf8'));
  for (const p of args)
    if (!(p in baseStates) || !existsSync(join(dir, `${p}.txt`))) usage(`${p} の記録が保存先にありません`);
  if (outOpt && resolve(outOpt) === dir) usage('--out には保存先と別のフォルダを渡してください');
}
const pages = args.length ? args : (saving ? all : all.filter((p) => p in baseStates)).filter((p) => !(p in UNSTABLE));

/* ---------- dist を配る ---------- */
const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.wasm': 'application/wasm',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.mid': 'audio/midi',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml',
};
/** dist を返す。同時に開く窓ごとに別のホスト（127.0.0.1、127.0.0.2 …）で配る */
const serve = (req: IncomingMessage, res: ServerResponse) => {
  const path = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname);
  let f = join(DIST, path.slice(7));
  if (existsSync(f) && statSync(f).isDirectory()) f = join(f, 'index.html');
  if (!path.startsWith('/tools/') || !f.startsWith(DIST) || !existsSync(f)) {
    res.writeHead(404).end();
    return;
  }
  res.writeHead(200, { 'content-type': MIME[extname(f)] ?? 'application/octet-stream' });
  createReadStream(f).pipe(res);
};
/*
 * 同じサイトのページは 1 つのレンダラのプロセスにまとめられることがある。同時に開いたほかのページの処理が
 * 記録に響かないよう、窓ごとにホストを分けて別のサイトとして開く
 */
const servers = await Promise.all(
  Array.from({ length: par }, async (_, i) => {
    const sv = createServer(serve);
    await new Promise<void>((ok) => sv.listen(0, `127.0.0.${i + 1}`, ok));
    return sv;
  }),
);
const origins = servers.map((sv, i) => `http://127.0.0.${i + 1}:${(sv.address() as { port: number }).port}`);

/* ---------- ブラウザ（CDP、セッションを 1 本の接続にまとめる） ---------- */
/*
 * 2D の canvas は GPU で描くと、GPU のメモリが足りないときにソフトウェアの描画へ移ることがあり、縁のなめらかさが変わる。
 * 負荷が高いときにだけ絵が変わるので、初めからソフトウェアで描く
 */
const { port, close } = launchHeadless('behavior', [
  '--use-angle=swiftshader',
  '--enable-unsafe-swiftshader',
  '--disable-accelerated-2d-canvas',
  '--autoplay-policy=no-user-gesture-required',
  '--disable-background-timer-throttling',
  '--disable-renderer-backgrounding',
  '--disable-backgrounding-occluded-windows',
  '--force-color-profile=srgb',
  '--force-device-scale-factor=1',
  '--hide-scrollbars',
]);
const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

type Msg = {
  id?: number;
  method?: string;
  sessionId?: string;
  params?: Record<string, unknown>;
  result?: Record<string, unknown>;
  error?: { message: string };
};
let ws: WebSocket | null = null;
for (let i = 0; i < 100 && !ws; i++) {
  const r = await fetch(`http://127.0.0.1:${port}/json/version`).catch(() => null);
  if (r?.ok) ws = new WebSocket(((await r.json()) as { webSocketDebuggerUrl: string }).webSocketDebuggerUrl);
  else await sleep(200);
}
if (!ws) throw new Error('ブラウザに CDP でつながりません');
const sock = ws;
await new Promise((ok, ng) => {
  sock.onopen = ok;
  sock.onerror = () => ng(new Error('ブラウザに CDP でつながりません'));
});
let lastId = 0,
  /** ブラウザとの接続が切れた。待っている命令はすべて失敗にし、残りのページは開かない */
  closed = false;
const waiting = new Map<number, (m: Msg) => void>();
const listeners = new Set<(m: Msg) => void>();
sock.onclose = () => {
  closed = true;
  for (const f of waiting.values()) f({ error: { message: 'ブラウザとの接続が切れました' } });
  waiting.clear();
};
sock.onmessage = (e) => {
  const m = JSON.parse(String(e.data)) as Msg;
  if (m.id) {
    waiting.get(m.id)?.(m);
    waiting.delete(m.id);
  } else for (const f of listeners) f(m);
};
/** CDP の命令を送って返事を待つ。ms を過ぎても返事がなければ例外にする */
async function send(
  method: string,
  params: object = {},
  sessionId?: string,
  ms = STALL,
): Promise<Record<string, unknown>> {
  if (closed) throw new Error(`${method}: ブラウザとの接続が切れました`);
  const id = ++lastId;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const m = await Promise.race([
    new Promise<Msg>((ok) => {
      waiting.set(id, ok);
      sock.send(JSON.stringify({ id, method, params, sessionId }));
    }),
    new Promise<never>((_, ng) => {
      timer = setTimeout(() => {
        waiting.delete(id);
        ng(new Error(`${method} の返事が ${ms / 1000} 秒ありません`));
      }, ms);
    }),
  ]).finally(() => clearTimeout(timer));
  if (m.error) throw new Error(`${method}: ${m.error.message}`);
  return m.result ?? {};
}

/** 1 回開いた結果 */
interface Visit {
  snap: Snap;
  errors: string[];
  /** 既定の状態から作った a・b の設定（作るよう求めたときだけ） */
  derived?: [string | null, string | null];
}

/** page を state で開き、仮想時間を進めて記録する */
async function visit(page: string, state: State, makeStates: boolean, origin: string): Promise<Visit> {
  const { browserContextId } = await send('Target.createBrowserContext', { disposeOnDetach: true });
  try {
    const { targetId } = await send('Target.createTarget', { url: 'about:blank', browserContextId });
    const { sessionId } = (await send('Target.attachToTarget', { targetId, flatten: true })) as { sessionId: string };
    const s = (method: string, params: object = {}) => send(method, params, sessionId);
    const errors: string[] = [];
    let expired = 0,
      crashed = false;
    /** ページの Worker のセッション */
    const workers = new Set<string>();
    const on = (m: Msg) => {
      if (m.sessionId !== sessionId || !m.params) return;
      const p = m.params as Record<string, never>;
      if (m.method === 'Emulation.virtualTimeBudgetExpired') expired++;
      else if (m.method === 'Inspector.targetCrashed') crashed = true;
      else if (m.method === 'Target.attachedToTarget') {
        const info = p.targetInfo as { type: string };
        if (info.type === 'worker') workers.add(p.sessionId);
      } else if (m.method === 'Target.detachedFromTarget') workers.delete(p.sessionId);
      else if (m.method === 'Runtime.exceptionThrown') {
        const d = p.exceptionDetails as { text: string; exception?: { description?: string } };
        errors.push(`例外: ${(d.exception?.description ?? d.text).split('\n')[0]}`);
      } else if (m.method === 'Runtime.consoleAPICalled' && (p.type === 'error' || p.type === 'assert')) {
        const a = p.args as { value?: unknown; description?: string }[];
        errors.push(`console.${p.type}: ${a.map((x) => String(x.value ?? x.description ?? '')).join(' ')}`);
      } else if (m.method === 'Log.entryAdded') {
        const e = p.entry as { level: string; source: string; text: string; url?: string };
        if (e.level === 'error') errors.push(`${e.source}: ${e.text}${e.url ? ` ${e.url}` : ''}`);
      }
    };
    listeners.add(on);
    try {
      await s('Page.enable');
      await s('Runtime.enable');
      await s('Log.enable');
      await s('Inspector.enable');
      await s('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
      await s('Emulation.setEmulatedMedia', {
        features: [
          { name: 'prefers-color-scheme', value: 'light' },
          { name: 'prefers-reduced-motion', value: 'no-preference' },
        ],
      });
      await s('Emulation.setTimezoneOverride', { timezoneId: 'Asia/Tokyo' });
      await s('Emulation.setLocaleOverride', { locale: 'ja-JP' });
      await s('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: true });
      const path = page === 'index' ? '/tools/' : `/tools/${page}/`;
      const key = `settings:${path}`;
      const cfg: PreludeCfg = { seed: 1, frame: FRAME, key, storage: state.storage, audio: page in AUDIO };
      await s('Page.addScriptToEvaluateOnNewDocument', {
        source: `(${prelude})(${JSON.stringify(cfg)}, ${pageClock}, ${observers}, ${fakeAudio})`,
      });
      await s('Emulation.setVirtualTimePolicy', { policy: 'pause', initialVirtualTime: EPOCH });
      await s('Page.navigate', { url: origin + path });
      const run = async <T>(expr: string): Promise<T> => {
        const r = (await s('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true })) as {
          result?: { value?: T };
          exceptionDetails?: { text: string; exception?: { description?: string } };
        };
        if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
        return r.result?.value as T;
      };
      /**
       * Worker の計算が終わるまで、仮想時間を止めたまま待つ。Worker は仮想時間の外で動くので、待たないと返事の届く
       * 仮想時刻が実時間の速さで揺れる。Worker に式を評価させると、計算の途中なら終わるまで返事が来ない。
       * 送ったばかりの指示より先に評価されることがあるので、少し空けて 2 回評価する。
       * 返事は仮想時間を止めている間は主スレッドへ届かず（MessageChannel も同じ）、次に進めた最初に処理される
       */
      const quiesce = async () => {
        for (let k = 0; k < 2 && workers.size; k++) {
          await Promise.all(
            [...workers].map((w) => send('Runtime.evaluate', { expression: '0' }, w).catch(() => undefined)),
          );
          await sleep(5);
        }
      };
      /** 仮想時間を step だけ進めて止まるのを待つ。ネットワークの読み込みを待つ間は止まる */
      const grant = async (step: number) => {
        const want = expired + 1,
          t0 = Date.now();
        await s('Emulation.setVirtualTimePolicy', { policy: 'pauseIfNetworkFetchesPending', budget: step });
        while (expired < want) {
          if (crashed || closed) throw new Error(crashed ? 'ページが落ちました' : 'ブラウザとの接続が切れました');
          if (Date.now() - t0 > STALL) {
            /* 主スレッドが応答しなければ、終わらない処理（時刻を見て回るループなど）に入っている */
            const alive = await send('Runtime.evaluate', { expression: '0' }, sessionId, 5000).then(
              () => '主スレッドは応答します',
              () => '主スレッドが応答しません',
            );
            throw new Error(`仮想時間が ${STALL / 1000} 秒進みません（${alive}）`);
          }
          await sleep(5);
        }
      };
      /** ページの時計（scripts/behavior-page.ts の prelude）を ms だけ進める。Worker のあるページは 1 コマずつ進め、
       * そのたびに Worker の計算を待つ */
      let pageNow = 0;
      const advance = async (ms: number) => {
        for (let t = 0; t < ms; ) {
          const step = Math.min(workers.size ? FRAME : CHUNK, ms - t);
          t += step;
          pageNow += step;
          await run(`window.__behaviorUntil(${pageNow})`);
          for (let n = 0; !(await run<boolean>('window.__behaviorIdle()')); n++) {
            if (n >= ADVANCE_LIMIT) throw new Error(`ページの時計が ${pageNow} ms に届きません`);
            await grant(CHUNK);
          }
          await quiesce();
        }
      };
      /*
       * 読み込みが終わるまで仮想時間を進める。ページの時計とタイマーは止めてあるので、この間に仮想時間がどれだけ
       * 進んでもページからは見えない。終わったらページの時計を OPEN_MS だけ進めて記録する。
       * フォントは使う文字が出たときに実時間で読まれ、canvas の文字がどちらの書体で描かれるかが揺れる。宣言したものを先に全部読む
       */
      const loaded = `document.readyState === 'complete' && document.fonts.status === 'loaded' &&
        [...document.fonts].map((f) => (f.status === 'unloaded' && f.load().catch(() => {}), f.status))
          .every((s) => s === 'loaded' || s === 'error')`;
      for (let i = 0; !(await run<boolean>(loaded)); i++) {
        if (i >= LOAD_STEPS) throw new Error(`読み込みが ${(LOAD_STEPS * CHUNK) / 1000} 秒で終わりません`);
        await grant(CHUNK);
      }
      const status = await run<number>("performance.getEntriesByType('navigation')[0]?.responseStatus ?? 0");
      if (status !== 200) throw new Error(`ページの応答が ${status} です`);
      await advance(OPEN_MS);
      if (state.play) {
        await run(`document.querySelector(${JSON.stringify(state.play)})?.click()`);
        await advance(PLAY_MS);
      }
      const snap = await run<Snap>(`(${collect})()`);
      const out: Visit = { snap, errors: [...errors] };
      if (makeStates) {
        const a = await run<string | null>(`(${derive})(${JSON.stringify(key)}, -1, 1)`);
        await advance(CHUNK);
        const b = await run<string | null>(`(${derive})(${JSON.stringify(key)}, 1, 2)`);
        out.derived = [a, b];
      }
      return out;
    } finally {
      listeners.delete(on);
    }
  } finally {
    await send('Target.disposeBrowserContext', { browserContextId }).catch(() => undefined);
  }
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
      for (let page = queue.shift(); page && !closed; page = queue.shift()) {
        const r = await record(page, origins[w] as string).catch((e: unknown) => {
          console.log(`── 記録できません ${page}: ${String(e).slice(0, 300)}`);
          failed++;
          return null;
        });
        if (!r) continue;
        times.push([page, r.ms]);
        newStates[page] = r.states;
        if (outDir) writeFileSync(join(outDir, `${page}.txt`), r.text);
        if (saving) {
          console.log(`${page}  ${(r.ms / 1000).toFixed(1)} 秒  状態 ${r.states.length}`);
          continue;
        }
        const before = readFileSync(join(dir, `${page}.txt`), 'utf8');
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
  if (closed && queue.length) {
    console.log(`── ブラウザとの接続が切れたため、${queue.length} ページを開いていません: ${queue.join(' ')}`);
    failed += queue.length;
  }
} finally {
  close();
  for (const sv of servers) sv.close();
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
