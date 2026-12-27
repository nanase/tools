/**
 * リズムマシンの描画: 曲の並び（タイムライン）・パターンの棚・フィルの設定・編集の面（格子）・演奏の行の表示。
 * 状態は state.ts の A と seq を読むだけで、変えない。演奏中はコマごとに paint を呼ぶ（変わった所だけ書き直す）
 */
import { $, $$ } from '@lib/ui/dom';
import { FILL_MARK, ICON, speaker, thumb } from './icons';
import { KIT } from './kit';
import type { Mine } from './mine';
import { meterOf, PRESETS } from './presets';
import { byId, gridOf, initial, type Level, MAX_SHELF, MAX_SONG, type Pat, resolve, stepSec } from './song';
import { A, hist, seq, shown } from './state';

const shelf = $('#rm-shelf'),
  song = $('#rm-song'),
  ruler = $('#rm-ruler'),
  tls = $('#rm-tls'),
  needle = $('#rm-needle'),
  fslot = $<HTMLButtonElement>('#rm-fslot'),
  ed = $('#rm-ed'),
  bank = $('#rm-bank'),
  names = $('#rm-names');

export const pressed = (el: Element, v: boolean): void => el.setAttribute('aria-pressed', String(v));
/** 名前をボタンに付ける（読み上げの名前と、指したときの吹き出し） */
export function named(el: Element, s: string): void {
  el.setAttribute('aria-label', s);
  (el as HTMLElement).dataset.tip = s;
}

const blockInner = (p: Pat): string => `<b>${p.name}</b>${p.fill ? FILL_MARK : ''}${thumb(p.grid)}`;
const patName = (p: Pat): string => `パターン ${p.name}${p.fill ? ' フィル' : ''}`;
const blockCls = (p: Pat): string => `rm-blk${p.fill ? ' rm-fl' : ''}${p.id === A.sel ? ' sel' : ''}`;
/** 格子に出しているパターンのブロックに付ける（読み上げで選んでいることを伝える） */
const current = (p: Pat): string => (p.id === A.sel ? ' aria-current="true"' : '');
/** 一覧の項目。ブロックはふつうのボタンのまま、外側の箱を項目にする */
const item = (h: string): string => `<div class="rm-it" role="listitem">${h}</div>`;

/** 次の paint で全部書き直す */
let lastBar = '',
  lastCol = '';
export function dirty(): void {
  lastBar = lastCol = '';
}

/* ---------- 棚・並び・フィル ---------- */
export function renderShelf(): void {
  const s = A.s;
  shelf.innerHTML =
    s.pats
      .map((p) =>
        item(
          `<button type="button" class="${blockCls(p)}" data-pid="${p.id}" aria-label="${patName(p)}" data-tip="${patName(p)}" data-tip-hold="off"${current(p)}>${blockInner(p)}</button>`,
        ),
      )
      .join('') +
    item(
      `<button type="button" class="rm-new" id="rm-new" aria-label="新しいパターン" data-tip="新しいパターン"${s.pats.length >= MAX_SHELF ? ' disabled' : ''}>${ICON.newPat}</button>`,
    );
}

export function renderSong(): void {
  const s = A.s,
    len = s.song.length;
  ruler.style.setProperty('--len', String(len));
  song.style.setProperty('--len', String(len));
  ruler.innerHTML = s.song.map((_, j) => `<span data-slot="${j}">${j + 1}</span>`).join('');
  ruler.setAttribute('aria-valuemax', String(len));
  song.innerHTML =
    s.song
      .map((id, j) => {
        const p = byId(s, id) ?? s.pats[0];
        return item(
          `<button type="button" class="${blockCls(p)}" data-slot="${j}" data-pid="${p.id}" data-tip-hold="off"${current(p)}>${blockInner(p)}</button>`,
        );
      })
      .join('') +
    item(
      `<button type="button" class="rm-add" id="rm-add" aria-label="選んだパターンを曲の末尾に追加" data-tip="選んだパターンを曲の末尾に追加"${len >= MAX_SONG ? ' disabled' : ''}>${ICON.add}</button>`,
    );
  dirty();
}

export function showFill(): void {
  const s = A.s,
    f = byId(s, s.fillId);
  fslot.classList.toggle('rm-none', !f);
  fslot.innerHTML = f ? blockInner(f) : '';
  fslot.dataset.pid = f ? String(f.id) : '';
  fslot.classList.toggle('sel', !!f && f.id === A.sel);
  named(fslot, `使うフィル ${f ? f.name : 'なし'}`);
  /* フィルが 2 つ以上あれば、替え方を吹き出しに添える */
  if (f && s.pats.filter((p) => p.fill).length > 1)
    fslot.dataset.tip = `使うフィル ${f.name}（押すと格子に表示、もう一度押すと次のフィル）`;
  for (const b of $$<HTMLButtonElement>('#rm-every button')) {
    pressed(b, Number(b.dataset.v) === s.every);
    b.disabled = !f;
  }
  $<HTMLButtonElement>('#rm-cue').disabled = !f;
  pressed($('#rm-crash'), s.crash);
  dirty();
}

/** 格子に出すパターンの見出し（ブロックと、フィルに指定・複製・パターンを削除） */
export function showWho(): void {
  const s = A.s,
    p = shown();
  $('#rm-who').innerHTML = `<span class="rm-blk${p.fill ? ' rm-fl' : ''}" aria-hidden="true">${blockInner(p)}</span>`;
  ed.classList.toggle('rm-fl', p.fill);
  ed.setAttribute('aria-label', `パターン ${p.name}の編集`);
  pressed($('#rm-mark'), p.fill);
  $<HTMLButtonElement>('#rm-remove').disabled = s.pats.length <= 1;
  $<HTMLButtonElement>('#rm-dup').disabled = s.pats.length >= MAX_SHELF;
  for (const el of $$('#rm-shelf .rm-blk, #rm-song .rm-blk')) {
    const on = Number(el.dataset.pid) === p.id;
    el.classList.toggle('sel', on);
    if (on) el.setAttribute('aria-current', 'true');
    else el.removeAttribute('aria-current');
  }
  fslot.classList.toggle('sel', Number(fslot.dataset.pid) === p.id);
}

/** パターンの小さな絵を描き直す（打点を変えたとき） */
export function thumbsOf(p: Pat): void {
  for (const el of $$(`.rm-blk[data-pid="${p.id}"] .rm-th`)) el.outerHTML = thumb(p.grid);
  if (p.id === A.sel) {
    const w = $('#rm-who .rm-th');
    w.outerHTML = thumb(p.grid);
  }
}

/* ---------- プリセット ---------- */
/**
 * プリセットのボタンとメニューの選択状態。「自分のリズム」から呼び出した曲（A.s.title）なら、その名前と保存した図柄を表示する。
 * 絵はメニューと同じく呼び出した曲そのもの（編集した棚の先頭ではない）
 */
export function presetButton(mine: readonly Mine[]): void {
  const s = A.s,
    own = s.title ? mine.find((m) => m.name === s.title) : undefined,
    name = own ? own.name : PRESETS[s.preset].name;
  for (const b of $$<HTMLElement>('#rm-menu .rm-mi'))
    pressed(b, own ? b.dataset.m === own.name : b.dataset.i === String(s.preset));
  $('#rm-pv').innerHTML = own ? (mineThumb.get(own.name) ?? '') : thumb(initial(s.preset).pats[0].grid, 'rm-pvt');
  $('#rm-pname').textContent = name;
  $('#rm-preset').setAttribute('aria-label', `プリセットと自分のリズム: ${name}`);
}

/** 保存した曲の 1 つ目のパターンの格子（一覧の絵に使う） */
function gridOfSaved(m: Mine): Level[][] {
  const p = PRESETS.find((x) => x.key === m.song.preset) ?? PRESETS[0];
  return gridOf(m.song.pats[0].rows, p.beats * p.sub);
}
/** 「自分のリズム」の絵（ボタン用）。名前ごとに、一覧を描いたときに作る */
const mineThumb = new Map<string, string>();
/** メニューの「自分のリズム」の一覧。削除ボタンを押した曲（confirm）は、もう一度押すと削除する表示にする */
export function renderMine(mine: readonly Mine[], confirm: string | null, broken = false): void {
  mineThumb.clear();
  const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  $('#rm-mlist').innerHTML = mine.length
    ? mine
        .map((m) => {
          const g = m.song.pats[0] ? gridOfSaved(m) : null,
            n = esc(m.name),
            on = confirm === m.name;
          if (g) mineThumb.set(m.name, thumb(g, 'rm-pvt'));
          return `<div class="rm-mrow"><button type="button" class="rm-mi" data-m="${n}" aria-pressed="false">${g ? thumb(g, 'rm-mt') : ''}<span>${n}</span></button><button type="button" class="rm-mdel${on ? ' on' : ''}" data-del="${n}" aria-label="「${n}」を削除${on ? '（もう一度押すと削除します）' : ''}" data-tip="${on ? `もう一度押すと「${n}」を削除します` : `「${n}」を削除`}">${on ? '削除' : ICON.close}</button></div>`;
        })
        .join('')
    : broken
      ? '<p class="rm-mnone">保存済みの一覧が壊れていて読み込めません。新しく保存すると、壊れた一覧はブラウザ内の別の場所に残します。</p>'
      : '<p class="rm-mnone">保存したリズムはまだありません。上の欄に名前を入力して保存できます。</p>';
}

/* ---------- 編集の面 ---------- */
/** 格子を組み直す（拍子が変わったとき） */
export function buildBank(): void {
  const s = A.s;
  ed.style.setProperty('--beats', String(s.beats));
  ed.style.setProperty('--sub', String(s.sub));
  $('#rm-meter').textContent = meterOf(PRESETS[s.preset]);
  const beats = (fn: (i: number, sub: number, beat: number) => string): string =>
    Array.from(
      { length: s.beats },
      (_, b) =>
        `<div class="rm-beat">${Array.from({ length: s.sub }, (_, j) => fn(b * s.sub + j, j, b)).join('')}</div>`,
    ).join('');
  let h = `<div class="rm-beats" aria-hidden="true">${beats((i, j, b) => `<span data-i="${i}">${j ? '' : b + 1}</span>`)}</div>`;
  KIT.forEach((k, r) => {
    h += `<div class="rm-line${'start' in k && k.start ? ' rm-gs' : ''}" data-k="${r}">${beats(
      (i, j, b) =>
        `<button type="button" class="rm-cell" data-k="${r}" data-i="${i}" tabindex="${r || i ? -1 : 0}" data-n="${k.name} ${b + 1} 拍目 ${j + 1} 番目" aria-label="${k.name} ${b + 1} 拍目 ${j + 1} 番目 空き" data-v="0"></button>`,
    )}</div>`;
  });
  bank.innerHTML = h;
  lastCol = '';
}

const LEVEL_NAME = ['空き', '弱', '中', '強'];
/** マスの打点を描く。読み上げの名前の終わりに強さを入れる */
export function mark(el: HTMLElement, v: number): void {
  if (el.dataset.v === String(v)) return;
  el.dataset.v = String(v);
  el.setAttribute('aria-label', `${el.dataset.n} ${LEVEL_NAME[v]}`);
}

/** 格子の打点・消音・取り消しのボタンを今の状態に合わせる */
export function refresh(): void {
  const s = A.s,
    g = shown().grid;
  $<HTMLButtonElement>('#rm-undo').disabled = !hist.size;
  for (const inst of $$('.rm-inst', names)) {
    const b = inst.querySelector<HTMLElement>('.rm-mute') as HTMLElement,
      k = Number(b.dataset.k),
      off = s.mutes[k];
    inst.classList.toggle('off', off);
    if (b.getAttribute('aria-pressed') !== String(off)) {
      pressed(b, off);
      b.innerHTML = speaker(off);
    }
  }
  for (const row of $$('.rm-line', bank)) {
    const k = Number(row.dataset.k);
    row.classList.toggle('off', s.mutes[k]);
    for (const el of $$('.rm-cell', row)) mark(el, g[k][Number(el.dataset.i)]);
  }
}

/* ---------- 演奏の行 ---------- */
const pp = $('#rm-pp');
export function transport(): void {
  const on = seq.playing;
  pp.classList.toggle('on', on);
  named(pp, on ? '一時停止' : '演奏');
  const st = $('#tp-st');
  st.hidden = !seq.started;
  $('#tp-led').className = on ? 'led on' : 'led half';
  $('#tp-stT').textContent = on ? '演奏中' : '一時停止中';
}

const clock = (sec: number): string => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;
const put = (sel: string, s: string): void => {
  const el = $(sel);
  if (el.textContent !== s) el.textContent = s;
};

/** 演奏の位置の表示（針・小節の番号・時間・鳴っている列）。変わった所だけ書き直す */
export function paint(): void {
  const s = A.s,
    pos = seq.pos,
    len = s.song.length,
    bar = pos.bar % len,
    started = seq.started,
    part = seq.progress(),
    now = resolve(s, bar, pos.abs),
    key = `${bar}-${pos.abs}-${s.cues.join()}-${s.every}-${s.fillId}-${len}-${started}`;
  if (lastBar !== key) {
    lastBar = key;
    const base = pos.abs - bar,
      blocks = $$('.rm-blk', song);
    blocks.forEach((el, j) => {
      const r = resolve(s, j, base + j),
        own = byId(s, s.song[j]) ?? s.pats[0],
        how = s.cues.includes(base + j) ? '手動のフィル' : '自動のフィル',
        tip = r.auto
          ? `${j + 1} 小節目 ${own.name} → ${how} ${r.pat.name}`
          : `${j + 1} 小節目 ${own.fill ? '置いたフィル ' : ''}${own.name}`;
      el.classList.toggle('rm-au', r.auto);
      el.classList.toggle('now', started && j === bar);
      named(el, tip);
    });
    for (const [j, el] of $$('span', ruler).entries()) el.classList.toggle('now', j === bar);
    ruler.setAttribute('aria-valuenow', String(bar + 1));
    put('#rm-count', `${bar + 1} / ${len} 小節`);
    pressed($('#rm-cue'), seq.cued);
    for (const el of $$('#rm-shelf .rm-blk, #rm-fslot'))
      el.classList.toggle('now', started && Number(el.dataset.pid) === now.pat.id);
    /* 長い曲では、今の小節が見える所までタイムラインを送る */
    const c = blocks[bar];
    if (
      seq.playing &&
      c &&
      (c.offsetLeft < tls.scrollLeft || c.offsetLeft + c.offsetWidth > tls.scrollLeft + tls.clientWidth)
    )
      tls.scrollLeft = c.offsetLeft - tls.clientWidth / 3;
  }
  const dur = s.n * stepSec(s);
  put('#rm-clock', `${clock((bar + (pos.i + part) / s.n) * dur)} / ${clock(len * dur)}`);
  needle.hidden = !started;
  const cell = song.children[bar] as HTMLElement | undefined;
  if (started && cell)
    needle.style.transform = `translateX(${cell.offsetLeft + ((pos.i + part) / s.n) * cell.offsetWidth - 1}px)`;
  const col = `${now.pat.id}-${pos.i}-${A.sel}-${started}`;
  if (lastCol !== col) {
    lastCol = col;
    for (const el of $$('.rm-lit', bank)) el.classList.remove('rm-lit');
    if (started && now.pat.id === A.sel) for (const el of $$(`[data-i="${pos.i}"]`, bank)) el.classList.add('rm-lit');
  }
}

/** 棚・並び・フィル・格子をすべて描き直す */
export function renderAll(): void {
  renderShelf();
  renderSong();
  showFill();
  showWho();
  refresh();
  paint();
}

/** ドラッグ中のブロックの複製（指に付いて動く） */
export function ghostOf(el: HTMLElement): HTMLElement {
  const g = document.createElement('div');
  g.className = `${el.className.replace(/\b(sel|now|rm-au|rm-rep|rm-il|rm-ir|gone)\b/g, '')} rm-ghost`;
  g.innerHTML = el.innerHTML + ICON.remove_x;
  return g;
}
