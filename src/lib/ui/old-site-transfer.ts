/** 以前のサイトに残る保存内容の引き継ぎ。 */
import { OLD_ORIGIN, ORIGIN } from '../../data/site-url';
import { EXTRA_KEYS, importSaved } from './saved-data';
import { flush, holdDefaults, invalidateSavedPage, releaseDefaults } from './store';

const URL = `${OLD_ORIGIN}/tools-transfer/`;
const KEY = 'old-site-transfer:status';
const COUNT = 'old-site-transfer:attempts';
const SKIPPED = 'old-site-transfer:skipped';
export type TransferStatus = 'pending' | 'success' | 'empty' | 'failed';
export type TransferResult =
  /** theme は、配色を引き継いだか。すでに保存してあるものは、どの数にも入れない */
  | { status: 'success'; settings: number; songs: number; theme: boolean; skipped: number }
  | { status: 'empty' }
  | { status: 'failed'; reason: 'blocked' | 'incomplete' };
let reloadTheme = (): void => {};
/** 配色の再描画を登録する。 */
export function setTransferThemeReload(fn: () => void): void {
  reloadTheme = fn;
}
const importListeners = new Set<() => void>();
/** 自動・手動のどちらでも、引き継いだ内容を保存した後に fn を呼ぶ。 */
export function onTransferred(fn: () => void): void {
  importListeners.add(fn);
}
let interacted = false;
let tracking = false;
export function transferStatus(): TransferStatus {
  try {
    const s = localStorage.getItem(KEY);
    if (s === 'success' || s === 'empty' || s === 'failed') return s;
  } catch {
    /* 保存できない */
  }
  return 'pending';
}
export function transferSkipped(): boolean {
  try {
    return localStorage.getItem(SKIPPED) === '1';
  } catch {
    return false;
  }
}
/** 引き継ぎが済んだか（引き継ぐものがなかったときを含む） */
function settled(): boolean {
  const s = transferStatus();
  return s === 'success' || s === 'empty';
}
/** 一度済んだら、その後の失敗では書き換えない。自動の引き継ぎがもう一度走り、利用者が消した設定が戻るのを防ぐ */
function saveStatus(status: TransferStatus): void {
  if (status === 'failed' && settled()) return;
  try {
    localStorage.setItem(KEY, status);
  } catch {
    /* 保存できない */
  }
}
function currentKeys(): string[] {
  const base = import.meta.env.BASE_URL;
  const path = location.pathname;
  const id = path === base ? 'index' : path.slice(base.length).replace(/\/$/, '');
  return [
    `settings:${path}`,
    ...Object.entries(EXTRA_KEYS)
      .filter(([, page]) => page === id)
      .map(([key]) => key),
  ];
}
function receive(peer: Window, frame: HTMLIFrameElement | null): Promise<TransferResult> {
  const nonce = crypto.randomUUID();
  return new Promise((resolve) => {
    let done = false;
    const finish = (outcome: TransferResult, save = true) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      clearInterval(closedTimer);
      removeEventListener('message', onMessage);
      frame?.remove();
      if (!frame) peer.close();
      if (save) saveStatus(outcome.status);
      resolve(outcome);
    };
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== OLD_ORIGIN || e.source !== peer || !e.data || typeof e.data !== 'object') return;
      if (e.data.type === 'tools-transfer-ready') {
        peer.postMessage({ type: 'tools-transfer-request', nonce }, OLD_ORIGIN);
        return;
      }
      if (e.data.nonce !== nonce) return;
      if (e.data.type !== 'tools-transfer-data' || typeof e.data.file !== 'string') {
        finish({ status: 'failed', reason: 'incomplete' });
        return;
      }
      /* 応答を待つ間に別のタブで済んでいたら、取り込まない。その後に利用者が消した設定や曲が戻るため */
      if (frame && settled()) {
        finish({ status: 'empty' }, false);
        releaseDefaults();
        return;
      }
      try {
        /* 利用者が変えたばかりの設定を先に書き、引き継いだ設定で上書きしないようにする */
        flush();
        const keys = currentKeys();
        const before = keys.map((key) => localStorage.getItem(key));
        const theme = localStorage.getItem('theme');
        const result = importSaved(localStorage, import.meta.env.BASE_URL, e.data.file, { mode: 'keep' });
        if (!result.ok) {
          finish({ status: 'failed', reason: 'incomplete' });
          return;
        }
        const senderSkipped =
          typeof e.data.invalid === 'number' && Number.isSafeInteger(e.data.invalid) && e.data.invalid >= 0
            ? e.data.invalid
            : e.data.invalid === true
              ? 1
              : 0;
        const skipped = senderSkipped + result.value.skipped.length;
        localStorage.setItem(SKIPPED, skipped ? '1' : '0');
        const file = JSON.parse(e.data.file) as { theme?: unknown };
        const found =
          Object.values(result.value.pages).some((p) => p.settings || p.added || p.duplicate) ||
          file.theme === 'light' ||
          file.theme === 'dark' ||
          skipped;
        const changed = keys.some((key, i) => localStorage.getItem(key) !== before[i]);
        const songs = Object.values(result.value.songsAdded).reduce((sum, n) => sum + n, 0);
        finish(
          found
            ? { status: 'success', settings: result.value.settingsImported, songs, theme: result.value.theme, skipped }
            : { status: 'empty' },
        );
        if (localStorage.getItem('theme') !== theme) reloadTheme();
        for (const fn of importListeners) fn();
        if (changed) {
          if (interacted) invalidateSavedPage();
          else location.reload();
        } else releaseDefaults();
      } catch {
        finish({ status: 'failed', reason: 'incomplete' });
      }
    };
    addEventListener('message', onMessage);
    const timer = setTimeout(() => finish({ status: 'failed', reason: 'incomplete' }), 8000);
    const closedTimer = frame
      ? undefined
      : setInterval(() => {
          if (peer.closed) finish({ status: 'failed', reason: 'incomplete' });
        }, 250);
  });
}
/** 利用者のクリックから呼ぶ。自動の試行回数には含めない。 */
export function transferFromOldWindow(): Promise<TransferResult> {
  const peer = window.open(URL, '_blank');
  if (peer) return receive(peer, null);
  saveStatus('failed');
  return Promise.resolve({ status: 'failed', reason: 'blocked' });
}
function start(): void {
  if (settled()) {
    releaseDefaults();
    return;
  }
  try {
    const count = Number(localStorage.getItem(COUNT) || 0);
    if (!Number.isInteger(count) || count < 0 || count >= 3) return;
    localStorage.setItem(COUNT, String(count + 1));
    const frame = document.createElement('iframe');
    frame.hidden = true;
    frame.src = URL;
    document.body.append(frame);
    if (frame.contentWindow) void receive(frame.contentWindow, frame);
    else {
      frame.remove();
      saveStatus('failed');
    }
  } catch {
    saveStatus('failed');
  }
}
/** load の後、手が空いたときに自動の引き継ぎを始める。 */
export function autoTransferFromOldSite(): void {
  if (location.origin !== ORIGIN) return;
  if (!tracking) {
    tracking = true;
    for (const name of ['pointerdown', 'keydown', 'input'])
      addEventListener(
        name,
        () => {
          interacted = true;
        },
        { capture: true },
      );
  }
  if (!settled()) holdDefaults(() => interacted);
  const schedule = () => {
    if ('requestIdleCallback' in window) window.requestIdleCallback(start, { timeout: 2000 });
    else setTimeout(start, 0);
  };
  if (document.readyState === 'complete') schedule();
  else addEventListener('load', schedule, { once: true });
}
