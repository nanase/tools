/**
 * dist のページをヘッドレスのブラウザで開き、揺れを除いて仮想時間を進める共通の仕組み。
 * scripts/behavior.ts（振る舞いの記録）・scripts/style.ts（計算後スタイルの記録）・scripts/layout.ts（崩れの検査）・
 * scripts/shot-diff.ts（前後の画像比較）が使う。
 * 揺れを除く中身（ページの中の差し替え）は scripts/behavior-page.ts の prelude。固定する内容は behavior.ts の冒頭を参照
 */
import { createReadStream, existsSync, readdirSync, statSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BASE } from '../src/data/redirects';
import { fakeAudio, observers, type PreludeCfg, pageClock, prelude } from './behavior-page';
import { browserBin, launchHeadless, reap } from './headless';
import { drawPrelude } from './layout-draw-page';
import { CdpPending } from './lib/cdp-pending';
import { sleep } from './lib/sleep';

export const DIST = fileURLToPath(new URL('../dist', import.meta.url));
/** 仮想時間の始まり（2026-01-01 00:00 UTC）[s] */
const EPOCH = 1767225600;
/** 読み込みが終わってから記録するまでの仮想時間 [ms] */
const OPEN_MS = 1000;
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

/** src/pages の全ページ名（index を含む） */
export function allPages(): string[] {
  return readdirSync(new URL('../src/pages/', import.meta.url))
    .filter((f) => f.endsWith('.astro'))
    .map((f) => f.slice(0, -6))
    .sort();
}

/** ページの URL の道筋 */
const pagePath = (page: string): string => (page === 'index' ? BASE : `${BASE}${page}/`);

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
/** dist（ビルドの出力のフォルダ）を返す */
const serve = (dist: string) => (req: IncomingMessage, res: ServerResponse) => {
  const path = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname);
  let f = join(dist, path.slice(BASE.length));
  if (existsSync(f) && statSync(f).isDirectory()) f = join(f, 'index.html');
  if (!path.startsWith(BASE) || !f.startsWith(dist) || !existsSync(f)) {
    res.writeHead(404).end();
    return;
  }
  res.writeHead(200, { 'content-type': MIME[extname(f)] ?? 'application/octet-stream' });
  createReadStream(f).pipe(res);
};

interface Origins {
  /** 窓の数だけのオリジン（ホストは窓ごとに違い、ポートは OS が選ぶ） */
  origins: string[];
  close(): void;
}

/**
 * 窓 i（0 から）のホストと、サーバが待ち受けるアドレス。
 * Linux・Windows は 127.0.0.<i + 1> で、アドレスがそのままホストになる。macOS は 127.0.0.1 のほかを待ち受けられないので、
 * 127.0.0.1 で待ち受け、ホストは w<i + 1>.localhost にする（Chrome・Edge は *.localhost を自分で loopback へ引く）。
 * どちらも窓ごとにホストが違うので、ブラウザには別のサイトに見える
 */
function windowHost(i: number): { host: string; bind: string } {
  return process.platform === 'darwin'
    ? { host: `w${i + 1}.localhost`, bind: '127.0.0.1' }
    : { host: `127.0.0.${i + 1}`, bind: `127.0.0.${i + 1}` };
}

/*
 * 同じサイトのページは 1 つのレンダラのプロセスにまとめられることがある。同時に開いたほかのページの処理が
 * 記録に響かないよう、窓ごとにホストを分けて別のサイトとして開く。サイトはポートで分かれないので、ポートでは分けられない。
 * 待ち受けに失敗したら、できていたサーバを止めてから例外にする（残すと開いたサーバのせいでプロセスが終わらない）。
 * dist を省くと、この作業ツリーの dist を配る
 */
export async function serveDist(par: number, dist = DIST): Promise<Origins> {
  const servers = await Promise.allSettled(
    Array.from({ length: par }, async (_, i) => {
      const sv = createServer(serve(dist));
      await new Promise<void>((ok, ng) => {
        sv.once('error', ng);
        sv.listen(0, windowHost(i).bind, ok);
      });
      return sv;
    }),
  );
  const closeAll = () => {
    for (const r of servers)
      if (r.status === 'fulfilled') {
        r.value.close();
        r.value.closeAllConnections();
      }
  };
  const failed = servers.find((r) => r.status === 'rejected');
  if (failed) {
    closeAll();
    throw failed.reason;
  }
  return {
    origins: servers.map((r, i) => {
      const sv = (r as PromiseFulfilledResult<ReturnType<typeof createServer>>).value;
      return `http://${windowHost(i).host}:${(sv.address() as { port: number }).port}`;
    }),
    close: closeAll,
  };
}

/* ---------- ブラウザ（CDP、セッションを 1 本の接続にまとめる） ---------- */
type Msg = {
  id?: number;
  method?: string;
  sessionId?: string;
  params?: Record<string, unknown>;
  result?: Record<string, unknown>;
  error?: { message: string };
};

export interface Browser {
  /** CDP の命令を送って応答を待つ。ms を過ぎても応答がなければ例外にする */
  send(method: string, params?: object, sessionId?: string, ms?: number): Promise<Record<string, unknown>>;
  listeners: Set<(m: Msg) => void>;
  /** ブラウザとの接続が切れた。待っている命令はすべて失敗にし、残りのページは開かない */
  readonly closed: boolean;
  /** ブラウザを止めてプロファイルを消す */
  close(): void;
  /** close と同じことを、ほかの窓の処理を止めずに行う */
  stop(): Promise<void>;
}

/** WebSocket がつながるのを待つ上限 [ms] */
const CONNECT_WAIT = 20_000;

/**
 * ヘッドレスのブラウザを起動して CDP でつなぐ。
 * 2D の canvas は GPU で描くと、GPU のメモリが足りないときにソフトウェアの描画へ移ることがあり、縁のなめらかさが変わる。
 * 負荷が高いときにだけ絵が変わるので、初めからソフトウェアで描く。bin を省くと scripts/headless.ts の browserBin() で探す。
 * extra は起動の引数に足す。
 * つながらなかったときは、取り残しを片付け、新しいプロファイルで 1 回だけやり直す。つながった後の切断はやり直さない
 */
export async function launchBrowser(name: string, bin = browserBin(), extra: string[] = []): Promise<Browser> {
  try {
    return await connect(name, bin, extra);
  } catch (e) {
    console.error(`ブラウザを起動できなかったので、もう一度だけ試します: ${String(e).slice(0, 200)}`);
    reap();
    return connect(name, bin, extra);
  }
}

/** ws へつなぐ。上限を過ぎてもつながらなければ例外にする */
async function openSock(url: string): Promise<WebSocket> {
  const sock = new WebSocket(url);
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await new Promise((ok, ng) => {
      const fail = () => ng(new Error('ブラウザに CDP でつながりません'));
      sock.onopen = ok;
      sock.onerror = fail;
      sock.onclose = fail;
      timer = setTimeout(fail, CONNECT_WAIT);
    });
    return sock;
  } catch (e) {
    sock.close();
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

async function connect(name: string, bin: string, extra: string[]): Promise<Browser> {
  const { endpoint, close, stop } = launchHeadless(
    name,
    [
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
      ...extra,
    ],
    bin,
  );
  /* つながる前に失敗したら、どこで失敗してもブラウザを残さない */
  const sock = await endpoint()
    .then(openSock)
    .catch(async (e: unknown) => {
      await stop();
      throw e;
    });
  let lastId = 0,
    closed = false;
  const waiting = new CdpPending<Msg>();
  const listeners = new Set<(m: Msg) => void>();
  sock.onclose = () => {
    closed = true;
    waiting.close({ error: { message: 'ブラウザとの接続が切れました' } });
  };
  sock.onmessage = (e) => {
    const m = JSON.parse(String(e.data)) as Msg;
    if (m.id) {
      waiting.resolve(m.id, m);
    } else {
      if (m.method === 'Target.detachedFromTarget' && typeof m.params?.sessionId === 'string')
        waiting.detach(m.params.sessionId, { error: { message: 'セッションが切れました' } });
      for (const f of listeners) f(m);
    }
  };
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
        waiting.set(id, sessionId, ok);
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
  return {
    send,
    listeners,
    get closed() {
      return closed;
    },
    close,
    stop,
  };
}

/* ---------- 1 ページを開く ---------- */
export interface Viewport {
  width: number;
  height: number;
  /** スマホとして開く（meta viewport に従い、タッチ操作・hover なしになる） */
  mobile: boolean;
}

export interface OpenOpts {
  page: string;
  /** serveDist の origins のどれか */
  origin: string;
  viewport: Viewport;
  /** 端末の配色（prefers-color-scheme） */
  scheme: 'light' | 'dark';
  /** 読み込みの前に書く設定（settings:/tools/<id>/）の JSON。null なら書かない */
  storage: string | null;
  /** 配色の固定（localStorage の theme）。null なら端末に合わせる */
  theme?: 'light' | 'dark' | null;
  /** 偽の AudioContext を差し込むか */
  audio: boolean;
  /** WebGL の描画命令を省き、読み返しを記録する */
  skipWebGLDraw?: boolean;
  /** 移動の前に呼ぶ（CDP のドメインを開くなど）。この間は advance を使えない */
  setup?: (p: PageHandle) => Promise<void>;
}

/** 開いたページを操作する手 */
export interface PageHandle {
  /** このページのセッションへ命令を送る */
  s(method: string, params?: object): Promise<Record<string, unknown>>;
  /** 式を評価して値を返す */
  run<T>(expr: string): Promise<T>;
  /** ページの時計を ms だけ進める。Worker のあるページは 1 コマずつ進め、そのたびに Worker の計算を待つ */
  advance(ms: number): Promise<void>;
  /** 例外とコンソールのエラー（開いてからの分が溜まっていく） */
  errors: string[];
  /** このページのセッションのイベントを聞く。戻り値で聞くのをやめる */
  listen(f: (method: string, params: Record<string, unknown>) => void): () => void;
  /** 設定を保存するキー（settings:/tools/<id>/） */
  key: string;
  /** fn を呼ぶまでの実時間 [ms]。load は文脈を作ってから読み込みが終わるまで、settle はその後 OPEN_MS だけ進めた分 */
  opened: { load: number; settle: number };
}

/**
 * page を開き、読み込みが終わって OPEN_MS だけ進めたところで fn を呼ぶ。fn の後でブラウザの文脈を捨てる
 */
export async function openPage<T>(b: Browser, o: OpenOpts, fn: (p: PageHandle) => Promise<T>): Promise<T> {
  const { send, listeners } = b;
  const t0 = Date.now();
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
    const taps = new Set<(method: string, params: Record<string, unknown>) => void>();
    const on = (m: Msg) => {
      if (m.sessionId !== sessionId || !m.params) return;
      const p = m.params as Record<string, never>;
      for (const f of taps) f(m.method ?? '', p);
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
      const v = o.viewport;
      await s('Emulation.setDeviceMetricsOverride', {
        width: v.width,
        height: v.height,
        deviceScaleFactor: 1,
        mobile: v.mobile,
      });
      if (v.mobile) await s('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
      await s('Emulation.setEmulatedMedia', {
        features: [
          { name: 'prefers-color-scheme', value: o.scheme },
          { name: 'prefers-reduced-motion', value: 'no-preference' },
        ],
      });
      await s('Emulation.setTimezoneOverride', { timezoneId: 'Asia/Tokyo' });
      await s('Emulation.setLocaleOverride', { locale: 'ja-JP' });
      await s('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: true });
      const path = pagePath(o.page);
      const key = `settings:${path}`;
      const cfg: PreludeCfg = { seed: 1, frame: FRAME, key, storage: o.storage, audio: o.audio };
      await s('Page.addScriptToEvaluateOnNewDocument', {
        source: `(${prelude})(${JSON.stringify(cfg)}, ${pageClock}, ${observers}, ${fakeAudio})`,
      });
      const drawScript = drawPrelude(o.skipWebGLDraw);
      if (drawScript) await s('Page.addScriptToEvaluateOnNewDocument', { source: drawScript });
      if (o.theme)
        await s('Page.addScriptToEvaluateOnNewDocument', {
          source: `if (window === window.top) try { localStorage.setItem('theme', ${JSON.stringify(o.theme)}) } catch {}`,
        });
      const run = async <R>(expr: string): Promise<R> => {
        const r = (await s('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true })) as {
          result?: { value?: R };
          exceptionDetails?: { text: string; exception?: { description?: string } };
        };
        if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
        return r.result?.value as R;
      };
      const handle: PageHandle = {
        s,
        run,
        errors,
        key,
        listen(f) {
          taps.add(f);
          return () => taps.delete(f);
        },
        advance: async () => undefined,
        opened: { load: 0, settle: 0 },
      };
      await o.setup?.(handle);
      await s('Emulation.setVirtualTimePolicy', { policy: 'pause', initialVirtualTime: EPOCH });
      await s('Page.navigate', { url: o.origin + path });
      /*
       * Worker の計算が終わるまで、仮想時間を止めたまま待つ。Worker は仮想時間の外で動くので、待たないと応答の届く
       * 仮想時刻が実時間の速さで揺れる。Worker に式を評価させると、計算の途中なら終わるまで応答が来ない。
       * 送ったばかりの指示より先に評価されることがあるので、少し空けて 2 回評価する。
       * 応答は仮想時間を止めている間は主スレッドへ届かず（MessageChannel も同じ）、次に進めた最初に処理される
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
          if (crashed || b.closed) throw new Error(crashed ? 'ページが落ちました' : 'ブラウザとの接続が切れました');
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
      /** ページの時計（scripts/behavior-page.ts の prelude）を ms だけ進める */
      let pageNow = 0;
      handle.advance = async (ms: number) => {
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
      const t1 = Date.now();
      await handle.advance(OPEN_MS);
      handle.opened = { load: t1 - t0, settle: Date.now() - t1 };
      return await fn(handle);
    } finally {
      listeners.delete(on);
    }
  } finally {
    await send('Target.disposeBrowserContext', { browserContextId }).catch(() => undefined);
  }
}
