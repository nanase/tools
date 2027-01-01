/** キーの入力。キーの位置（code）で判定し、マウスで押したボタンにフォーカスが残っていても演奏に使う */
import { FILL_KEY, KEYS, type Key } from './keys';

export interface KeyHooks {
  /** 楽器を叩く */
  hit: (q: Key) => void;
  /** ハイハットのペダルを踏む・離す */
  press: (by: string) => void;
  release: (by: string) => void;
  /** フィルを入れる */
  fill: () => void;
  /** フィルのキーを使うか（「演奏」のときだけ） */
  fills: () => boolean;
  /** キーの表示を、押した形・元の形にする。code が無ければ、すべて元の形にする */
  show: (code: string | null, down: boolean) => void;
}
/** 文字を入力する部品と、ほかの操作を受け付けない画面 */
const WRITE = 'input,textarea,[contenteditable],dialog,[role="dialog"]';
/** Tab キーで移った部品でも演奏に使わないキー。その部品を押す操作になる */
const PRESS = new Set(['Space', FILL_KEY]);

/**
 * win のキーの入力を受け取る。free は、フォーカスがあっても Space と Enter を演奏に使う要素（ページの本体と映像）か、
 * list は、Tab キーで移ったときに文字で項目を探す選択の欄か
 */
export function bindKeys(
  win: EventTarget,
  hooks: KeyHooks,
  free: (t: Element) => boolean,
  list: (t: Element) => boolean,
): void {
  /** 最後に Tab キーでフォーカスを移したか */
  let tabbed = false;
  /** 演奏に使っているキー。離したときに、ボタンを押したことにしない */
  const taken = new Set<string>(),
    plays = (e: KeyboardEvent): boolean => {
      const t = e.target as Element;
      if (e.ctrlKey || e.metaKey || e.altKey || t.closest?.(WRITE)) return false;
      return !tabbed || free(t) || !(list(t) || PRESS.has(e.code));
    },
    down = (e: KeyboardEvent): void => {
      if (e.key === 'Tab') tabbed = true;
      const { code } = e,
        q = KEYS.find((x) => x.code === code);
      if (!(q || (code === FILL_KEY && hooks.fills())) || !plays(e)) return;
      /* ページのスクロール・ボタン・選ぶ欄の文字の検索に使わせない */
      e.preventDefault();
      e.stopPropagation();
      taken.add(code);
      if (e.repeat) return;
      hooks.show(code, true);
      if (!q) hooks.fill();
      else if (q.id === 'pedal') hooks.press(code);
      else hooks.hit(q);
    },
    clear = (): void => {
      for (const k of taken) hooks.release(k);
      taken.clear();
      hooks.show(null, false);
    },
    up = (e: KeyboardEvent): void => {
      /* macOS では、Command キーを押している間に離したキーの keyup が届かないことがある */
      if (e.key === 'Meta') clear();
      hooks.release(e.code);
      hooks.show(e.code, false);
      if (taken.delete(e.code)) e.preventDefault();
    };
  win.addEventListener(
    'pointerdown',
    () => {
      tabbed = false;
    },
    true,
  );
  win.addEventListener('keydown', (e) => down(e as KeyboardEvent), true);
  win.addEventListener('keyup', (e) => up(e as KeyboardEvent), true);
  win.addEventListener('blur', clear);
}
