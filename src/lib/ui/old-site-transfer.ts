/** 以前のサイトに残る保存内容の引き継ぎ。 */
import { importSaved } from './saved-data';

const OLD = 'https://nanase.cc';
const URL = `${OLD}/tools-transfer/`;
const KEY = 'old-site-transfer:status';
export type TransferStatus = 'pending' | 'success' | 'empty' | 'failed' | 'uncertain';
export function transferStatus(): TransferStatus {
  try {
    const s = localStorage.getItem(KEY);
    if (s === 'success' || s === 'empty' || s === 'failed' || s === 'uncertain') return s;
  } catch {
    /* 保存できない */
  }
  return 'pending';
}
function saveStatus(status: TransferStatus): TransferStatus {
  try {
    localStorage.setItem(KEY, status);
  } catch {
    /* 保存できない */
  }
  return status;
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
      if (e.origin !== OLD || e.source !== peer || !e.data || typeof e.data !== 'object') return;
      if (e.data.type === 'tools-transfer-ready') {
        peer.postMessage({ type: 'tools-transfer-request', nonce }, OLD);
        return;
      }
      if (e.data.nonce !== nonce) return;
      if (e.data.type !== 'tools-transfer-data' || typeof e.data.file !== 'string' || e.data.invalid) {
        finish('failed');
        return;
      }
      const result = importSaved(localStorage, import.meta.env.BASE_URL, e.data.file, { mode: 'keep' });
      if (!result.ok || result.value.skipped.length) {
        finish('failed');
        return;
      }
      const file = JSON.parse(e.data.file) as { theme?: unknown };
      const found =
        Object.values(result.value.pages).some((page) => page.settings || page.added || page.duplicate) ||
        file.theme === 'light' ||
        file.theme === 'dark';
      finish(found ? 'success' : frame ? 'uncertain' : 'empty');
    };
    addEventListener('message', onMessage);
    const timer = setTimeout(() => finish('failed'), 8000);
  });
}
/** 利用者のクリックから呼ぶ。 */
export function transferFromOldWindow(): Promise<TransferStatus> {
  const peer = window.open(URL, '_blank');
  return peer ? receive(peer, null) : Promise.resolve(saveStatus('failed'));
}
/** 自動の引き継ぎ。表示を待たずに起動する。 */
export function autoTransferFromOldSite(): void {
  if (location.origin !== 'https://tools.nanase.cc') return;
  const status = transferStatus();
  if (status === 'success' || status === 'empty') return;
  const frame = document.createElement('iframe');
  frame.hidden = true;
  frame.src = URL;
  document.body.append(frame);
  if (frame.contentWindow) void receive(frame.contentWindow, frame);
  else {
    frame.remove();
    saveStatus('failed');
  }
}
