/** 以前のサイトに残る保存内容の引き継ぎ。 */
import { OLD_ORIGIN, ORIGIN } from '../../data/site-url';
import { EXTRA_KEYS, importSaved } from './saved-data';
import { invalidateSavedPage } from './store';

const URL = `${OLD_ORIGIN}/tools-transfer/`;
const KEY = 'old-site-transfer:status';
const COUNT = 'old-site-transfer:attempts';
const SKIPPED = 'old-site-transfer:skipped';
export type TransferStatus = 'pending' | 'success' | 'empty' | 'failed';
let reloadTheme = (): void => {};
/** 配色の再描画を登録する。 */
export function setTransferThemeReload(fn: () => void): void {
  reloadTheme = fn;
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
function saveStatus(status: TransferStatus): TransferStatus {
  try {
    localStorage.setItem(KEY, status);
  } catch {
    /* 保存できない */
  }
  return status;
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
function receive(peer: Window, frame: HTMLIFrameElement | null): Promise<TransferStatus> {
  const nonce = crypto.randomUUID();
  return new Promise((resolve) => {
    let done = false;
    const finish = (status: TransferStatus) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      removeEventListener('message', onMessage);
      frame?.remove();
      if (!frame) peer.close();
      resolve(saveStatus(status));
    };
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== OLD_ORIGIN || e.source !== peer || !e.data || typeof e.data !== 'object') return;
      if (e.data.type === 'tools-transfer-ready') {
        peer.postMessage({ type: 'tools-transfer-request', nonce }, OLD_ORIGIN);
        return;
      }
      if (e.data.nonce !== nonce) return;
      if (e.data.type !== 'tools-transfer-data' || typeof e.data.file !== 'string') {
        finish('failed');
        return;
      }
      try {
        const keys = currentKeys();
        const before = keys.map((key) => localStorage.getItem(key));
        const theme = localStorage.getItem('theme');
        const result = importSaved(localStorage, import.meta.env.BASE_URL, e.data.file, { mode: 'keep' });
        if (!result.ok) {
          finish('failed');
          return;
        }
        const skipped = Boolean(e.data.invalid) || result.value.skipped.length > 0;
        localStorage.setItem(SKIPPED, skipped ? '1' : '0');
        const file = JSON.parse(e.data.file) as { theme?: unknown };
        const found =
          Object.values(result.value.pages).some((p) => p.settings || p.added || p.duplicate) ||
          file.theme === 'light' ||
          file.theme === 'dark' ||
          skipped;
        const changed = keys.some((key, i) => localStorage.getItem(key) !== before[i]);
        finish(found ? 'success' : 'empty');
        if (localStorage.getItem('theme') !== theme) reloadTheme();
        if (changed) {
          if (interacted) invalidateSavedPage();
          else location.reload();
        }
      } catch {
        finish('failed');
      }
    };
    addEventListener('message', onMessage);
    const timer = setTimeout(() => finish('failed'), 8000);
  });
}
/** 利用者のクリックから呼ぶ。自動の試行回数には含めない。 */
export function transferFromOldWindow(): Promise<TransferStatus> {
  const peer = window.open(URL, '_blank');
  return peer ? receive(peer, null) : Promise.resolve(saveStatus('failed'));
}
function start(): void {
  const status = transferStatus();
  if (status === 'success' || status === 'empty') return;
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
  const schedule = () => {
    if ('requestIdleCallback' in window) window.requestIdleCallback(start, { timeout: 2000 });
    else setTimeout(start, 0);
  };
  if (document.readyState === 'complete') schedule();
  else addEventListener('load', schedule, { once: true });
}
