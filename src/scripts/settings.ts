/**
 * サイトの設定のページの動き。保存した設定と曲の一覧・書き出し・読み込み・削除。
 * 保存した内容の読み書きは lib/ui/saved-data.ts で行い、ここでは表示と操作だけを扱う
 */
import { saveBytes } from '@lib/imgfmt/file';
import { initSite, reloadTheme } from '@lib/page/site';
import { $, $$, esc, foldKey } from '@lib/ui/dom';
import { fx, POP_IN } from '@lib/ui/motion';
import {
  onTransferred,
  type TransferResult,
  transferFromOldWindow,
  transferSkipped,
  transferStatus,
} from '@lib/ui/old-site-transfer';
import {
  deleteSaved,
  exportSaved,
  type Failure,
  type ImportReport,
  importSaved,
  listSaved,
  MAX_SAVED_BYTES,
  previewSaved,
} from '@lib/ui/saved-data';
import { GROUPS } from '../data/tool-groups';
import { TOOLS, type ToolId } from '../data/tools';

initSite();
/* 削除した後にフォーカスを移す先 */
for (const id of ['hd-all', 'hd-pg']) $(`#${id}`).tabIndex = -1;
const BASE = import.meta.env.BASE_URL;
/** 操作したパネル。すべての設定と曲（all）か、ページごと（pg） */
type Where = 'all' | 'pg';
/** settings は、曲のほかに保存した設定があるか */
type Item = { id: string; t: string; k: string; g: string; settings: boolean; songs: number };
const HOME: Item = {
  id: 'index',
  t: 'トップページ',
  k: foldKey('トップページ'),
  g: 'サイト全体',
  settings: false,
  songs: 0,
};
/** ツールの一覧に載せないページ。of のツールのすぐ後に出す */
const SUBPAGES: readonly { of: ToolId; id: string; t: string }[] = [
  { of: 'piano', id: 'piano/versions', t: 'ピアノの音の改良記録' },
];
/** 一覧に出す順に並べた、サイトのすべてのページ */
const PAGES: Item[] = [
  HOME,
  ...TOOLS.flatMap((t) => {
    const row = {
      id: t.id as string,
      t: t.t,
      k: foldKey([t.t, t.k].join(' ')),
      g: GROUPS.find((g) => g.cats.includes(t.c))?.name ?? '',
      settings: false,
      songs: 0,
    };
    return [row, ...SUBPAGES.filter((s) => s.of === t.id).map((s) => ({ ...row, id: s.id, t: s.t, k: foldKey(s.t) }))];
  }),
];
const knownIds: ReadonlySet<string> = new Set(PAGES.map((p) => p.id));
const ORDER = [HOME.g, ...GROUPS.map((g) => g.name)];

/** ブラウザの設定によっては、localStorage を参照するだけで例外になる */
function openStorage(): Storage | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}
const storage = openStorage();

/** 保存した内容があるページ */
let items: Item[] = [],
  /** 配色を固定しているか */
  theme = false,
  /** 保存領域を読めたか */
  readable = false;
const sel = new Set<string>();

function read(): void {
  const r = storage && listSaved(storage, BASE, knownIds);
  readable = !!r?.ok;
  const saved = new Map(r?.ok ? r.value.pages.map((p) => [p.id, p]) : []);
  theme = !!r?.ok && r.value.theme;
  items = PAGES.flatMap((p) => {
    const v = saved.get(p.id);
    return v ? [{ ...p, settings: v.settings, songs: v.songs }] : [];
  });
  for (const id of sel) if (!saved.has(id)) sel.delete(id);
}

const songsOf = (l: readonly Item[]) => l.reduce((a, p) => a + p.songs, 0);
const settingsOf = (l: readonly Item[]) => l.filter((p) => p.settings).length;
/** 「3 ページ分の設定と 7 曲」。どちらもなければ rest で、すべてを扱うときは配色だけが残っている */
const amount = (pages: number, songs: number, rest = '配色の設定') =>
  [pages ? `${pages} ページ分の設定` : '', songs ? `${songs} 曲` : ''].filter(Boolean).join('と ') || rest;
/** 設定も曲も読めないページの内容 */
const BROKEN = '壊れている内容';
const amountOf = (l: readonly Item[], all: boolean) =>
  amount(settingsOf(l), songsOf(l), all && theme ? undefined : BROKEN);

/* ---------- 一覧 ---------- */
const list = $('#pg-list'),
  all = $<HTMLInputElement>('#pg-all'),
  qin = $<HTMLInputElement>('#pg-q');
/** これより多いときだけ絞り込み欄を出す */
const FILTER_MIN = 12;
const row = (p: Item, on: boolean, songs = '', tag = '') =>
  `<label class="cfg-r"><input type="checkbox" value="${p.id}"${on ? ' checked' : ''}><span>${esc(p.t)}</span>${songs && `<span class="n">${songs}</span>`}${tag && `<span class="tag">${tag}</span>`}</label>`;
const shown = () => {
  const ws = foldKey(qin.value.trim()).split(/\s+/).filter(Boolean);
  return items.filter((p) => ws.every((w) => p.k.includes(w)));
};
const picked = () => items.filter((p) => sel.has(p.id));

function draw(): void {
  const some = items.length > 0,
    l = shown();
  list.innerHTML = ORDER.map((g) => {
    const ps = l.filter((p) => p.g === g);
    return ps.length
      ? `<section class="cfg-g"><h3>${g}</h3><div>${ps.map((p) => row(p, sel.has(p.id), p.songs ? `${p.songs} 曲` : '')).join('')}</div></section>`
      : '';
  }).join('');
  $('#pg-f').hidden = $('#pg-skip').hidden = !some;
  $('#pg-qf').hidden = items.length <= FILTER_MIN && !qin.value;
  const none = $('#pg-none');
  none.hidden = l.length > 0;
  none.textContent = some
    ? '該当するページはありません。'
    : readable
      ? '保存した設定と曲はありません。'
      : 'このブラウザでは設定と曲を保存できません。';
  $('#all-p').textContent = String(settingsOf(items));
  $('#all-s').textContent = String(songsOf(items));
  for (const b of $$<HTMLButtonElement>('#all-b [data-a]'))
    b.disabled = !readable || (b.dataset.a !== 'in' && !some && !theme);
  mark();
}

/** 選択の数と、選んだページの操作のボタンの状態 */
function mark(): void {
  const l = shown(),
    n = l.filter((p) => sel.has(p.id)).length,
    s = picked().length,
    hid = s - n;
  all.checked = n > 0 && n === l.length;
  all.indeterminate = n > 0 && n < l.length;
  all.disabled = !l.length;
  $('#pg-alln').textContent = l.length < items.length ? `表示中の ${l.length} 件を選択` : 'すべて選択';
  $('#pg-n').textContent = `${s} ページを選択中${hid ? `（${hid} ページは非表示）` : ''}`;
  $('#pg-n').hidden = !items.length;
  for (const b of $$<HTMLButtonElement>('#pg-b [data-a]')) b.disabled = !readable || (b.dataset.a !== 'in' && !s);
}
list.addEventListener('change', (e) => {
  const t = e.target as HTMLInputElement;
  if (t.checked) sel.add(t.value);
  else sel.delete(t.value);
  mark();
});
all.addEventListener('change', () => {
  for (const p of shown()) {
    if (all.checked) sel.add(p.id);
    else sel.delete(p.id);
  }
  draw();
});
qin.addEventListener('input', draw);
$('#pg-skip').addEventListener('click', (e) => {
  e.preventDefault();
  $('#pg-b').focus();
});

/* ---------- ポップアップと結果の文 ---------- */
const rmPop = $('#rm-pop'),
  inPop = $('#in-pop'),
  rmGo = $<HTMLButtonElement>('#rm-go'),
  inGo = $<HTMLButtonElement>('#in-go');
/** ボタンの下に開く。下に入らなければ上に開く */
function openPop(pop: HTMLElement, btn: HTMLElement): void {
  pop.showPopover();
  const r = btn.getBoundingClientRect(),
    w = pop.offsetWidth,
    h = pop.offsetHeight,
    W = document.documentElement.clientWidth;
  pop.style.left = `${Math.max(8, Math.min(r.right - w, W - w - 8))}px`;
  const below = r.bottom + 6 + h <= innerHeight - 8;
  pop.style.top = `${below ? r.bottom + 6 : Math.max(8, r.top - 6 - h)}px`;
  fx(pop, POP_IN, 160);
}
function say(where: Where | 'old', t: string, er = false): void {
  const m = $(`#${where}-msg`);
  m.textContent = t;
  m.classList.toggle('er', er);
}
/** 「元に戻せません。」。途中で折り返さない */
const NO_UNDO = '<span class="cfg-ng">元に戻せません。</span>';
const NOT_FILE = 'このファイルは読み込めません。サイトの設定から書き出したファイルを選んでください。';
/** 失敗の理由の文。done は「読み込めませんでした」のような結び */
function why(reason: Failure, done: string): string {
  if (reason === 'capacity') return `ブラウザの保存容量が足りないため、${done}。今の設定と曲は変わっていません。`;
  if (reason === 'rollback') return `途中で失敗したため、${done}。一部の設定と曲が変わっている可能性があります。`;
  return `ブラウザの保存領域を使えないため、${done}。`;
}

/* ---------- 書き出し ---------- */
const pad = (n: number) => String(n).padStart(2, '0');
function save(where: Where, pages?: string[]): void {
  if (!storage) return;
  const r = exportSaved(storage, BASE, { pages, knownIds });
  if (!r.ok) {
    const big = `設定と曲のデータが大きいため、書き出せませんでした。${where === 'all' ? 'ページを選んで、' : '選択するページを減らして、'}分けて書き出してください。`;
    say(where, r.reason === 'size' ? big : why(r.reason, '書き出せませんでした'), true);
    return;
  }
  const d = new Date(),
    name = `tools-settings-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.json`;
  const l = items.filter((p) => p.id in r.value.file.pages),
    bad = new Set(r.value.skipped.filter((s) => s.reason === 'format').map((s) => s.page)).size;
  if (!l.length && !r.value.file.theme) {
    say(where, '保存した内容が壊れているため、書き出せませんでした。', true);
    return;
  }
  saveBytes(new TextEncoder().encode(JSON.stringify(r.value.file)), 'application/json', name);
  say(
    where,
    `${amountOf(l, where === 'all')}を書き出しました。${bad ? `${bad} ページ分は、壊れている内容を除いています。` : ''}`,
  );
}

/* ---------- 削除 ---------- */
let rmFrom: Where = 'all',
  rmItems: Item[] = [],
  /** 削除する量。「3 ページ分の設定と 7 曲」 */
  rmAmount = '';
function askRemove(where: Where, l: Item[], btn: HTMLElement): void {
  rmFrom = where;
  rmItems = l;
  rmAmount = amountOf(l, where === 'all');
  const one = where === 'pg',
    hid = one ? l.length - shown().filter((p) => sel.has(p.id)).length : 0,
    s = songsOf(l),
    what = settingsOf(l) ? `設定${s ? `と ${s} 曲` : ''}` : ` ${rmAmount}`;
  $('#rm-t').innerHTML = `${
    one
      ? `選択した ${l.length} ページ${hid ? `（非表示の ${hid} ページを含む）` : ''}の${what}を削除しますか？`
      : 'すべての設定と曲を削除しますか？'
  }${NO_UNDO}`;
  $('#rm-nm').textContent = one ? l.map((p) => (p.songs ? `${p.t}（${p.songs} 曲）` : p.t)).join('、') : rmAmount;
  rmGo.textContent = one ? '削除' : 'すべて削除';
  openPop(rmPop, btn);
}
rmGo.addEventListener('click', () => {
  if (!storage) return;
  /* すべて消すときは、今はないページの分も残さないよう、ページを絞らない */
  const r = deleteSaved(storage, BASE, rmFrom === 'pg' ? { pages: rmItems.map((p) => p.id), knownIds } : {});
  rmPop.hidePopover();
  if (r.ok) say(rmFrom, `${rmAmount}を削除しました。`);
  else say(rmFrom, why(r.reason, '削除できませんでした'), true);
  refresh();
  $(`#hd-${rmFrom}`).focus();
});

/* ---------- 読み込み ---------- */
const fileIn = $<HTMLInputElement>('#in-file');
let inFrom: Where = 'all',
  inBtn: HTMLElement | null = null,
  text = '',
  inPages: Item[] = [],
  report: ImportReport | null = null,
  chosen = new Set<string>();
/** 読み込むページ。すべての読み込みでは絞らない（配色も含めるため） */
const inOptions = () => ({ knownIds, pages: inFrom === 'pg' ? [...chosen] : undefined });
const sum = (ids: Iterable<string>, f: (id: string) => number) => [...ids].reduce((a, id) => a + f(id), 0);
/** 読み込む量: 設定のページ数と、足す曲の数 */
const gain = (r: ImportReport, ids: Iterable<string>) =>
  [sum(ids, (id) => (r.pages[id]?.settings ? 1 : 0)), sum(ids, (id) => r.pages[id]?.added ?? 0)] as const;
/** ページを選んでから開いたとき。選んでいないページのことは知らせない */
let only = false;

fileIn.addEventListener('change', async () => {
  const f = fileIn.files?.[0];
  if (!f || !inBtn || !storage) return;
  /* 大きすぎるファイルは、中身を読む前に断る */
  const t = f.size > MAX_SAVED_BYTES ? null : await f.text().catch(() => null);
  fileIn.value = '';
  const r = t === null ? null : previewSaved(storage, BASE, t, { knownIds });
  if (t === null || !r?.ok) {
    const unsupported = !r || r.ok || r.reason === 'file' || r.reason === 'size';
    say(inFrom, unsupported ? NOT_FILE : why(r.reason, '読み込めませんでした'), true);
    return;
  }
  text = t;
  report = r.value;
  ask(r.value, inBtn);
});

/** 読み込む前に、件数と、読み込めないものを見せる */
function ask(r: ImportReport, btn: HTMLElement): void {
  inPages = PAGES.filter((p) => {
    const s = r.pages[p.id];
    return s && (s.settings || s.overwrite || s.added > 0 || s.duplicate > 0 || s.skipped > 0);
  });
  if (!inPages.length && !(inFrom === 'all' && r.theme)) {
    say(inFrom, 'このファイルに、読み込める設定と曲はありません。', true);
    return;
  }
  only = inFrom === 'pg' && sel.size > 0;
  chosen = new Set(inPages.filter((p) => !only || sel.has(p.id)).map((p) => p.id));
  const [pages, songs] = gain(r, chosen);
  const body =
    inFrom === 'pg'
      ? `<div class="cfg-il">${inPages
          .map((p) => {
            const s = r.pages[p.id];
            return row(p, chosen.has(p.id), s.added ? `${s.added} 曲を追加` : '', s.overwrite ? '設定を上書き' : '');
          })
          .join('')}</div>`
      : pages || songs
        ? `<dl class="metrics">${pages ? `<div class="m"><dt>設定</dt><dd>${pages}<span class="u">ページ分</span></dd></div>` : ''}${
            songs ? `<div class="m"><dt>追加する曲</dt><dd>${songs}<span class="u">曲</span></dd></div>` : ''
          }</dl>`
        : '';
  $('#in-b').innerHTML = body;
  inText();
  openPop(inPop, btn);
}

/** 読み込まないものの説明。上限を超える曲・同じ曲・壊れている内容を、選んだページの分だけ数える */
function skippedNotes(r: ImportReport): string[] {
  if (only && !chosen.size && !inPages.some((p) => sel.has(p.id)) && !r.skipped.some((s) => sel.has(s.page)))
    return ['選択したページはこのファイルにありません。'];
  const listed = new Set(inPages.map((p) => p.id)),
    /* 読み込む内容がまったくないページは一覧に出ず、選べない */
    about = (id: string) => (listed.has(id) ? chosen.has(id) : !only || sel.has(id)),
    skipped = r.skipped.filter((s) => s.page && about(s.page)),
    pagesOf = (...reasons: string[]) => [
      ...new Set(skipped.filter((s) => reasons.includes(s.reason)).map((s) => s.page)),
    ],
    name = (id: string) => PAGES.find((p) => p.id === id)?.t,
    out: string[] = [];
  for (const id of pagesOf('limit')) {
    /* 上限に届いた後の曲数が、そのページの上限になる */
    const max = (items.find((p) => p.id === id)?.songs ?? 0) + r.pages[id].added,
      n = skipped.filter((s) => s.page === id && s.reason === 'limit').length;
    out.push(`${name(id)}に保存できる曲は ${max} 曲までのため、${n} 曲は追加できません。`);
  }
  for (const id of pagesOf('saved'))
    out.push(`このブラウザに保存した${name(id)}の曲の一覧が壊れているため、曲を追加できません。`);
  const same = sum(chosen, (id) => r.pages[id]?.duplicate ?? 0);
  if (same) out.push(`すでにある曲と同じ ${same} 曲は追加しません。`);
  const gone = pagesOf('unknown').filter((id) => !knownIds.has(id)).length,
    bad = pagesOf('format', 'unknown').filter((id) => knownIds.has(id)),
    part = bad.filter((id) => r.pages[id]?.settings || r.pages[id]?.added).length;
  if (bad.length > part) out.push(`ファイルの ${bad.length - part} ページ分は壊れているため、読み込みません。`);
  if (gone) out.push(`今のサイトにない ${gone} ページ分は読み込みません。`);
  if (part) out.push(`${part} ページ分は、壊れている内容を除いて読み込みます。`);
  return out;
}

/** 選んだページに合わせて、読み込まないものの説明・上書きの注意・ボタンを直す */
function inText(): void {
  if (!report) return;
  $('#in-n').innerHTML = skippedNotes(report)
    .map((t) => `<p class="cfg-w">${esc(t)}</p>`)
    .join('');
  const r = report,
    over = [...chosen].filter((id) => r.pages[id]?.overwrite).length;
  $('#in-w').innerHTML = over ? `${over} ページ分の今の設定が上書きされます。${NO_UNDO}` : '';
  /* すべて重複や上限などで読み込むものがないときは押せない */
  inGo.disabled = !gain(r, chosen).some(Boolean) && !(inFrom === 'all' && r.theme);
  inGo.classList.toggle('w', over > 0);
}
$('#in-b').addEventListener('change', (e) => {
  const t = e.target as HTMLInputElement;
  if (t.checked) chosen.add(t.value);
  else chosen.delete(t.value);
  inText();
});
inGo.addEventListener('click', () => {
  if (!storage) return;
  const r = importSaved(storage, BASE, text, inOptions());
  inPop.hidePopover();
  if (r.ok) say(inFrom, `${amount(...gain(r.value, chosen))}を読み込みました。`);
  else say(inFrom, why(r.reason, '読み込めませんでした'), true);
  refresh();
});

/* ---------- ボタン ---------- */
for (const where of ['all', 'pg'] as const)
  $(`#${where}-b`).addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>('[data-a]');
    if (!b) return;
    say(where, '');
    /* ほかのタブで変えた分も数に入れる */
    refresh();
    const l = where === 'all' ? items : picked();
    if (b.disabled) return;
    if (b.dataset.a === 'out') save(where, where === 'pg' ? l.map((p) => p.id) : undefined);
    else if (b.dataset.a === 'rm') askRemove(where, l, b);
    else {
      inFrom = where;
      inBtn = b;
      fileIn.click();
    }
  });

/* ---------- 以前のサイトからの引き継ぎ ---------- */
const oldGo = $<HTMLButtonElement>('#old-go');
const OLD_SKIPPED = '引き継げなかった設定や曲があります。';
function oldText(r: TransferResult): string {
  if (r.status === 'empty') return '引き継ぐ設定と曲はありませんでした。';
  if (r.status === 'failed')
    return r.reason === 'blocked'
      ? 'ウィンドウを開けませんでした。ブラウザでポップアップを許可してから、もう一度お試しください。'
      : '引き継ぎが完了しませんでした。もう一度お試しください。';
  const done =
    r.settings || r.songs || r.theme
      ? `${amount(r.settings, r.songs)}を引き継ぎました。`
      : r.skipped
        ? ''
        : '新しく引き継ぐ設定と曲はありませんでした。';
  return done + (r.skipped ? OLD_SKIPPED : '');
}
oldGo.addEventListener('click', async () => {
  if (oldGo.ariaDisabled) return;
  /* disabled にすると、押したボタンからフォーカスが外れる */
  oldGo.ariaDisabled = 'true';
  say('old', '引き継ぎ中…');
  const r = await transferFromOldWindow();
  oldGo.ariaDisabled = null;
  say('old', oldText(r), r.status === 'failed');
});
/** 自動の引き継ぎで引き継げなかったものも知らせる。ボタンからの引き継ぎの間は、その結果の文に任せる */
function autoSkipped(): void {
  if (!oldGo.ariaDisabled && transferStatus() === 'success' && transferSkipped()) say('old', OLD_SKIPPED);
}
autoSkipped();
onTransferred(() => {
  refresh();
  autoSkipped();
});

/* ---------- 保存した内容の読み直し ---------- */
function refresh(): void {
  read();
  draw();
  reloadTheme();
}
/* ほかのタブで設定や曲が変わったら、一覧を合わせる。続けて届くので 1 フレームに 1 回にまとめる */
let raf = 0;
addEventListener('storage', () => {
  if (!raf)
    raf = requestAnimationFrame(() => {
      raf = 0;
      refresh();
    });
});
/* 上部バーで配色を固定したときも、書き出しと削除のボタンの状態を合わせる */
for (const s of ['#themeSys', '#themeSw']) $(s).addEventListener('click', refresh);
addEventListener('pageshow', (e) => {
  if (e.persisted) refresh();
});
refresh();
