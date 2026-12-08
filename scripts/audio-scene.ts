/**
 * ヘッドレスのブラウザ（CDP）でページを開き、scripts/loudness-scenes.ts の場面を再生する。
 * scripts/loudness.ts と scripts/audio-golden.ts が使う
 */
import type { Scene } from './loudness-scenes';

export const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

/** ブラウザの CDP が受け付けるまで待つ */
export async function cdp(port: number): Promise<{ webSocketDebuggerUrl: string }> {
  for (let i = 0; i < 100; i++) {
    const r = await fetch(`http://127.0.0.1:${port}/json/version`).catch(() => null);
    if (r?.ok) return r.json();
    await sleep(200);
  }
  throw new Error('ブラウザに CDP でつながりません');
}

type Reply = { result?: { result?: { value?: unknown }; exceptionDetails?: unknown } };

export interface Tab {
  ws: WebSocket;
  send(method: string, params?: object): Promise<Reply>;
  /** 式を流して値を返す（Promise なら待つ。ユーザーの操作として扱う） */
  run<T>(expr: string): Promise<T>;
  close(): Promise<void>;
}

export async function openTab(port: number): Promise<Tab> {
  const t = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
  const ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((ok) => {
    ws.onopen = ok;
  });
  let id = 0;
  const wait = new Map<number, (m: Reply) => void>();
  ws.onmessage = (e) => {
    const m = JSON.parse(String(e.data));
    wait.get(m.id)?.(m);
    wait.delete(m.id);
  };
  /* タブが落ちて接続が切れたら、待っている命令を例外にする（返事は来ない） */
  ws.onclose = () => {
    for (const f of wait.values()) f({ result: { exceptionDetails: 'タブとの接続が切れました' } });
    wait.clear();
  };
  const send = (method: string, params: object = {}) =>
    new Promise<Reply>((ok) => {
      wait.set(++id, ok);
      ws.send(JSON.stringify({ id, method, params }));
    });
  const run = async <T>(expr: string): Promise<T> => {
    const r = await send('Runtime.evaluate', {
      expression: expr,
      awaitPromise: true,
      returnByValue: true,
      userGesture: true,
    });
    if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 300));
    return r.result?.result?.value as T;
  };
  const close = async () => {
    await send('Page.close').catch(() => {});
    ws.close();
  };
  return { ws, send, run, close };
}

/** ボタンが押せる（あって、無効でない）まで待つ。計算中は無効にするページ（雷など）が、重い環境でも押せるように */
async function ready(tab: Tab, selector: string): Promise<void> {
  const ok = await tab.run<boolean>(`new Promise((done) => {
    const t0 = performance.now();
    const check = () => {
      const b = document.querySelector(${JSON.stringify(selector)});
      if (b && !b.disabled) done(true);
      else if (performance.now() - t0 > 60000) done(false);
      else setTimeout(check, 100);
    };
    check();
  })`);
  if (!ok) throw new Error(`${selector} が 60 秒たっても押せません`);
}

/** 何もない所（ボタン・リンク・入力・図の外）を探して、マウスで押す。スクリプトの click() と違い、利用者の操作として届く */
async function press(tab: Tab): Promise<void> {
  const at = await tab.run<{ x: number; y: number } | null>(`(() => {
    for (let y = 400; y < innerHeight; y += 40)
      for (let x = innerWidth - 30; x > 0; x -= 40) {
        const e = document.elementFromPoint(x, y);
        if (e && !e.closest('a, button, input, select, textarea, canvas, svg, [tabindex], label, summary')) return { x, y };
      }
    return null;
  })()`);
  if (!at) throw new Error('押せる何もない所がありません');
  for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased'])
    await tab.send('Input.dispatchMouseEvent', {
      type,
      ...at,
      button: 'left',
      buttons: type === 'mousePressed' ? 1 : 0,
      clickCount: 1,
    });
}

/** 場面を開いて操作し、window.__lu.reset() のあと dur 秒そのまま鳴らす。終わったら window.__lu から取り出せる */
export async function playScene(
  tab: Tab,
  base: string,
  name: string,
  sc: Scene,
  init: string[],
  opt: { timezone?: string } = {},
): Promise<void> {
  await tab.send('Page.enable');
  if (opt.timezone) await tab.send('Emulation.setTimezoneOverride', { timezoneId: opt.timezone });
  for (const source of init) await tab.send('Page.addScriptToEvaluateOnNewDocument', { source });
  await tab.send('Page.navigate', { url: `${base}/tools/${sc.page ?? name}/` });
  await sleep(5000);
  if (sc.js) await tab.run(sc.js);
  if (sc.press) await press(tab);
  for (const [i, c] of (sc.click ?? []).entries()) {
    if (i) await sleep(1000);
    await ready(tab, c);
    await tab.run(
      `(() => { const b = document.querySelector(${JSON.stringify(c)}); if (!b) throw new Error('${c} がありません'); b.click(); return 1; })()`,
    );
  }
  if (sc.play) await ready(tab, sc.play);
  if (sc.play)
    await tab.run(
      `(() => { const b = document.querySelector(${JSON.stringify(sc.play)}); if (!b) throw new Error('${sc.play} がありません'); if (!/停止/.test(b.getAttribute('aria-label') ?? '')) b.click(); return 1; })()`,
    );
  if (sc.key) {
    /* 回転が上がりきるまで待ってから測る */
    await sleep(1000);
    const at = sc.keyAt ? `document.querySelector(${JSON.stringify(sc.keyAt)})` : 'document.body';
    await tab.run(`${at}.dispatchEvent(new KeyboardEvent('keydown', { code: '${sc.key}', bubbles: true }))`);
    await sleep(3000);
  }
  await tab.run('window.__lu.reset()');
  await sleep(sc.dur * 1000);
}
