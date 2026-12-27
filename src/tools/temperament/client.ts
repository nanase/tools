/**
 * 音律とうなりの入口: 入力（音律・和音・音色）→ 和音の音と部分音・うなり（tem.ts）→ 純正の目盛り・音の組の一覧と拡大図・
 * 全体の音の揺れ・鍵盤・調ごとの 3 度・音律の一覧、和音の音（audio.ts）。入力が変わるたびに描き直して鳴らし直し、うなりのランプとグラフの今の位置は毎フレーム動かす
 */

import { perfNow } from '@lib/num/clock';
import { fmtR } from '@lib/num/format';
import { initToolPage } from '@lib/page/tool-page';
import { Choice } from '@lib/ui/choice';
import { $, $$, setText as txt } from '@lib/ui/dom';
import { reserveHeight } from '@lib/ui/keep-height';
import { ParamGroup } from '@lib/ui/param';
import { addRow, mark } from '@lib/ui/reset';
import { forget, store } from '@lib/ui/store';
import { storedOneOf, storedString } from '@lib/ui/stored';
import { Synth } from './audio';
import { A4, AB_MS, type Key, REHIT_MS, VOL } from './params';
import {
  analyze,
  type Coin,
  chordOf,
  coins,
  firstOrder,
  intervalName,
  isMinor,
  justRatios,
  keyStats,
  NAMES,
  noteName,
  type Pair,
  pcOf,
  pure,
  type Setup,
  swell,
  TEMPERAMENTS,
  type Timbre,
  temperamentOf,
} from './tem';
import { lampOpacity, ruler, sci, sg, swellPath, zoomSvg } from './view';

initToolPage();

/* ---------- 状態 ---------- */
const S = {
  tem: 'et',
  /** 比べる音律 B（比較の間だけ使う） */
  cmp: 'mt4',
  ton: 0,
  a4: 440,
  vol: -10,
  chord: 'maj',
  root: 0,
  oct: 4,
  tb: 'organ' as Timbre,
  pt: 'concert',
  st: false,
  /** 選んだ音の組 */
  sel: 0,
  play: false,
  /** 比較の間 */
  ab: false,
};
/** 比較の間、B を鳴らしているか */
let sideB = false;
/** 鳴り始め・A と B を入れ替えた時刻・打ち直した時刻 [ms] */
let t0 = 0,
  abT = 0,
  hitT = 0;
let ready = false;
const synth = new Synth();

const curTem = (): string => (S.ab && sideB ? S.cmp : S.tem);
const setup = (tem = curTem()): Setup => ({ tem, ton: S.ton, a4: S.a4, tb: S.tb, pt: S.pt, st: S.st });
const rootMidi = (): number => 12 * (S.oct + 1) + S.root;

/* ---------- 入力 ---------- */
const g = new ParamGroup<Key>([A4, VOL], (v, k) => {
  S.a4 = v.ref;
  S.vol = v.vol;
  if (k) update();
});
S.a4 = g.get('ref');
S.vol = g.get('vol');

const choice = <V extends string>(id: string, fn: (v: V) => void): Choice<V> => {
  const c = new Choice<V>($(id), (v) => {
    fn(v);
    update();
  });
  fn(c.value);
  return c;
};
/* 音律は行ではないので、パネルの「↺ n」にだけ数える。B は比較の間だけ数える */
const temC = choice<string>('#p-tem', (v) => {
    S.tem = v;
  }),
  cmpC = choice<string>('#p-cmp', (v) => {
    S.cmp = v;
  });
addRow(temC.root, temC);
addRow(cmpC.root, { isMod: () => S.ab && cmpC.isMod(), reset: () => cmpC.reset() });
choice<string>('#p-ton', (v) => {
  S.ton = Number(v);
});
const chordC = choice<string>('#p-chord', (v) => {
  S.chord = v;
  S.sel = 0;
});
addRow(chordC.root, chordC);
choice<Timbre>('#p-tb', (v) => {
  S.tb = v;
});
choice<string>('#p-pt', (v) => {
  S.pt = v;
});
choice<string>('#p-st', (v) => {
  S.st = v === '1';
});

/* 根音: 鍵盤と調ごとの 3 度で選ぶ。保存のキーは、前に選択肢の行だったときと同じ */
const ROOT_K = 'c:p-root',
  OCT_K = 'c:p-oct';
{
  const r = storedString(ROOT_K),
    o = storedOneOf(OCT_K, ['3', '4', '5']);
  if (r !== undefined && Number(r) >= 0 && Number(r) < 12) S.root = Number(r);
  if (o !== undefined) S.oct = Number(o);
}
function setRoot(p: number, oct = S.oct): void {
  S.root = p;
  S.oct = oct;
  if (p) store(ROOT_K, String(p));
  else forget(ROOT_K);
  if (oct !== 4) store(OCT_K, String(oct));
  else forget(OCT_K);
  update();
}

/* 鳴らす・比較 */
const playBtn = $('#playBtn');
function setPlay(on: boolean): void {
  S.play = on;
  if (on) {
    sideB = false;
    abT = perfNow();
  }
  update();
}
playBtn.addEventListener('click', () => setPlay(!S.play));
/** 比較: B を選べるようにし、A と B を交互に鳴らす */
function setCompare(on: boolean): void {
  S.ab = on;
  sideB = false;
  abT = perfNow();
  $('.tgrid').classList.toggle('tem-cmp', on);
  mark();
  if (on) S.play = true;
  update();
}
new Choice<'one' | 'cmp'>($('#p-mode'), (v) => setCompare(v === 'cmp'));

/* 鍵盤: 押した鍵を根音にして鳴らす（オクターブは 3〜5 に収める） */
$('#kb').addEventListener('click', (e) => {
  const b = (e.target as Element).closest<HTMLElement>('button[data-m]');
  if (!b) return;
  const m = Number(b.dataset.m);
  setRoot(pcOf(m), Math.max(3, Math.min(5, Math.floor(m / 12) - 1)));
  if (!S.play) setPlay(true);
});
/* 調ごとの 3 度: 押した調の主和音を鳴らす */
$('#k12').addEventListener('click', (e) => {
  const b = (e.target as Element).closest<HTMLElement>('button[data-p]');
  if (!b) return;
  setRoot(Number(b.dataset.p));
  if (!S.play) setPlay(true);
});
/* 音の組を選ぶ */
$('#prs-b').addEventListener('click', (e) => {
  const b = (e.target as Element).closest<HTMLElement>('button[data-i]');
  if (!b) return;
  S.sel = Number(b.dataset.i);
  draw();
  /* 行を作り直したので、フォーカスを選んだ行へ戻す */
  $$<HTMLElement>('#prs-b button')[S.sel]?.focus();
});

/* ---------- 描画 ---------- */
let pairs: Pair[] = [],
  cs: Coin[] = [];
const swells = new Map<string, number[]>();
const kbKeys = $$<HTMLButtonElement>('#kb button[data-m]'),
  k12 = $$<HTMLButtonElement>('#k12 button[data-p]');

/** 入力が変わった: 描き直し、鳴っていれば鳴らし直す */
function update(): void {
  if (!ready) return;
  draw();
  sound();
}

function sound(): void {
  if (!S.play) {
    synth.stop();
    return;
  }
  const r = analyze(setup(), rootMidi(), chordOf(S.chord).iv);
  t0 = synth.start(r.notes, S.tb, S.vol);
  hitT = perfNow();
}

/** うなりの速さ [回/秒]（一致する部分音を持たない組は —） */
const beatT = (p: Pair): string => (p.c ? Math.abs(p.b).toFixed(2) : '—');

/** 選んだ組の拡大図・うなりの速さ・一致する部分音の周波数。k は組の色のクラス */
function detail(p: Pair, k: string): string {
  const lo = noteName(p.lo.m),
    hi = noteName(p.hi.m),
    head = `<p class="tem-dh"><b>${intervalName(p.d)}</b> ${lo}–${hi}</p>`;
  if (!p.c) return `${head}<p class="tem-no">一致する部分音がありません。</p>`;
  return (
    `<div class="tem-dr">${head}<p class="tem-db"><b>${beatT(p)}</b> 回/秒${firstOrder(p) ? '' : '・2 次'}</p></div>` +
    zoomSvg(p, lo, hi, k) +
    `<dl><div><dt>${hi} の第 ${p.c[1]} 部分音</dt><dd>${p.fh.toFixed(1)} Hz</dd></div>` +
    `<div><dt>${lo} の第 ${p.c[0]} 部分音</dt><dd>${p.fl.toFixed(1)} Hz</dd></div></dl>`
  );
}

function draw(): void {
  const s = setup(),
    ch = chordOf(S.chord),
    r = analyze(s, rootMidi(), ch.iv),
    minor = isMinor(S.chord),
    t3 = minor ? '短 3 度' : '長 3 度',
    tn = temperamentOf(curTem()).name;
  pairs = r.pairs;
  cs = coins(r);
  if (S.sel >= pairs.length) S.sel = 0;

  /* 図の上の表示 */
  txt($('#s-ch'), `${noteName(rootMidi())} の${ch.name}`);
  playBtn.setAttribute('aria-pressed', String(S.play));
  txt($('#s-a'), temperamentOf(S.tem).name);
  txt($('#ab-a'), temperamentOf(S.tem).name);
  txt($('#ab-b'), temperamentOf(S.cmp).name);
  $('#tem-ab').dataset.on = S.play ? (sideB ? 'b' : 'a') : '';
  $('#p-tem').setAttribute('aria-label', S.ab ? '音律 A' : '音律');

  /* 純正の目盛り。一致する部分音を持つ組が 3 つまでなら組ごとに色、4 つ以上なら選んだ組だけ */
  const ratios = justRatios(ch.iv),
    withC = pairs.flatMap((p, i) => (p.c ? [i] : [])),
    cls = (i: number) => (withC.length <= 3 ? `k${withC.indexOf(i)}` : i === S.sel ? 'k0' : ''),
    lampCls = (p: Pair, i: number) => `lamp ${cls(i) || 'g'}${p.c && !pure(p) ? '' : ' still'}`;
  txt($('#s-rt'), `純正な比 ${ratios.join(' : ')}`);
  $('#lad-g').innerHTML = ruler(r.notes, cs, ratios, cls);
  $('#lad').setAttribute(
    'aria-label',
    `${noteName(rootMidi())} の${ch.name}（${tn}）の部分音を、純正 ${ratios.join(' : ')} の目盛りに並べた図と、同じ目盛りに来る部分音のうなり`,
  );
  $('#lg-e').style.visibility = cs.some((c) => !firstOrder(c)) ? '' : 'hidden';

  /* 音の組: 一覧と、選んだ組の拡大図 */
  $('#prs-b').innerHTML = pairs
    .map((p, i) => {
      const dir = !p.c ? '協和しない' : pure(p) ? '純正' : p.ct > 0 ? '広い' : '狭い';
      return (
        `<button type="button" class="r${i === S.sel ? ' on' : ''}${p.c ? '' : ' na'}" data-i="${i}" aria-pressed="${i === S.sel}">` +
        `<span class="lc"><i class="${lampCls(p, i)}" data-i="${i}" aria-hidden="true"></i></span>` +
        `<span class="tem-iv"><b>${intervalName(p.d)}</b> ${noteName(p.lo.m)}–${noteName(p.hi.m)}</span>` +
        `<span>${p.c ? `${sg(p.ct)} <small>${dir}</small>` : `<small>${dir}</small>`}</span>` +
        `<span class="bt">${beatT(p)}</span></button>`
      );
    })
    .join('');
  $('#tem-dt').innerHTML = detail(pairs[S.sel], cls(S.sel) || 'k0');

  /* 鍵盤 */
  const inCh = new Set(r.notes.map((n) => n.m)),
    rm = rootMidi();
  for (const b of kbKeys) {
    const m = Number(b.dataset.m);
    b.classList.toggle('on', inCh.has(m));
    b.classList.toggle('rt', m === rm);
    txt($('.dv', b), sg(r.dev[pcOf(m)]));
    b.setAttribute('aria-label', `${noteName(m)}（平均律から ${sg(r.dev[pcOf(m)])} セント）`);
    b.setAttribute('aria-pressed', String(m === rm));
  }

  /* 調ごとの 3 度 */
  const ks = keyStats(s, S.oct, minor);
  txt($('#k12-l'), `調ごとの${t3} [セント]`);
  for (const b of k12) {
    const p = Number(b.dataset.p),
      k = ks[p];
    b.setAttribute('aria-pressed', String(p === S.root));
    txt($('b', b), minor ? NAMES[p].toLowerCase() : NAMES[p]);
    txt($('.v', b), sg(k.t3));
    (b.querySelector('.bx i') as HTMLElement).style.height =
      `${Math.max(2, Math.min(100, (Math.abs(k.t3) / 42) * 100)).toFixed(1)}%`;
  }

  /* 音律の一覧: 今の根音の 3 度と 5 度の、純正からのずれ */
  const third = (S.root + (minor ? 3 : 4)) % 12,
    fifth = (S.root + 7) % 12;
  txt($('#tt-3'), `${NAMES[S.root]}–${NAMES[third]}`);
  txt($('#tt-5'), `${NAMES[S.root]}–${NAMES[fifth]}`);
  for (const t of TEMPERAMENTS) {
    const k = keyStats({ ...s, tem: t.v }, S.oct, minor)[S.root];
    for (const [sel, v] of [
      [`.tem-v3[data-t="${t.v}"]`, k.t3],
      [`.tem-v5[data-t="${t.v}"]`, k.p5],
    ] as const) {
      const el = $(sel);
      txt($('span', el), sg(v));
      (el.querySelector('i') as HTMLElement).style.width = `${Math.min(100, Math.abs(v) * 4).toFixed(0)}%`;
    }
  }

  /* 全体の音の揺れ（計算が重いので、同じ音の組み合わせは覚えておく） */
  const sk = `${S.tb}|${r.notes.map((n) => n.parts.map((q) => q.f.toFixed(4)).join(',')).join('/')}`;
  let sv = swells.get(sk);
  if (!sv) {
    sv = S.tb === 'piano' ? swell(r.notes, ratios, S.tb, 2, 600, 0.03) : swell(r.notes, ratios, S.tb, 2, 300);
    if (swells.size > 8) swells.clear();
    swells.set(sk, sv);
  }
  const sw = swellPath(sv, 300, 64);
  $('#env-p').setAttribute('d', sw.d);
  txt($('#env-hi'), sw.hi.toFixed(1));
  txt($('#env-lo'), sw.lo.toFixed(1));
  $('#nts-b').innerHTML = r.notes
    .map(
      (n) =>
        `<div class="r" role="row"><span role="cell">${noteName(n.m)}</span><span role="cell">${fmtR(n.f, 'Hz', 5)}</span>` +
        `<span role="cell">${sg(n.dev)}</span><span role="cell">${sci(n.B)}</span></div>`,
    )
    .join('');

  /* ピアノだけの行 */
  for (const el of $$('.pno')) el.hidden = S.tb !== 'piano';

  frame(perfNow());
}

/** 毎フレーム: ランプとグラフの今の位置 */
function frame(now: number): void {
  const T = Math.max(0, S.play ? (now - t0) / 1000 : 0);
  for (const el of $$<HTMLElement>('[data-i].lamp')) {
    const p = pairs[Number(el.dataset.i)];
    if (p) el.style.opacity = lampOpacity(p.c ? p : null, T, S.play).toFixed(3);
  }
  for (const el of $$<SVGElement>('#lad-g .lmp')) {
    const c = cs[Number(el.dataset.c)];
    if (c) el.style.opacity = lampOpacity(c, T, S.play).toFixed(3);
  }
  const x = S.play ? (300 * ((T % 2) / 2)).toFixed(1) : '-10';
  $('#env-now').setAttribute('d', `M${x} 0V64`);
}

function loop(now: number): void {
  requestAnimationFrame(loop);
  if (!S.play) return;
  if (S.ab && now - abT > AB_MS) {
    abT = now;
    sideB = !sideB;
    update();
    return;
  }
  if (S.tb === 'piano' && now - hitT > REHIT_MS) sound();
  frame(now);
}

/* 選択肢・入力に戻した保存の値は生成の直後（マイクロタスク）に届くので、そのあとで描く */
queueMicrotask(() => {
  ready = true;
  draw();
  holdHeights();
  requestAnimationFrame(loop);
});

/** 和音を変えても下のパネルを動かさないよう、いちばん高い内容（音の組 6 つ・音 4 つ・拡大図）の高さを取っておく */
function holdHeights(): void {
  const rows = (el: HTMLElement, n: number) => (el.firstElementChild?.outerHTML ?? '').repeat(n);
  for (const [id, n] of [
    ['#prs-b', 6],
    ['#nts-b', 4],
  ] as const)
    reserveHeight($(id), [rows($(id), n)], { html: true });
  const r = analyze({ ...setup('et'), tb: 'organ' }, rootMidi(), chordOf('maj').iv);
  reserveHeight($('#tem-dt'), [detail(r.pairs[0], 'k0')], { html: true });
}
