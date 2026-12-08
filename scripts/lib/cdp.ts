/**
 * ヘッドレスのブラウザ（scripts/headless.ts）へ CDP でつなぐ共通の処理。
 * タブを 1 つずつ開く道具（audio-scene.ts・layout-shift.ts）は openSocket を、
 * 1 本の接続にセッションをまとめる page-driver.ts は cdp だけを使う
 */

export const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

/** ブラウザの CDP が受け付けるまで待つ */
export async function cdp(port: number): Promise<{ webSocketDebuggerUrl: string }> {
  for (let i = 0; i < 100; i++) {
    const r = await fetch(`http://127.0.0.1:${port}/json/version`).catch(() => null);
    if (r?.ok) return r.json() as Promise<{ webSocketDebuggerUrl: string }>;
    await sleep(200);
  }
  throw new Error('ブラウザに CDP でつながりません');
}

/** CDP の返事とイベント。道具が読むところだけを型にしている */
export type Reply = { method?: string; result?: { result?: { value?: unknown }; exceptionDetails?: unknown } };

export interface Socket {
  ws: WebSocket;
  send(method: string, params?: object): Promise<Reply>;
}

export interface SocketOpts {
  /** 届いたもの（返事とイベント）を見る */
  onMessage?: (m: Reply, send: Socket['send']) => void;
  /** 接続が切れたときに、待っている命令へ返すもの。省くと待ったままになる */
  onCloseReply?: Reply;
}

/** タブを 1 つ開いて、その CDP につなぐ */
export async function openSocket(port: number, opts: SocketOpts = {}): Promise<Socket> {
  const t = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
  const ws = new WebSocket((t as { webSocketDebuggerUrl: string }).webSocketDebuggerUrl);
  await new Promise((ok) => {
    ws.onopen = ok;
  });
  let id = 0;
  const wait = new Map<number, (m: Reply) => void>();
  const send = (method: string, params: object = {}) =>
    new Promise<Reply>((ok) => {
      wait.set(++id, ok);
      ws.send(JSON.stringify({ id, method, params }));
    });
  ws.onmessage = (e) => {
    const m = JSON.parse(String(e.data));
    opts.onMessage?.(m, send);
    wait.get(m.id)?.(m);
    wait.delete(m.id);
  };
  const gone = opts.onCloseReply;
  if (gone)
    ws.onclose = () => {
      for (const f of wait.values()) f(gone);
      wait.clear();
    };
  return { ws, send };
}
