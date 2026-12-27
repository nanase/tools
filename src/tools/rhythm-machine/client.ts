/**
 * リズムマシンのページのエントリポイント: パターンを棚（パターンの一覧）に作り、曲の並び（タイムライン）に置いて鳴らす。
 * 状態は state.ts、描画は view.ts、ブロックのドラッグは drag.ts、演奏の時刻は sequencer.ts、音は audio.ts・synth.ts。
 * ここでは操作を受けて曲を変え、演奏の予約を直し（seq.rebook）、描き直して保存する。
 * 演奏中は、鳴っている小節のパターンを格子に出す（A.follow）。棚や並びのブロックを押すと（止まっている間も）やめ、
 * 「演奏中の小節を追う」で戻す。格子をなぞっている間と、編集の面の見出しのボタンを押している間は、格子を替えない
 */
import { autoPause } from '@lib/music/auto-pause';
import { movePlayStore, outVol, type PlayKey } from '@lib/music/play-params';
import { initToolPage } from '@lib/page/tool-page';
import { initTips } from '@lib/ui/bubble';
import { $, $$, setText } from '@lib/ui/dom';
import { ParamGroup } from '@lib/ui/param';
import { forget, stored } from '@lib/ui/store';
import { cancelDrag, initDrag } from './drag';
import {
  cleanName,
  defaultName,
  dropMine,
  loadMine,
  MAX_MINE,
  MINE_STORE,
  type Mine,
  mergeMine,
  openMine,
  putMine,
  stashBroken,
  writeMine,
} from './mine';
import { BPM } from './params';
import { PRESETS } from './presets';
import {
  applyEdit,
  byId,
  type Edit,
  initial,
  type Level,
  newPat,
  removePat,
  resolve,
  type Song,
  type Stroke,
  setHit,
  strokeLevel,
  toggleFill,
} from './song';
import { A, audio, hist, MINE_KEY, persist, seq, shown } from './state';
import { VOL_DEF } from './synth';
import {
  buildBank,
  dirty,
  mark,
  paint,
  presetButton,
  pressed,
  refresh,
  renderAll,
  renderMine,
  renderShelf,
  renderSong,
  showFill,
  showWho,
  thumbsOf,
  transport,
} from './view';

initToolPage();
initTips();

const NO_SOUND = '音を出せませんでした。';
const sndMsg = (s: string) => setText('#snd-msg', s);

/* ---------- 演奏 ---------- */
/** 予約のタイマの間隔 [ms] */
const TICK = 24;
let timer: ReturnType<typeof setInterval> | undefined,
  raf = 0,
  starting = false,
  /** 編集の面の見出しのボタンを押している間（押した時のパターンを対象にするため、格子を替えない） */
  holding = false;

/** 演奏中の小節のパターンを格子に出す（なぞって塗っている間と、見出しのボタンを押している間は待つ） */
function followNow(): void {
  if (!seq.playing || !A.follow || A.painting || holding || touchAt) return;
  const p = resolve(A.s, seq.pos.bar, seq.pos.abs).pat;
  if (p.id !== A.sel) select(p.id);
}
function frame(): void {
  seq.advance();
  followNow();
  paint();
  raf = requestAnimationFrame(frame);
}
async function play(): Promise<void> {
  if (seq.playing) return pause();
  if (starting) return;
  starting = true;
  const ok = await audio.ready();
  starting = false;
  sndMsg(ok ? '' : NO_SOUND);
  if (!ok || seq.playing) return;
  seq.start();
  clearInterval(timer);
  timer = setInterval(() => seq.schedule(), TICK);
  transport();
  cancelAnimationFrame(raf);
  frame();
}
function pause(): void {
  seq.stop();
  clearInterval(timer);
  cancelAnimationFrame(raf);
  transport();
  paint();
}
function seek(bar: number): void {
  seq.seek(bar);
  followNow();
  transport();
  paint();
}
$('#rm-pp').addEventListener('click', () => void play());
$('#rm-home').addEventListener('click', () => seek(0));
autoPause(audio, {
  pause: () => {
    if (seq.playing) pause();
  },
  hidden: () => seq.schedule(),
});

/* ---------- 選ぶ・変えたあと ---------- */
/** 格子に出すパターンを選ぶ。利用者が選んだら（止まっている間も）、演奏中の小節を追うのをやめる */
function select(id: number, byUser = false): void {
  if (byUser && A.follow) setFollow(false);
  A.sel = id;
  showWho();
  refresh();
  dirty();
  paint();
}
const followBtn = $('#rm-follow');
function setFollow(on: boolean): void {
  A.follow = on;
  pressed(followBtn, on);
}
followBtn.addEventListener('click', () => {
  setFollow(!A.follow);
  followNow();
});

/** 曲を変えた: まだ鳴っていない刻みを予約し直し、保存して描き直す */
function changed(): void {
  seq.rebook();
  persist();
  refresh();
  dirty();
  paint();
}
/** 並びを変えた。order は取り消しのために、直前に覚えた履歴にも添える */
function songChanged(order: number[]): void {
  hist.setOrder(order);
  seq.reorder(order);
  renderSong();
  showWho();
  changed();
}
function remember(preset = false): void {
  hist.push(A.s, A.sel, preset);
  $<HTMLButtonElement>('#rm-undo').disabled = false;
}

/* ---------- プリセットと自分のリズム ---------- */
const menu = $('#rm-menu'),
  presetBtn = $('#rm-preset'),
  nameIn = $<HTMLInputElement>('#rm-mname'),
  saveBtn = $('#rm-msave');
/** 名前を付けて保存した曲（mine.ts の MINE_STORE。読めない曲は飛ばす） */
let mine: Mine[] = [],
  /** 一覧そのものが読めない（壊れている）。元のデータを上書きしないよう、保存の前に退避する */
  mineBad = false;
/** 保存した一覧を読み直す */
function reloadMine(): void {
  const l = loadMine();
  mineBad = l === null;
  mine = l ?? [];
}
reloadMine();
/* 以前のバージョンがページの設定の中（MINE_KEY）に置いた一覧を移す（今の一覧が読めないときは触らない） */
const oldMine = stored(MINE_KEY);
if (oldMine !== undefined && !mineBad) {
  const m = mergeMine(mine, oldMine);
  if (writeMine(m)) {
    mine = m;
    forget(MINE_KEY);
  }
}
/**
 * 2 段階で確認している操作: 削除ボタンか上書きを 1 回押した曲。
 * CONFIRM_MS のうちにもう一度押すと実行する。ダブルクリックで 2 回目にならないよう、CONFIRM_GAP より前の 2 回目は受けない。
 * sig は確認を始めたときの保存曲の内容。ほかのタブで変わったら確認を取り消す。msg はそのとき表示した案内（取り消すときに消す）
 */
let pending: { kind: 'del' | 'over'; name: string; at: number; sig: string; msg: string } | null = null,
  pendTimer: ReturnType<typeof setTimeout> | undefined;
const CONFIRM_MS = 4000,
  CONFIRM_GAP = 300;
const msgEl = $('#rm-mmsg'),
  mineMsg = (t: string) => setText(msgEl, t);
const NO_WRITE = 'ブラウザに保存できませんでした。保存できる容量を超えたか、保存できない設定です。';
const BROKEN = '保存済みの「自分のリズム」が壊れていて読み込めないため、保存しませんでした。';
/** 保存曲の内容（確認の間に変わったかを見る） */
const sigOf = (name: string) => JSON.stringify(mine.find((m) => m.name === name)?.song ?? null);
/** 確認をやめる。そのとき表示した案内が残っていれば消す */
function clearPending(): void {
  clearTimeout(pendTimer);
  if (pending && msgEl.textContent === pending.msg) mineMsg('');
  pending = null;
}
/**
 * 確認の必要な操作を押した。go は実行してよい、wait は 1 回目か早すぎる 2 回目、stale は確認の間にほかのタブで保存曲が変わった。
 * msg は 1 回目に出す案内
 */
function ask(kind: 'del' | 'over', name: string, msg: string): 'go' | 'wait' | 'stale' {
  const now = performance.now();
  if (pending?.kind === kind && pending.name === name) {
    if (now - pending.at < CONFIRM_GAP) return 'wait';
    const same = pending.sig === sigOf(name);
    clearPending();
    return same ? 'go' : 'stale';
  }
  clearPending();
  pending = { kind, name, at: now, sig: sigOf(name), msg };
  pendTimer = setTimeout(() => {
    clearPending();
    showMine();
  }, CONFIRM_MS);
  mineMsg(msg);
  return 'wait';
}
const staleMsg = (name: string) => `「${name}」は別のタブで更新されました。もう一度確認してください。`;
/** 保存のボタンの文字: 一覧にある名前なら「上書き」、1 回押したら「上書きする？」 */
function saveLabel(): void {
  const n = cleanName(nameIn.value);
  saveBtn.textContent =
    !n || !mine.some((m) => m.name === n)
      ? '保存'
      : pending?.kind === 'over' && pending.name === n
        ? '上書きする？'
        : '上書き';
}
/** 一覧を書き直す。フォーカスが一覧のボタンにあれば、書き直したあとも同じ曲のボタンに戻す */
function showMine(): void {
  const f = document.activeElement as HTMLElement | null,
    at = f?.closest('#rm-mlist') ? f : null;
  renderMine(mine, pending?.kind === 'del' ? pending.name : null, mineBad);
  presetButton(mine);
  saveLabel();
  if (at) {
    const sel =
      at.dataset.del !== undefined
        ? `[data-del="${CSS.escape(at.dataset.del)}"]`
        : at.dataset.m !== undefined
          ? `[data-m="${CSS.escape(at.dataset.m)}"]`
          : '';
    if (sel) $('#rm-mlist').querySelector<HTMLElement>(sel)?.focus();
  }
  clipTips();
}
/** 名前を … で省いた曲のボタンだけ、吹き出しで全文を出す（design/page.md の「省いた文字は全文を出す」） */
function clipTips(): void {
  if (menu.hidden) return;
  for (const b of $$<HTMLElement>('#rm-mlist .rm-mi')) {
    const s = b.querySelector('span');
    if (s && s.scrollWidth > s.clientWidth + 1) b.dataset.tip = b.dataset.m ?? '';
    else delete b.dataset.tip;
  }
}
/** メニューの高さを、ボタンの下から画面の下端までに抑える（ページとメニューの 2 重のスクロールにしない）。足りなければボタンを画面の上へ送る */
function fitMenu(): void {
  if (menu.hidden) return;
  const GAP = 18,
    MIN = 300,
    rail = presetBtn.closest('body')?.querySelector('.rail')?.getBoundingClientRect().bottom ?? 0;
  let r = presetBtn.getBoundingClientRect();
  if (innerHeight - r.bottom - GAP < Math.min(MIN, menu.scrollHeight)) {
    scrollBy({ top: r.top - rail - 8, behavior: 'instant' });
    r = presetBtn.getBoundingClientRect();
  }
  menu.style.setProperty('--fit', `${Math.max(160, Math.floor(innerHeight - r.bottom - GAP))}px`);
  clipTips();
}
/** メニューの中を送り、el をメニューの見える所（上に固定した保存の欄の下）の真ん中へ出す */
function menuTo(el: HTMLElement, center = true): void {
  const top = $('.rm-mtop', menu).offsetHeight,
    y = el.offsetTop - top - (center ? (menu.clientHeight - top - el.offsetHeight) / 2 : 6);
  menu.scrollTop = Math.max(0, y);
}
function openMenu(open: boolean): void {
  menu.hidden = !open;
  presetBtn.setAttribute('aria-expanded', String(open));
  clearPending();
  if (!open) return;
  reloadMine();
  nameIn.value = A.s.title ?? '';
  mineMsg('');
  showMine();
  fitMenu();
  /* 選んでいるボタンをメニューの中で見える所へ送ってから移る */
  const on = menu.querySelector<HTMLElement>('[aria-pressed="true"]');
  if (on) {
    menuTo(on);
    on.focus({ preventScroll: true });
  }
}
addEventListener('resize', fitMenu);
/* ほかのタブで保存・削除した曲を取り込む。確かめている曲が変わったら確かめを解く */
addEventListener('storage', (e) => {
  if (e.key !== MINE_STORE && e.key !== null) return;
  reloadMine();
  const p = pending;
  if (p && p.sig !== sigOf(p.name)) {
    clearPending();
    mineMsg(staleMsg(p.name));
  }
  if (A.s.title && !mine.some((m) => m.name === A.s.title)) A.s.title = null;
  showMine();
});
/** 曲を入れ替える（プリセット・自分のリズム・その切り替えの取り消し）。演奏中なら曲の先頭から続ける */
function swap(fn: () => void): void {
  cancelDrag();
  abortStroke();
  const was = seq.playing;
  if (was) pause();
  fn();
  /* 戻した曲の名前が一覧にもうなければ（消した・ほかのタブで消えた）、保存曲との結び付きを外す */
  if (A.s.title && !mine.some((m) => m.name === A.s.title)) A.s.title = null;
  seq.reset();
  syncBpm();
  buildBank();
  presetButton(mine);
  renderAll();
  transport();
  persist();
  if (was) void play();
}
/**
 * プリセットを開く。楽器の消音はそのまま。
 * 開いているプリセットを選び直しても開き直さない（試作のレビューで、選び直すと作業が消える不具合として直した。design 文書の「プリセット」）
 */
function choose(i: number): void {
  if (i === A.s.preset && !A.s.title) return;
  remember(true);
  swap(() => {
    const mutes = A.s.mutes;
    A.s = initial(i);
    A.s.mutes = mutes;
    A.sel = A.s.pats[0].id;
  });
}
/** 自分のリズムを呼び出す。消音も保存したものにする */
function recall(name: string): void {
  const m = mine.find((x) => x.name === name),
    s = m && openMine(m);
  if (!s) return;
  remember(true);
  swap(() => {
    A.s = s;
    A.sel = s.pats[0].id;
  });
}
/** 一覧が読めないとき、書く前に元のデータを退避のキーへ写す。写せなければ知らせて false */
function guardBroken(): boolean {
  if (!mineBad) return true;
  if (!stashBroken()) {
    showMine();
    mineMsg(BROKEN);
    return false;
  }
  return true;
}
/**
 * 今の曲を名前を付けて保存する。名前が空なら「リズム N」。
 * 同じ名前があれば、1 回目は「上書きする？」にし、もう一度押すと上書きする。ほかのタブの保存を消さないよう、直前に読み直す
 */
function saveMine(): void {
  reloadMine();
  const name = cleanName(nameIn.value) || defaultName(mine);
  if (mine.some((m) => m.name === name)) {
    const a = ask('over', name, `「${name}」は既にあります。もう一度押すと上書きします。`);
    if (a !== 'go') {
      showMine();
      if (a === 'stale') mineMsg(staleMsg(name));
      return;
    }
  }
  if (!guardBroken()) return;
  const r = putMine(mine, name, A.s);
  if (!r) {
    showMine();
    mineMsg(`保存できるのは ${MAX_MINE} 曲までです。使わない曲を削除してから保存してください。`);
    return;
  }
  if (!writeMine(r.list)) {
    showMine();
    mineMsg(NO_WRITE);
    return;
  }
  const was = mineBad;
  mine = r.list;
  mineBad = false;
  A.s.title = name;
  persist();
  nameIn.value = name;
  showMine();
  mineMsg(
    `「${name}」を${r.replaced ? '上書き' : '保存'}しました。${was ? '読み込めなかった前の一覧はブラウザ内の別の場所に残しました。' : ''}`,
  );
}
/** 削除ボタンを押した。1 回目は確認の表示にし、2 回目で削除する */
function delMine(name: string): void {
  reloadMine();
  const a = ask('del', name, `もう一度押すと「${name}」を削除します。`);
  if (a !== 'go') {
    showMine();
    if (a === 'stale') mineMsg(staleMsg(name));
    $('#rm-mlist')
      .querySelector<HTMLElement>(`[data-del="${CSS.escape(name)}"]`)
      ?.focus();
    return;
  }
  const list = dropMine(mine, name);
  if (!writeMine(list)) {
    showMine();
    mineMsg(NO_WRITE);
    return;
  }
  mine = list;
  if (A.s.title === name) {
    A.s.title = null;
    persist();
  }
  showMine();
  mineMsg(`「${name}」を削除しました。`);
  nameIn.focus();
}
presetBtn.addEventListener('click', () => openMenu(!!menu.hidden));
menu.addEventListener('click', (e) => {
  const b = (e.target as Element).closest<HTMLElement>('button');
  if (!b) return;
  if (b.dataset.del !== undefined) return delMine(b.dataset.del);
  if (b === saveBtn) return saveMine();
  if (b.dataset.jump !== undefined) return menuTo($(`#${b.dataset.jump}`), false);
  openMenu(false);
  presetBtn.focus();
  if (b.dataset.m !== undefined) recall(b.dataset.m);
  else if (b.dataset.i !== undefined) choose(Number(b.dataset.i));
});
/* キーリピートでは、ボタンを押したことにしない。上書き・削除の確認は、キーを離して押し直したときだけ進む */
menu.addEventListener('keydown', (e) => {
  if (e.repeat && (e.key === 'Enter' || e.key === ' ') && (e.target as Element).closest('button')) e.preventDefault();
});
nameIn.addEventListener('input', () => {
  if (pending?.kind === 'over') clearPending();
  saveLabel();
});
nameIn.addEventListener('keydown', (e) => {
  /* 変換を確定する Enter は保存しない（Safari は isComposing を立てず keyCode 229 で送ることがある）。キーリピートも受け付けない */
  if (e.key !== 'Enter' || e.isComposing || e.keyCode === 229) return;
  e.preventDefault();
  if (!e.repeat) saveMine();
});
document.addEventListener('pointerdown', (e) => {
  if (!menu.hidden && !(e.target as Element).closest('.rm-presets')) openMenu(false);
});

/* ---------- 取り消し ---------- */
function undo(): void {
  cancelDrag();
  abortStroke();
  const r = hist.undo(A.s);
  if (!r) return;
  if (r.rebuilt)
    swap(() => {
      A.s = r.song;
      A.sel = r.sel;
    });
  else {
    A.s = r.song;
    A.sel = r.sel;
    /* 並びを変えた操作を戻した: 演奏の位置と予約を、編集したときと同じように並びに合わせる */
    seq.reorder(r.order ?? A.s.song.map((_, j) => j));
    syncBpm();
    renderAll();
    changed();
    transport();
  }
  $<HTMLButtonElement>('#rm-undo').disabled = !hist.size;
}
$('#rm-undo').addEventListener('click', undo);
document.addEventListener('keydown', (e) => {
  const t = e.target as Element;
  if (e.key === 'Escape' && !menu.hidden) {
    openMenu(false);
    presetBtn.focus();
    return;
  }
  if (t.closest('input, textarea')) return;
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'z') {
    e.preventDefault();
    undo();
  }
});

/* ---------- 棚・並び・フィル ---------- */
$('#rm-shelf').addEventListener('click', (e) => {
  const t = e.target as Element,
    b = t.closest<HTMLElement>('.rm-blk');
  if (b) return select(Number(b.dataset.pid), true);
  if (t.closest('#rm-new')) {
    remember();
    const p = newPat(A.s, false);
    renderShelf();
    persist();
    select(p.id, true);
  }
});
const songEl = $('#rm-song');
songEl.addEventListener('click', (e) => {
  const t = e.target as Element,
    b = t.closest<HTMLElement>('.rm-blk');
  if (b) return select(Number(b.dataset.pid), true);
  if (t.closest('#rm-add')) edit({ op: 'ins', at: A.s.song.length, pid: A.sel });
});
function edit(e: Edit): void {
  remember();
  songChanged(applyEdit(A.s, e));
}
/* キーボード: Delete で外す、Alt+←→ で隣と入れ替える */
songEl.addEventListener('keydown', (e) => {
  const b = (e.target as Element).closest<HTMLElement>('.rm-blk');
  if (!b) return;
  const j = Number(b.dataset.slot),
    len = A.s.song.length;
  let k: number;
  if ((e.key === 'Delete' || e.key === 'Backspace') && len > 1) {
    edit({ op: 'rm', at: j });
    k = Math.min(j, len - 2);
  } else if (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
    const to = j + (e.key === 'ArrowLeft' ? -1 : 1);
    if (to < 0 || to >= len) return;
    edit({ op: 'move', from: j, at: to > j ? to + 1 : to });
    k = to;
  } else return;
  e.preventDefault();
  songEl.querySelector<HTMLElement>(`[data-slot="${k}"]`)?.focus();
});
initDrag((t, d) => {
  /* 落とす前に、引いたパターンと元の小節がまだあるかを確かめる（ドラッグ中に曲が替わったとき） */
  if (!byId(A.s, d.pid) || (d.from === 'song' && A.s.song[d.slot] !== d.pid)) return;
  if (t.op === 'fill') {
    remember();
    A.s.fillId = d.pid;
    showFill();
    changed();
    return select(d.pid, true);
  }
  if (t.op === 'rm') edit({ op: 'rm', at: d.slot });
  else if (t.op === 'move') edit({ op: 'move', from: d.slot, at: t.at });
  else edit({ op: t.op, at: t.at, pid: d.pid });
  if (d.from === 'shelf') select(d.pid, true);
});

/* 押すと使うフィルを格子に出す。すでに出ていてフィルが 2 つ以上あれば、次のフィルへ切り替える */
$('#rm-fslot').addEventListener('click', () => {
  const s = A.s;
  if (s.fillId === null) return;
  const fills = s.pats.filter((p) => p.fill);
  if (A.sel === s.fillId && fills.length > 1) {
    remember();
    s.fillId = fills[(fills.findIndex((p) => p.id === s.fillId) + 1) % fills.length].id;
    showFill();
    changed();
  }
  select(s.fillId, true);
});
$('#rm-every').addEventListener('click', (e) => {
  const b = (e.target as Element).closest<HTMLElement>('button');
  if (!b) return;
  A.s.every = Number(b.dataset.v);
  showFill();
  changed();
});
$('#rm-cue').addEventListener('click', () => {
  seq.cue();
  dirty();
  paint();
});
$('#rm-crash').addEventListener('click', () => {
  A.s.crash = !A.s.crash;
  showFill();
  changed();
});

/* ---------- 編集の面 ---------- */
/* 見出しのボタン（フィルに指定・複製・全消去・パターンを削除）は、押し始めたときのパターンを対象にする。
   押している間に演奏が次の小節へ進んでも、格子を替えない */
$('.rm-ehead').addEventListener('pointerdown', (e) => {
  if ((e.target as Element).closest('#rm-mark, #rm-dup, #rm-clear, #rm-remove')) holding = true;
});
/* キーボードも同じ: Space は離したときに click になるので、押し始めてから click が済むまで格子を替えない（格子のマスも） */
const HOLD_KEYS = '#rm-mark, #rm-dup, #rm-clear, #rm-remove, #rm-bank .rm-cell';
for (const el of [$('.rm-ehead'), $('#rm-bank')]) {
  el.addEventListener('keydown', (e) => {
    if ((e.key === ' ' || e.key === 'Enter') && !e.repeat && (e.target as Element).closest(HOLD_KEYS)) holding = true;
  });
  el.addEventListener('focusout', release);
}
document.addEventListener('keyup', release);
function release(): void {
  if (!holding) return;
  /* 離した直後の click が済んでから追う */
  setTimeout(() => {
    holding = false;
    followNow();
  });
}
for (const t of ['pointerup', 'pointercancel']) document.addEventListener(t, release);
$('#rm-mark').addEventListener('click', () => {
  remember();
  toggleFill(A.s, shown());
  renderAll();
  changed();
});
$('#rm-dup').addEventListener('click', () => {
  remember();
  const from = shown(),
    p = newPat(A.s, from.fill, from);
  renderShelf();
  persist();
  select(p.id, true);
});
$('#rm-clear').addEventListener('click', () => {
  remember();
  const p = shown();
  for (const r of p.grid) r.fill(0);
  thumbsOf(p);
  changed();
});
$('#rm-remove').addEventListener('click', () => {
  if (A.s.pats.length <= 1) return;
  remember();
  const order = removePat(A.s, A.sel);
  A.sel = A.s.pats[0].id;
  hist.setOrder(order);
  seq.reorder(order);
  renderAll();
  changed();
});
$('#rm-names').addEventListener('click', (e) => {
  const b = (e.target as Element).closest<HTMLElement>('button');
  if (!b) return;
  const k = Number(b.dataset.k);
  if (b.matches('.rm-pad')) void preview(k, 2);
  else {
    A.s.mutes[k] = !A.s.mutes[k];
    changed();
  }
});
async function preview(k: number, v: Level): Promise<void> {
  sndMsg((await audio.preview([k, v])) ? '' : NO_SOUND);
}

/*
 * 格子の打点（design/pages/rhythm-machine.md の「打点の置き方」）。
 * 左クリック・指のタップ・Enter・Space は、空きのマスに中を置き、打点は中 → 強 → 弱 → 中 の順に替える。
 * 右クリック・指の長押し・Delete・Backspace は消す。左でなぞると空きのマスだけに中を置き（今ある打点は変えない）、右でなぞると消す。
 * 指は縦の動きをページのスクロールに回す（touch-action: pan-y）。横へなぞれば押した行だけに置く。
 * なぞった 1 回を取り消しの 1 つにする（何も変えなかったときは履歴に入れない）
 */
const bank = $('#rm-bank');
let paintHow: Stroke = 'add',
  paintPat = 0,
  /** 操作を始めたときの曲。取り消しや曲の切り替えで替わったら、その操作はもう反映しない */
  paintSong: Song | null = null,
  seen = new Set<Element>(),
  /** この操作でまだ履歴に入れていない */
  fresh = true,
  /** マウスで押した打点のマス。そのまま離したら強さを替える（ほかのマスへなぞったら替えない） */
  pressAt: HTMLElement | null = null,
  /** 指で押して、まだ置いていないマス（離す・横に動かす・押し続けるのを待つ） */
  touchAt: {
    el: HTMLElement;
    x: number;
    y: number;
    id: number;
    /** 押したときに格子に出していたパターン。離すまで格子を替えず、このパターンに反映する */
    pat: number;
    hold: ReturnType<typeof setTimeout>;
  } | null = null,
  /** 指でなぞっている行の高さ（画面の y） */
  rowY: number | null = null,
  /** なぞった前の位置（速く動かしたときに、間のマスも拾う） */
  lastPt: { x: number; y: number } | null = null;
/** 指を押したまま、これより動かしたらタップではない [px] */
const TOUCH_SLOP = 8;
/** 指で押し続けて消すまで [ms] */
const ERASE_HOLD = 450;
/** なぞった線の上でマスを拾う間隔 [px]（マスの間のすき間より細かく） */
const STEP_PX = 3;

/** 1 回の操作を始める。対象は格子に出しているパターン（指は押したときのパターン） */
function begin(how: Stroke, pat = shown().id): void {
  paintPat = pat;
  paintHow = how;
  paintSong = A.s;
  seen = new Set();
  fresh = true;
}
/** 1 マスを操作する。強さが変わらなければ何もしない */
function hit(el: HTMLElement, how: Stroke): void {
  const p = byId(A.s, paintPat);
  if (!p || p.id !== A.sel || A.s !== paintSong || !el.isConnected) return;
  const k = Number(el.dataset.k),
    i = Number(el.dataset.i),
    v = strokeLevel(p.grid[k][i], how);
  if (v === null) return;
  if (fresh) {
    remember();
    fresh = false;
  }
  /* 開いたハイハットと閉じたハイハットは同じ刻みに置けない（置くともう片方を消す） */
  const other = setHit(p, k, i, v);
  mark(el, v);
  if (other >= 0) {
    const o = bank.querySelector<HTMLElement>(`.rm-cell[data-k="${other}"][data-i="${i}"]`);
    if (o) mark(o, 0);
  }
  thumbsOf(p);
  seq.rebook();
  persist();
  if (v && !seq.playing && !A.s.mutes[k]) void preview(k, v);
}
/**
 * 1 マスだけの操作（タップ・キーボード・長押し）。
 * 操作したマスにフォーカスを移す（Delete・Backspace がそのマスに働き、テンポの欄などに打ちかけた値はここで確定する）
 */
function once(el: HTMLElement, how: Stroke, pat?: number): void {
  if (document.activeElement !== el) el.focus({ preventScroll: true });
  begin(how, pat);
  hit(el, how);
}
/** 指を離した・動かした: 押している間止めていた格子の追いかけを戻す */
function untouch(): void {
  if (!touchAt) return;
  clearTimeout(touchAt.hold);
  touchAt = null;
  followNow();
}
/** 打点の操作をやめる（取り消し・曲の切り替えのとき）。押している指やボタンは、離しても何もしない */
function abortStroke(): void {
  if (touchAt) clearTimeout(touchAt.hold);
  touchAt = null;
  pressAt = null;
  paintSong = null;
  rowY = null;
  lastPt = null;
  A.painting = false;
}
/** ドラッグが通った所 */
function draw(el: HTMLElement): void {
  if (seen.has(el)) return;
  seen.add(el);
  hit(el, paintHow);
}
/** 前の位置から (x, y) まで、線の上のマスを順に拾う。指は押した行の高さ（rowY）だけを見る */
function drawTo(x: number, y: number): void {
  const from = lastPt ?? { x, y },
    n = Math.max(1, Math.ceil(Math.hypot(x - from.x, y - from.y) / STEP_PX));
  for (let j = 1; j <= n; j++) {
    const px = from.x + ((x - from.x) * j) / n,
      py = rowY ?? from.y + ((y - from.y) * j) / n,
      el = document.elementFromPoint(px, py);
    if (!el?.matches('#rm-bank .rm-cell') || el === pressAt) continue;
    pressAt = null;
    draw(el as HTMLElement);
  }
  lastPt = { x, y };
}
bank.addEventListener('pointerdown', (e) => {
  const el = e.target as HTMLElement;
  if (!el.matches('.rm-cell') || !e.isPrimary) return;
  if (e.pointerType === 'touch') {
    if (e.button !== 0) return;
    untouch();
    const t = {
      el,
      x: e.clientX,
      y: e.clientY,
      id: e.pointerId,
      pat: shown().id,
      hold: setTimeout(() => {
        /* 押し続けた: そのマスを消す */
        if (touchAt !== t) return;
        once(el, 'erase', t.pat);
        untouch();
      }, ERASE_HOLD),
    };
    touchAt = t;
    return;
  }
  if (e.button !== 0 && e.button !== 2) return;
  e.preventDefault();
  /* 既定の動き（フォーカスの移動）を止めたので、自分で移す。テンポの欄などに打ちかけた値は、ここで確定する */
  el.focus({ preventScroll: true });
  /* マスの外へ出た分も拾う。捕まえられない（離した直後など）ときはそのまま */
  try {
    bank.setPointerCapture(e.pointerId);
  } catch {}
  rowY = null;
  lastPt = { x: e.clientX, y: e.clientY };
  A.painting = true;
  begin(e.button === 2 ? 'erase' : 'add');
  const k = Number(el.dataset.k),
    i = Number(el.dataset.i);
  if (paintHow === 'add' && shown().grid[k][i]) {
    pressAt = el;
    seen.add(el);
  } else draw(el);
});
bank.addEventListener('pointermove', (e) => {
  if (touchAt && e.pointerId === touchAt.id) {
    const dx = Math.abs(e.clientX - touchAt.x),
      dy = Math.abs(e.clientY - touchAt.y);
    if (dx <= TOUCH_SLOP && dy <= TOUCH_SLOP) return;
    const { el, pat, x, y } = touchAt;
    /* 縦に動かした: スクロール（ブラウザが続きを引き取る） */
    if (dy >= dx) return untouch();
    const r = el.getBoundingClientRect();
    rowY = r.top + r.height / 2;
    lastPt = { x, y };
    A.painting = true;
    untouch();
    el.focus({ preventScroll: true });
    begin('add', pat);
    draw(el);
  }
  if (!A.painting || !e.isPrimary || !paintSong) return;
  drawTo(e.clientX, e.clientY);
});
bank.addEventListener('pointerup', (e) => {
  if (touchAt && e.pointerId === touchAt.id) {
    /* 指を動かさずに離した: 左クリックと同じ */
    const { el, pat } = touchAt;
    once(el, 'cycle', pat);
    untouch();
    return;
  }
  /* マウスで打点を押して、ほかのマスへなぞらずに離した: 強さを替える */
  if (pressAt) hit(pressAt, 'cycle');
  pressAt = null;
});
bank.addEventListener('pointercancel', () => {
  untouch();
  pressAt = null;
});
function endPaint(): void {
  if (!A.painting) return;
  A.painting = false;
  rowY = null;
  lastPt = null;
  pressAt = null;
  followNow();
}
for (const t of ['lostpointercapture', 'pointerup', 'pointercancel']) bank.addEventListener(t, endPaint);
/* 格子の上ではブラウザの右クリックのメニュー（指の長押しのメニュー）を出さない */
bank.addEventListener('contextmenu', (e) => e.preventDefault());
/* キーボードで押したとき（click の detail が 0）は左クリックと同じ */
bank.addEventListener('click', (e) => {
  const el = e.target as HTMLElement;
  if (e.detail === 0 && el.matches('.rm-cell')) once(el, 'cycle');
});
/* キーボード: Tab で格子に入るのは 1 マスだけで、中は矢印キーで動く。Delete・Backspace で消す */
const MOVES: Record<string, (k: number, i: number, n: number) => [number, number]> = {
  ArrowLeft: (k, i) => [k, i - 1],
  ArrowRight: (k, i) => [k, i + 1],
  ArrowUp: (k, i) => [k - 1, i],
  ArrowDown: (k, i) => [k + 1, i],
  Home: (k) => [k, 0],
  End: (k, _, n) => [k, n - 1],
};
bank.addEventListener('keydown', (e) => {
  const el = e.target as HTMLElement;
  if (!el.matches('.rm-cell') || e.altKey || e.ctrlKey || e.metaKey) return;
  if (e.key === 'Delete' || e.key === 'Backspace') {
    e.preventDefault();
    once(el, 'erase');
    return;
  }
  const mv = MOVES[e.key];
  if (!mv) return;
  e.preventDefault();
  const [k, i] = mv(Number(el.dataset.k), Number(el.dataset.i), A.s.n);
  bank.querySelector<HTMLElement>(`.rm-cell[data-k="${k}"][data-i="${i}"]`)?.focus();
});
bank.addEventListener('focusin', (e) => {
  const el = e.target as HTMLElement;
  if (!el.matches('.rm-cell')) return;
  for (const c of $$('.rm-cell[tabindex="0"]', bank)) c.tabIndex = -1;
  el.tabIndex = 0;
});

/* ---------- 演奏の位置（小節番号のルーラー） ---------- */
/* マウスはクリックした位置へ移り、ドラッグすると続けて移る。
   指は横に送って長い曲の先を見られるよう、動かさずに離したときだけ移る */
const ruler = $('#rm-ruler');
/** 指で触れた位置（動かさずに離すのを待つ） */
let rulerTouch: { x: number; y: number; id: number } | null = null;
function locate(e: PointerEvent): void {
  const el = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('#rm-ruler span');
  if (!el) return;
  const i = Number(el.dataset.slot);
  if (e.type !== 'pointermove' || seq.pos.bar !== i) seek(i);
}
ruler.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || !e.isPrimary) return;
  if (e.pointerType !== 'mouse') {
    rulerTouch = { x: e.clientX, y: e.clientY, id: e.pointerId };
    return;
  }
  try {
    ruler.setPointerCapture(e.pointerId);
  } catch {}
  locate(e);
});
ruler.addEventListener('pointermove', (e) => {
  if (rulerTouch?.id === e.pointerId) {
    if (Math.hypot(e.clientX - rulerTouch.x, e.clientY - rulerTouch.y) > 6) rulerTouch = null;
  } else if (ruler.hasPointerCapture(e.pointerId)) locate(e);
});
ruler.addEventListener('pointerup', (e) => {
  if (rulerTouch?.id === e.pointerId) locate(e);
  rulerTouch = null;
});
ruler.addEventListener('pointercancel', () => {
  rulerTouch = null;
});
ruler.addEventListener('keydown', (e) => {
  const i = seq.pos.bar,
    last = A.s.song.length - 1,
    dest = ({ Home: 0, End: last, ArrowLeft: i - 1, ArrowRight: i + 1 } as Record<string, number>)[e.key];
  if (dest === undefined) return;
  e.preventDefault();
  seek(Math.min(last, Math.max(0, dest)));
});

/* ---------- テンポと音量（数値の行） ---------- */
function tempo(v: number): void {
  seq.tempo(v);
  persist();
  paint();
}
/* テンポは曲の値なので、数値の行では保存しない（曲と一緒に保存する） */
const bpmGroup = new ParamGroup<'bpm'>(
  [BPM],
  (v, k) => {
    if (k) tempo(v.bpm);
  },
  null,
  { save: false },
);
/** 数値の行を曲のテンポに合わせる。↺ で戻す値は開いているプリセットのテンポ */
function syncBpm(): void {
  bpmGroup.update('bpm', { v: PRESETS[A.s.preset].bpm });
  bpmGroup.set('bpm', A.s.bpm, { silent: true });
}
/* 前の保存（音量のつまみの vol）を数値の行の保存（p:vol）へ移してから作る */
movePlayStore();
new ParamGroup<PlayKey>([outVol(VOL_DEF)], (v) => audio.vol(v.vol));

/* ---------- 起動 ---------- */
syncBpm();
buildBank();
showMine();
renderAll();
transport();
