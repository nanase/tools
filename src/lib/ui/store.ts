/**
 * 設定の保存（localStorage）。ページごとに 1 つのキー（settings:<パス>）へ、項目の値をまとめて JSON で持ち、
 * 開き直したときに同じ設定にする。ParamGroup（p:<項目>・series）と Choice（c:<要素の id>）は自分で読み書きし、
 * 既定値に戻した項目は消す。「その他」のまとまり（More.astro）の開閉は m:<要素の id>、パネル（Panel.astro・Collapsible.astro）の
 * 開閉は既定と違うときだけ o:<見出しの id>（SiteLayout.astro が描く前に戻す）。
 * ページ見出しの「初期設定に戻す」ボタン（PageTitle.astro）を押し、確認で「リセット」を選ぶと、消して読み込み直す。
 * ページを離れる処理の中で store() を呼ぶときは、続けて flush() も呼ぶ。このモジュールの pagehide の書き込みは先に済んでいる。
 * localStorage を使えない環境（プライベートブラウズなど）では、保存せずに既定値で動く
 */
import { revisionKey } from './saved-revision';

type Data = Record<string, unknown>;

/** このページのキー。ページの外（location が無い環境）では空のままで、保存しない */
let KEY = '';
let data: Data = {};
let opened = false;
let timer: ReturnType<typeof setTimeout> | undefined;
/** 「初期設定に戻す」の直後は true で、書かない */
let held = false;
/** 一括操作後は、開いたページの古い記録を書き戻さない。 */
let stale = false;
let revision: string | null = null;
/** 操作される前の保存を書かずに待っているか。touched は、利用者が操作したかを返す */
let waiting = false;
let touched = (): boolean => true;
const staleListeners = new Set<() => void>();
/** 別タブの一括操作で保存を止めたことを通知する。解除する関数を返す。 */
export function onStale(fn: () => void): () => void {
  staleListeners.add(fn);
  if (stale) fn();
  return () => staleListeners.delete(fn);
}
function checkRevision(): void {
  if (!KEY || stale) return;
  try {
    if (localStorage.getItem(revisionKey(location.pathname)) !== revision) {
      stale = true;
      data = {};
      clearTimeout(timer);
      timer = undefined;
      for (const fn of staleListeners) fn();
    }
  } catch {
    /* 保存できない環境 */
  }
}

/** このタブで読み込んだ内容を、開いているページに知らせる。 */
export function invalidateSavedPage(): void {
  open();
  if (stale) return;
  stale = true;
  data = {};
  clearTimeout(timer);
  timer = undefined;
  for (const fn of staleListeners) fn();
}

/**
 * 以前のサイトからの引き継ぎが済むまで、操作される前の保存を書かない。開いただけで既定値を保存するページがあり、
 * 先に書くと「このサイトに設定がある」とみなされて、以前の設定が引き継がれないため
 */
export function holdDefaults(interacted: () => boolean): void {
  open();
  try {
    waiting = !!KEY && localStorage.getItem(KEY) === null;
  } catch {
    /* 保存できない環境 */
  }
  touched = interacted;
}
/** 引き継ぎが済んだので、待たせていた保存を書く。待つ間に別のタブが保存していたら、既定値で上書きしないよう書かない */
export function releaseDefaults(): void {
  if (!waiting) return;
  waiting = false;
  try {
    if (Object.keys(data).length && localStorage.getItem(KEY) === null) later();
  } catch {
    /* 保存できない環境 */
  }
}

/** import しただけでは読まず、初めて使うときに保存した値を読み、ページを離れるときの書き込みを登録する */
function open(): void {
  if (opened) return;
  opened = true;
  if (typeof location === 'undefined') return;
  KEY = `settings:${location.pathname}`;
  try {
    revision = localStorage.getItem(revisionKey(location.pathname));
  } catch {
    /* 保存できない環境 */
  }
  data = read();
  checkRevision();
  addEventListener('storage', (e) => {
    if (e.key === revisionKey(location.pathname) || e.key === null) checkRevision();
  });
  /* 「戻る」で復元されたページには、離れている間の storage イベントが届かない */
  addEventListener('pageshow', (e) => {
    if (e.persisted) checkRevision();
  });
  /* まとめて書く前にページを離れても、最後の変更を残す */
  addEventListener('pagehide', flush);
}

function read(): Data {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  } catch {
    return {};
  }
}
function write(): void {
  clearTimeout(timer);
  timer = undefined;
  checkRevision();
  if (held || waiting || stale || !KEY) return;
  try {
    if (Object.keys(data).length) localStorage.setItem(KEY, JSON.stringify(data));
    else localStorage.removeItem(KEY);
  } catch {
    /* 保存できない環境 */
  }
}
/**
 * このページでは保存した値を読まず、書かない（部品の見本ページ。src/gallery/client.ts）。
 * ほかの store・stored より先に呼ぶ。呼んだ後の stored は undefined、store・forget は何もしない
 */
export function noStore(): void {
  opened = true;
  KEY = '';
  data = {};
}

/** 保存した値。なければ undefined */
export const stored = (k: string): unknown => {
  open();
  return data[k];
};

/** 値を保存する（少し待ってまとめて書く） */
export function store(k: string, v: unknown): void {
  open();
  checkRevision();
  if (!KEY || stale) return;
  if (waiting && touched()) waiting = false;
  data[k] = v;
  later();
}

/**
 * ほかのタブが k の値を書いたら取り込み、fn に渡す（消したら undefined）。保存はページの設定をまとめて書くので、
 * 取り込まないと、このタブの次の保存がほかのタブの値を開いたときの値へ戻す。作った曲のような、消えると困る値に使う
 */
export function follow(k: string, fn: (v: unknown) => void): void {
  open();
  addEventListener('storage', (e) => {
    checkRevision();
    if (stale || !KEY || (e.key !== KEY && e.key !== null)) return;
    const v = read()[k];
    if (JSON.stringify(v) === JSON.stringify(data[k])) return;
    if (v === undefined) delete data[k];
    else data[k] = v;
    fn(v);
  });
}

/** 保存した値を消す（既定値に戻したとき。開き直すと既定値になる） */
export function forget(k: string): void {
  open();
  checkRevision();
  if (stale || !KEY || !(k in data)) return;
  if (waiting && touched()) waiting = false;
  delete data[k];
  later();
}

function later(): void {
  clearTimeout(timer);
  timer = setTimeout(write, 300);
}

/** 書くのを待っている値があれば、今すぐ書く */
export function flush(): void {
  if (timer) write();
}

/** このページの設定を消して、既定値で読み込み直す */
export function resetAll(): void {
  open();
  checkRevision();
  if (stale) {
    try {
      localStorage.removeItem(KEY);
    } catch {
      /* 保存できない環境 */
    }
    location.reload();
    return;
  }
  data = {};
  waiting = false;
  write();
  /*
   * 読み込み直しを待つ間やページを離れるときに store() されても、消した設定を書き戻さない。
   * 10 秒たってもページに残っていれば読み込み直しは止められたので、書くのを再開する
   */
  held = true;
  setTimeout(() => {
    held = false;
    write();
  }, 10_000);
  location.reload();
}

/**
 * 表示の切り替えボタン（.tg、aria-pressed）を保存する。保存した状態と既定が違えば押して戻す
 * （ボタンの click の処理を先に付けておく）。以後、押すたびに保存する
 */
export function storeToggle(btn: HTMLElement): void {
  const k = `t:${btn.id}`,
    v = stored(k);
  if (typeof v === 'boolean' && v !== (btn.getAttribute('aria-pressed') === 'true')) btn.click();
  btn.addEventListener('click', () => store(k, btn.getAttribute('aria-pressed') === 'true'));
}
