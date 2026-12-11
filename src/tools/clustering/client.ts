/**
 * クラスタリングのページの入口。計算は Worker で行い、手順の記録（Run）を時刻に合わせて図にする。
 * 表示は 単独（大きな図 1 枚）・比較（最大 9 個を同時に）・一覧（手法 × データの格子）の 3 つ。
 * データの「描画」では、描いた色を正解として同じ 3 つの表示で調べられる。
 * 再生は playback.ts、単独の表示は one-view.ts、比較は cmp-view.ts、一覧は list-view.ts、点を打つ操作は
 * draw-input.ts、切断線のドラッグは cut-drag.ts にあり、ここでつなぐ
 */

import { initToolPage } from '@lib/page/tool-page';
import { Choice } from '@lib/ui/choice';
import { $, $$ } from '@lib/ui/dom';
import { RM } from '@lib/ui/motion';
import { ParamGroup } from '@lib/ui/param';
import { store, storeToggle } from '@lib/ui/store';
import { onThemeChange } from '@lib/ui/theme';
import { createCmpView } from './cmp-view';
import { dataCache, dropQueue, getData } from './compute';
import { bindCutDrag } from './cut-drag';
import { dataOf } from './data';
import { createDrawInput, sketchFrom } from './draw-input';
import { readColors } from './fig';
import { createListView } from './list-view';
import { METHODS, methodOf } from './methods';
import { createOneView, setSay } from './one-view';
import { OUTLIER, SIZE } from './params';
import { createPlayback } from './playback';
import { draw, MAX_CMP, type Mode, S } from './state';

initToolPage();

/* ---------- 状態 ---------- */
const root = $('#cl');
let booted = false;
const isDrawing = (): boolean => S.d === 'draw' && draw.tool === 'draw' && mode === 'one';

/* ---------- 部品 ---------- */
/* 選択肢と入力の行は作った順に保存した値が戻るので、この順を変えない */
const play = createPlayback({ mode: () => mode, run: () => one.run(), isDrawing, paint: () => paint() });
const mainCv = $<HTMLCanvasElement>('#cl-cv');
const one = createOneView({
  mainCv,
  play,
  booted: () => booted,
  mode: () => mode,
  isDrawing,
  paint: () => paint(),
});

/* ---------- 描く ---------- */
function paint(): void {
  play.syncTrack();
  play.syncStatus();
  const u = play.progress();
  if (mode === 'one') one.paint();
  else if (mode === 'cmp') cmp.paint(u);
  else list.paint(u);
}

const pgD = new ParamGroup<'n' | 'out'>([SIZE, OUTLIER], (v, k) => {
  S.n = v.n;
  S.out = v.out;
  if (!booted || !k) return;
  apply(true);
});
const cmp = createCmpView({
  play,
  booted: () => booted,
  apply: (restart) => apply(restart),
  open: (mid, did) => {
    showOne(mid, did);
    apply(true);
    figTop();
  },
});
const list = createListView({ play, booted: () => booted, mode: () => mode });

/* ---------- 比較と一覧からの移動 ---------- */
/** 手法とデータを選び、単独の表示に切り替える */
function showOne(mid: string, did: string): void {
  S.m = mid;
  setData(did);
  if (S.d === 'draw') draw.tool = 'play';
  store('m', S.m);
  modeCh.choose('one');
}
const figTop = (): void => $('.a-fig').scrollIntoView({ block: 'start', behavior: RM.matches ? 'auto' : 'smooth' });
$('#cl-g').addEventListener('click', (e) => {
  const t = e.target as Element,
    cell = t.closest<HTMLElement>('.cl-c1'),
    row = t.closest<HTMLElement>('[data-row]'),
    col = t.closest<HTMLElement>('[data-col]');
  if (cell) showOne(cell.dataset.m as string, cell.dataset.d as string);
  else if (row) {
    S.m = row.dataset.row as string;
    store('m', S.m);
    cmp.axisCh.choose('data');
    modeCh.choose('cmp');
  } else if (col) {
    /* そのデータで一致度の高い 6 種を比較する */
    setData(col.dataset.col as string);
    if (S.d === 'draw') draw.tool = 'play';
    const scored = list.scores(S.d);
    if (scored.length) {
      S.sel = scored.slice(0, 6).map((x) => x[0]);
      store('sel', S.sel);
    }
    cmp.axisCh.choose('method');
    modeCh.choose('cmp');
  } else return;
  apply(true);
  figTop();
});

/* ---------- 選択 ---------- */
function setData(id: string): void {
  S.d = id;
  store('d', id);
}
$('#cl-ms').addEventListener('click', (e) => {
  const id = (e.target as Element).closest<HTMLElement>('[data-v]')?.dataset.v;
  if (!id) return;
  if (mode === 'cmp' && !cmp.byData()) {
    const i = S.sel.indexOf(id);
    if (i >= 0) {
      if (S.sel.length > 1) S.sel.splice(i, 1);
    } else if (S.sel.length < MAX_CMP) S.sel.push(id);
    else return;
    store('sel', S.sel);
    apply(true);
    return;
  }
  S.m = id;
  store('m', id);
  apply(true);
});
$('#cl-ds').addEventListener('click', (e) => {
  const id = (e.target as Element).closest<HTMLElement>('[data-v]')?.dataset.v;
  if (!id) return;
  if (id === 'draw') {
    /* 初めての描画は今のデータを下絵にする */
    if (!draw.x.length) {
      sketchFrom(getData(S.d === 'draw' ? 'blobs' : S.d, Math.min(S.n, 200), S.seed));
    }
    draw.tool = 'draw';
  }
  setData(id);
  apply(true);
});
const newData = (): void => {
  S.seed++;
  dataCache.clear();
  apply(true);
};
$('#cl-new').addEventListener('click', newData);
$('#cl-new2').addEventListener('click', newData);

/* ---------- 描画と切断線 ---------- */
const input = createDrawInput({
  mainCv,
  booted: () => booted,
  isDrawing,
  apply: (restart) => apply(restart),
  paint: () => paint(),
});
/* 同じ図の操作を受けるので、点を打つ方を先に付ける */
bindCutDrag({ mainCv, mode: () => mode, run: () => one.run(), isDrawing, setCut: (k) => one.setCut(k) });

/* ---------- 表示の切り替え ---------- */
const modeCh = new Choice<Mode>($('#cl-mode'), () => {
  if (booted) apply(true);
});
let mode: Mode = modeCh.value;
function syncChips(): void {
  const multi = mode === 'cmp' && !cmp.byData();
  for (const b of $$('#cl-ms [data-v]')) {
    const v = b.dataset.v as string;
    b.setAttribute('aria-pressed', String(multi ? S.sel.includes(v) : v === S.m));
  }
  for (const b of $$('#cl-ds [data-v]')) b.setAttribute('aria-pressed', String(b.dataset.v === S.d));
  $('#cl-man').textContent = multi ? `${S.sel.length} / ${MAX_CMP} 種を選択` : `${METHODS.length} 種`;
}
function title(): string {
  if (mode === 'list') return '手法 × データ';
  if (isDrawing()) return '描画';
  if (mode === 'cmp')
    return cmp.byData() ? `データを比較　${methodOf(S.m).name}` : `手法を比較　${dataOf(S.d)?.name ?? '描画'}`;
  return methodOf(S.m).name;
}
/** 今の状態に合わせて全部を組み直す */
function apply(restart: boolean): void {
  mode = modeCh.value;
  root.dataset.mode = mode;
  const drawing = isDrawing(),
    drawn = S.d === 'draw' && mode === 'one';
  root.classList.toggle('cl-drawing', drawing);
  $('#hd-fig').textContent = title();
  $('#cl-tools').hidden = !drawn;
  $('#cl-brush').hidden = !drawing;
  if (!drawing) $('#cl-ring').hidden = true;
  input.toolCh.set(draw.tool);
  $('#cl-one').hidden = mode !== 'one';
  $('#cl-cmp').hidden = mode !== 'cmp';
  $('#cl-list').hidden = mode !== 'list';
  $('#cl-axis').hidden = mode !== 'cmp';
  $('#cl-lg').hidden = mode !== 'one';
  $('#cl-samp').hidden = true;
  $('#tp').hidden = drawing;
  $('#hd-out').textContent = mode === 'cmp' ? '順位' : '計算結果';
  $('.a-out').hidden = drawing;
  $('.a-st').hidden = drawing || mode !== 'one';
  $('#cl-res').hidden = mode !== 'one';
  $('#o-rt').hidden = mode !== 'cmp';
  $('#cl-dpar').hidden = S.d === 'draw' || mode === 'list';
  syncChips();
  one.syncParams();
  one.syncLegend();
  /* 領域を描く k-means が図にあるときだけトグルを出す */
  $('#cl-reg').hidden =
    drawing || mode === 'list' || !(mode === 'cmp' && !cmp.byData() ? S.sel.includes('kmeans') : S.m === 'kmeans');
  dropQueue();
  cmp.cancel();
  list.disconnect();
  if (restart || mode !== 'one') {
    play.setPlay(false);
    play.T.ms = 0;
  }
  if (mode === 'one') {
    if (drawing) {
      play.setPlay(false);
      one.cancel();
      paint();
      return;
    }
    if (restart) one.clear();
    one.load(restart);
    return;
  }
  one.clear();
  setSay('');
  if (mode === 'cmp') cmp.build();
  else list.build();
  play.autoStart();
}

/* ---------- その他 ---------- */
/* 閉じている間は絵を描けないので、開いたときに描く */
$('#cl-how .more-h').addEventListener('click', () => {
  const run = one.run();
  if (run && mode === 'one') {
    one.syncSteps(run);
    paint();
  }
});
$('#cl-reg').addEventListener('click', () => {
  S.regions = !S.regions;
  $('#cl-reg').setAttribute('aria-pressed', String(S.regions));
  paint();
});
storeToggle($('#cl-reg'));

readColors();
const recolor = (): void => {
  readColors();
  const run = one.run();
  if (mode === 'one' && run) one.syncSteps(run);
  if (mode === 'list') list.recolor();
  paint();
};
onThemeChange(recolor);
let lastW = root.clientWidth;
new ResizeObserver(() => {
  if (!booted) return;
  list.forgetFrames();
  /* しくみの絵は幅が変わったときに描き直す */
  const w = root.clientWidth;
  if (w !== lastW) {
    lastW = w;
    const run = one.run();
    if (mode === 'one' && run && !isDrawing()) one.syncSteps(run);
  }
  paint();
}).observe(root);
/* 保存した値を戻したあと（マイクロタスク）に組み立てる */
queueMicrotask(() => {
  booted = true;
  S.regions = $('#cl-reg').getAttribute('aria-pressed') !== 'false';
  play.T.sp = Number(play.speedCh.value);
  draw.brush = Number(input.brushCh.value);
  const v = pgD.values();
  S.n = v.n;
  S.out = v.out;
  apply(true);
});
