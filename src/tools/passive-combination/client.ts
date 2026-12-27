/** 受動素子の組み合わせのページのエントリポイント: 入力 → 探索（Worker）→ 結果・回路・候補・代入式 */

import { perfNow } from '@lib/num/clock';
import { eList, inSeries, type Series, same } from '@lib/num/eseries';
import { fmt, fmtR, parts, ro } from '@lib/num/format';
import { parse } from '@lib/num/parse';
import { initToolPage } from '@lib/page/tool-page';
import { Choice } from '@lib/ui/choice';
import { $, esc, writeHtml as html, setText, writeText as txt } from '@lib/ui/dom';
import { reserveHeight } from '@lib/ui/keep-height';
import { ParamGroup } from '@lib/ui/param';
import { addRow, mark } from '@lib/ui/reset';
import { store, stored } from '@lib/ui/store';
import { BOX_H, BOX_W, circuitSvg } from './circuit';
import { type Cand, errTxt, type TyState, usable } from './model';
import { K, type N, NS, NUM_KEYS, type NumKey, numDef, numPatch, STOPS, TY, TYPES, type Ty } from './params';
import {
  apply,
  begin,
  busy,
  choose,
  halt,
  LATE,
  late,
  type Res,
  type Results,
  type Run,
  type St,
  settling,
} from './results';
import type { FromWorker, ToWorker } from './worker';

initToolPage();

/* ---------- 入力の状態（種類ごとに持つ）。ブラウザに保存し、開き直したときに戻す ---------- */
const ST: Record<Ty, TyState> = {
  R: { ...TY.R.v, ex: [] },
  C: { ...TY.C.v, ex: [] },
  L: { ...TY.L.v, ex: [] },
};
{
  const sv = stored('st') as Partial<Record<Ty, Partial<TyState>>> | undefined;
  const ok = (x: unknown, t: Ty): x is number => typeof x === 'number' && x >= TY[t].lo && x <= TY[t].hi;
  for (const t of ['R', 'C', 'L'] as const) {
    const s = sv?.[t];
    if (!s || !ok(s.t, t) || !ok(s.min, t) || !ok(s.max, t) || s.min > s.max) continue;
    ST[t] = { t: s.t, min: s.min, max: s.max, ex: Array.isArray(s.ex) ? s.ex.filter((x) => ok(x, t)) : [] };
  }
}
let ty: Ty = 'R',
  es: Series = 12,
  stopI = 2,
  nSel: N = 3;

/* ---------- 数値の行: 目標・最小・最大 ---------- */
/* 値は種類ごとの状態（ST）として保存するので、行ごとには保存しない */
const g = new ParamGroup<NumKey>(
  NUM_KEYS.map((k) => numDef(k, 'R')),
  (v, k) => {
    if (!k) return;
    Object.assign(ST[ty], v);
    renderEs();
    schedule();
  },
  null,
  { save: false },
);
/* 項目名は素子の種類で変わる（求める抵抗値・求めるインダクタンスなど）。いちばん高くなる名前の分の高さを取っておく */
for (const k of NUM_KEYS)
  reserveHeight(
    $(`#n-${k}`),
    TYPES.map((t) => {
      const d = numDef(k, t);
      return `<span class="sr">${esc(d.nm)} </span>${esc(d.name)}`;
    }),
    { html: true },
  );
g.on('min', (v) => {
  if (v > g.get('max')) {
    g.set('max', v, { silent: true });
    g.note('max', '最小値に合わせました');
  }
});
g.on('max', (v) => {
  if (v < g.get('min')) {
    g.set('min', v, { silent: true });
    g.note('min', '最大値に合わせました');
  }
});

/* ---------- E 系列 ---------- */
const esRow = new Choice($('#p-es'), (v) => {
  es = Number(v) as Series;
  renderEs();
  schedule();
});
function renderEs(): void {
  const s = ST[ty],
    u = TY[ty].u,
    n = usable(es, s).length,
    x = eList(es, s.min, s.max).length - n,
    range = `${fmt(s.min, u)} – ${fmt(s.max, u)}`;
  esRow.note(
    n ? `${range} の E${es}: ${n} 個${x ? `（${x} 個を除く）` : ''}` : `${range} に使える E${es} の値がありません`,
    n ? '' : 'er',
  );
}

/* ---------- 除外する値 ---------- */
const exRow = $('#p-ex'),
  exIn = $<HTMLInputElement>('#in-ex'),
  exMsg = $('#m-ex'),
  exChips = $('#exChips'),
  exAdd = $('#exAdd');
const XMARK = '<svg viewBox="0 0 9 9" aria-hidden="true"><path d="M1 1L8 8M8 1L1 8"/></svg>';
function exSet(cls: '' | 'pv' | 'er', t: string): void {
  exMsg.className = `msg${cls ? ` ${cls}` : ''}`;
  exMsg.textContent = t;
}
function renderEx(): void {
  const T = TY[ty],
    L = ST[ty].ex;
  $('.c-sym', exRow).innerHTML = `<i>${T.s}</i><sub>ex</sub>`;
  $('.nm', exRow).textContent = `使わない${T.q}`;
  $('#u-ex').textContent = T.u;
  exIn.placeholder = T.ph;
  exChips.innerHTML =
    L.map(
      (v) =>
        `<button type="button" class="chip xc" data-v="${v}" aria-label="${esc(fmt(v, T.u))} の除外を解除">${esc(fmt(v, T.u, 3))}${XMARK}</button>`,
    ).join('') + (L.length > 1 ? '<button type="button" class="chip clr" data-all="1">すべて解除</button>' : '');
  exRow.dataset.sum = L.length ? `${L.length} 個` : 'なし';
  mark();
}
/* 既定値は除外なし。行末の ↺ ですべて外す */
addRow(exRow, {
  isMod: () => ST[ty].ex.length > 0,
  reset: () => {
    ST[ty].ex = [];
    exSet('', '');
    renderEx();
    renderEs();
    schedule();
  },
});
function addEx(onBlur: boolean): void {
  const raw = exIn.value.trim(),
    T = TY[ty],
    s = ST[ty];
  exRow.classList.remove('dirty', 'bad');
  exIn.removeAttribute('aria-invalid');
  if (!raw) {
    exSet('', '');
    return;
  }
  const v = parse(raw, T.u);
  if (!(v > 0)) {
    if (!onBlur) {
      exRow.classList.add('bad');
      exIn.setAttribute('aria-invalid', 'true');
    }
    exSet('er', '正の数値を入力してください（例: 1k・4k7・100n）。');
    return;
  }
  exIn.value = '';
  if (s.ex.some((x) => same(x, v))) {
    exSet('', `${fmt(v, T.u)} はすでに除外しています`);
    return;
  }
  s.ex.push(v);
  s.ex.sort((a, b) => a - b);
  exSet('', inSeries(192, v) || inSeries(es, v) ? '' : `${fmt(v, T.u)} は E 系列にない値です`);
  renderEx();
  renderEs();
  schedule();
}
exIn.addEventListener('input', () => {
  exRow.classList.add('dirty');
  exRow.classList.remove('bad');
  const t = exIn.value.trim(),
    v = parse(t, TY[ty].u);
  if (!t) {
    exRow.classList.remove('dirty');
    exSet('', '');
  } else exSet(v > 0 ? 'pv' : '', v > 0 ? `→ ${fmt(v, TY[ty].u, 6)}（Enter で追加）` : '…');
});
exIn.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    addEx(false);
  } else if (e.key === 'Escape' && exIn.value) {
    e.preventDefault();
    exIn.value = '';
    exRow.classList.remove('dirty', 'bad');
    exSet('', '');
  }
});
exIn.addEventListener('blur', (e) => {
  if (e.relatedTarget !== exAdd && exIn.value.trim()) addEx(true);
});
exAdd.addEventListener('click', () => {
  addEx(false);
  exIn.focus();
});
exChips.addEventListener('click', (e) => {
  const b = (e.target as Element).closest<HTMLElement>('button');
  if (!b) return;
  const s = ST[ty];
  if (b.dataset.all) {
    s.ex = [];
    exSet('', '');
  } else {
    const v = Number(b.dataset.v);
    s.ex = s.ex.filter((x) => !same(x, v));
    exSet('', `${fmt(v, TY[ty].u)} の除外を解除しました`);
  }
  renderEx();
  renderEs();
  schedule();
  (exChips.querySelector<HTMLElement>('button') ?? exIn).focus();
});

/* ---------- 探索を終える誤差 ---------- */
new Choice($('#p-stop'), (v) => {
  stopI = Number(v);
  schedule();
});

/* ---------- 素子の種類 ---------- */
function applyType(): void {
  for (const k of NUM_KEYS) {
    g.update(k, numPatch(k, ty));
    g.set(k, ST[ty][k], { silent: true });
  }
  renderEx();
  exIn.value = '';
  exRow.classList.remove('dirty', 'bad');
  exSet('', '');
  renderEs();
}
new Choice($('#ctype'), (v) => {
  ty = v as Ty;
  applyType();
  run();
});

/* ---------- 探索（Web Worker） ---------- */
let RES: Results | null = null;
/** 今の探索の種類と目標。出している候補の条件は、候補の側（Res の run）にある */
let RUN: Run = { ty, t: ST[ty].t };
let W: Worker | null = null,
  runT: ReturnType<typeof setTimeout> | undefined,
  lateT: ReturnType<typeof setTimeout> | undefined;

/** 入力が続けて変わるときは 0.25 秒待ってから探索する */
/** 入力が変わったら保存して、少し待って探し直す */
function schedule(): void {
  store('st', ST);
  clearTimeout(runT);
  runT = setTimeout(run, 250);
}
function stopWorker(): void {
  W?.terminate();
  W = null;
}
function run(): void {
  clearTimeout(runT);
  runT = undefined;
  stopWorker();
  const s = ST[ty],
    vals = usable(es, s);
  const rq: Run = { ty, t: s.t };
  RUN = rq;
  const rs = begin(RES, rq, vals.length > 0, perfNow());
  RES = rs;
  if (vals.length) {
    try {
      const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
      W = w;
      /* 前の探索のメッセージが遅れて届いても使わない */
      w.onmessage = (e: MessageEvent<FromWorker>) => {
        if (w === W) onMsg(rs, e.data, rq);
      };
      w.onerror = (e) => {
        e.preventDefault();
        if (w === W) onMsg(rs, { k: 'x', msg: e.message }, rq);
      };
      const msg: ToWorker = { t: s.t, v: vals, stop: STOPS[stopI][0], ns: NS, K };
      w.postMessage(msg);
    } catch {
      halt(rs, 'err', rq);
    }
  }
  /* 候補が届かないままでも、前の結果だと知らせる。続けて始めたときも、最初に古くなった時刻から数える */
  const now = perfNow(),
    first = Math.min(...NS.map((n) => rs[n].old ?? Infinity));
  clearTimeout(lateT);
  if (first < Infinity) lateT = setTimeout(paint, Math.max(0, first + LATE - now) + 20);
  paint();
}
function abort(): void {
  /* 描き直す前に探索が終わっていたら、することはない。待っている探索も残す */
  if (!RES || !busy(RES)) return;
  stopWorker();
  if (runT !== undefined) {
    /* 入力を変えた後に待っている探索も中止する。届いていた候補は変える前の条件のものなので、残さない */
    clearTimeout(runT);
    runT = undefined;
    RUN = { ty, t: ST[ty].t };
    RES = begin(null, RUN, true, perfNow());
  }
  halt(RES, 'abort', RUN);
  paint();
}
function onMsg(rs: Results, d: FromWorker, rq: Run): void {
  apply(rs, d, rq);
  if (d.k === 'x' || (d.k === 'e' && d.n === NS[NS.length - 1])) stopWorker();
  paint();
}

/* ---------- 表示 ---------- */
const ST_TXT: Record<Exclude<St, 'run'>, string> = {
  wait: '待機中',
  none: '使える値がありません',
  reach: '誤差の条件を満たしたため終了',
  all: '全探索が完了',
  abort: '中止しました',
  err: 'エラーで中止しました',
};
const stTxt = (r: Res) => (r.st === 'run' ? `探索中 ${(r.p * 100).toFixed(1)} %` : ST_TXT[r.st]);
/** MathML の量。合成値（keep）は末尾の 0 を残す */
const qty = (v: number, u: string, sig = 6, keep = false) => {
  const [n, x] = parts(v, u, sig, keep);
  return `<mn>${n}</mn><mspace width="0.17em"/><mi mathvariant="normal">${x}</mi>`;
};
const runBtn = $('#runBtn');

let paintRaf = 0;
function paint(): void {
  if (!paintRaf) paintRaf = requestAnimationFrame(render);
}
/** いま #cmbw に出している図と、出している本数・候補・候補の探索 */
let figShown = '',
  listShown: Cand[] = [],
  nShown: N | null = null,
  listRun: Run | null = null;
function render(): void {
  paintRaf = 0;
  if (!RES) return;
  const r = RES[nSel],
    rs = RES,
    now = perfNow(),
    old = late(r, now),
    c = r.list[r.sel],
    T = TY[r.run.ty],
    u = T.u;
  txt('#o-vl', `${T.syn}（${nSel} 本）`);
  html('#o-v', c ? ro(c.v, u, 6) : '—');
  html(
    '#o-e',
    c
      ? esc(errTxt(c.e)).replace(/ %$/, '<span class="u">%</span>') +
          (Math.abs(c.e) < 1e-12 ? '<span class="m-q">誤差なし</span>' : '')
      : '—',
  );
  html('#o-k', c ? `${c.k}<span class="u">種</span>` : '—');
  txt('#o-x', c ? c.x : '—');
  /* 候補がすぐ届く探索では、状態の文も中止のボタンも変えない。
     「もう一度探索」を押したときと、本数を切り替えたときは、すぐに変える */
  const hidden = runBtn.style.visibility === 'hidden';
  if (!settling(r, now) || nShown !== nSel || (!hidden && runBtn.dataset.a === 'run')) setText('#o-s', stTxt(r));
  nShown = nSel;
  const anyRun = busy(rs),
    anyAbort = NS.some((n) => rs[n].st === 'abort' || rs[n].st === 'err');
  if (!(anyRun && hidden && NS.some((n) => settling(rs[n], now)))) {
    /* 出ても消えても探索の行の高さが変わらないよう、場所は残す */
    runBtn.style.visibility = anyRun || anyAbort ? '' : 'hidden';
    runBtn.textContent = anyRun ? '中止' : 'もう一度探索';
    runBtn.dataset.a = anyRun ? 'stop' : 'run';
  }
  /* 前の結果を出したまま探索が長引いたら、薄くして知らせる */
  for (const s of ['.a-out', '.a-sch', '#subst']) $(s).toggleAttribute('data-old', old);
  setText('#o-old', old ? '探索しています。前の条件の結果を表示しています。' : '');
  /* 候補 */
  txt('#cmb-aux', old ? '前の条件の結果' : c ? `${r.sel + 1} 番目の候補` : '');
  html(
    '#clist',
    r.list.length
      ? '<div class="cr cr-h" aria-hidden="true"><span class="v">合成値</span><span class="e">誤差</span><span class="x">組み合わせ</span><span class="k">種類</span></div>' +
          r.list
            .map(
              (c, i) =>
                `<button type="button" class="cr${i ? '' : ' best'}" data-i="${i}" aria-pressed="${i === r.sel}" aria-label="${esc(`${fmtR(c.v, u, 6)}、誤差 ${errTxt(c.e)}、${c.x}、${c.k} 種類`)}"><span class="v">${esc(fmtR(c.v, u, 6))}</span><span class="e">${esc(errTxt(c.e))}</span><span class="x">${esc(c.x)}</span><span class="k">${c.k} 種</span></button>`,
            )
            .join('')
      : `<p class="empty-c">${r.st === 'run' || r.st === 'wait' ? '探索しています…' : r.st === 'none' ? '使える値がありません。範囲か E 系列を変えてください。' : 'まだ候補がありません。'}</p>`,
  );
  /* 別の探索の候補に替わったら、選んだ候補が見えるよう先頭へ戻す */
  if (listRun !== r.run) $('#clist').scrollTop = 0;
  listRun = r.run;
  listShown = r.list;
  /* 回路がないときも、回路図と同じ縦横比の領域を確保しておく */
  const fig = c
    ? circuitSvg(c, r.run.ty)
    : `<p class="empty-c" style="aspect-ratio:${BOX_W} / ${BOX_H}">組み合わせが見つかると、ここに回路を表示します。</p>`;
  /* 探索の途中経過のたびに呼ばれる。図の要素が多いので、同じ図は書き直さない */
  if (fig !== figShown) {
    html('#cmbw', fig);
    figShown = fig;
  }
  /* 代入した式 */
  const X = `<msub><mi>${T.s}</mi><mi mathvariant="normal">T</mi></msub>`,
    t = r.run.t;
  html(
    '#subst',
    c
      ? `<math display="block"><mi>${T.s}</mi><mo>=</mo><mtext>${esc(c.x)}</mtext><mo>&#x2248;</mo>${qty(c.v, u, 6, true)}</math>` +
          `<math display="block"><mi>ε</mi><mo>=</mo><mfrac><mrow>${qty(c.v, u, 6, true)}<mo>&#x2212;</mo>${qty(t, u)}</mrow><mrow>${qty(t, u)}</mrow></mfrac><mo>&#xD7;</mo><mn>100</mn><mspace width="0.2em"/><mi mathvariant="normal">%</mi><mo>&#x2248;</mo><mn>${esc(errTxt(c.e).replace(/ %$/, ''))}</mn><mspace width="0.2em"/><mi mathvariant="normal">%</mi></math>` +
          `<math display="block"><mphantom><mi>ε</mi></mphantom><mspace width="0.2em"/><mtext>（</mtext>${X}<mo>=</mo>${qty(t, u)}<mtext>、組み合わせの + は直列、∥ は並列）</mtext></math>`
      : '<math display="block"><mtext>候補が見つかると、ここに値を代入した式を表示します。</mtext></math>',
  );
}

new Choice($('#nsel'), (v) => {
  nSel = Number(v) as N;
  paint();
});
$('#clist').addEventListener('click', (e) => {
  const b = (e.target as Element).closest<HTMLElement>('button.cr');
  if (!b) return;
  if (!RES) return;
  choose(RES[nSel], listShown[Number(b.dataset.i)]);
  render();
  $('#clist').querySelector<HTMLElement>(`button[data-i="${RES[nSel].sel}"]`)?.focus();
});
runBtn.addEventListener('click', () => {
  if (runBtn.dataset.a === 'stop') abort();
  else run();
});

/* ---------- 初期化（保存した値を行に出す。種類を保存していれば Choice が後で切り替える） ---------- */
applyType();
run();
