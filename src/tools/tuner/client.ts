/**
 * チューナーの入口: 入力（マイク・ファイル・テスト信号）→ 高域通過・出だし → 音高の推定と追跡（tracker.ts）→
 * 針のメータ、測定値、弦の並び、測定。12 音のストロボは推定を待たず、入力をそのまま段ごとに復調する（view.ts の Strobe）。
 * 推定と描画は毎フレーム（推定が重い端末では間引く）
 */

import { NB } from '@lib/audio-input/capture';
import { initInput } from '@lib/audio-input/input';
import { perfNow } from '@lib/num/clock';
import { fmtR } from '@lib/num/format';
import { initToolPage } from '@lib/page/tool-page';
import { oscTrace } from '@lib/plot/osc-trace';
import { Choice } from '@lib/ui/choice';
import { $, $$, esc, setText as txt } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { reserveHeight } from '@lib/ui/keep-height';
import { ParamGroup } from '@lib/ui/param';
import {
  hzOf,
  INSTRUMENTS,
  type Instrument,
  instrumentOf,
  type NameOpts,
  type Naming,
  noteLabel,
  noteText,
} from './notes';
import {
  deviations,
  type Key,
  REF,
  RESP,
  type Resp,
  type Spd,
  TEMPERAMENTS,
  TONICS,
  TRANSPOSE,
  type View,
} from './params';
import { estimate, HighPass, OneEuro, Onset, type Reading, Tracker } from './tracker';
import { meterTicks, needleX, Strobe, stripes, zoneSpan } from './view';

initToolPage();
const { a, tick: inTick } = initInput();

const cls = (el: Element, c: string) => {
  if (el.getAttribute('class') !== c) el.setAttribute('class', c);
};
const attr = (el: Element, k: string, v: string) => {
  if (el.getAttribute(k) !== v) el.setAttribute(k, v);
};
/** 符号つき（0 は符号なし）。マイナスは U+2212 */
const sg = (v: number, d = 1) => {
  const s = Math.abs(v).toFixed(d);
  return Number(s) === 0 ? s : (v < 0 ? '−' : '+') + s;
};
/** 周波数: 有効数字 5 桁、末尾の 0 を残す（110.00 Hz） */
const hz = (f: number) => fmtR(f, 'Hz', 5);

/* ---------- 状態 ---------- */
const S = {
  view: 'meter' as View,
  spd: 'hz' as Spd,
  scale: 50,
  tol: 2,
  resp: 'std' as Resp,
  inst: 'chr',
  tun: {} as Record<string, string>,
  /** 固定した弦（−1 は自動） */
  str: -1,
  ref: 440,
  nm: 'en' as Naming,
  c3: false,
  flat: false,
  tem: 'et',
  ton: 0,
  tr: 0,
};
const nameOpts = (): NameOpts => ({ nm: S.nm, flat: S.flat, c3: S.c3 });

const tracker = new Tracker({ a4: 440, strs: null, fix: -1, dev: null, minClarity: 0.9 });
/** 弦の音番号（楽器を選んでいるとき） */
function strs(): readonly number[] | null {
  const i = instrumentOf(S.inst);
  if (!i) return null;
  return (i.tunings.find((t) => t.v === S.tun[i.v]) ?? i.tunings[0]).notes;
}
/** 探す周波数の範囲: クロマチックは A0 の少し下から、楽器は最も低い弦の半オクターブ下から最も高い弦の 1 オクターブ上まで */
function range(): [number, number] {
  const st = strs();
  if (!st) return [26, 4400];
  return [hzOf(Math.min(...st), S.ref) * 2 ** (-6 / 12), hzOf(Math.max(...st), S.ref) * 2.2];
}
/** 追跡の条件を今の設定に合わせ、追っている音を捨てる */
function retarget(): void {
  tracker.o = { ...tracker.o, a4: S.ref, strs: strs(), fix: S.str, dev: deviations(S.tem, S.ton) };
  tracker.reset(true);
  rd = null;
  shown = null;
  tuneStrobe();
}

/* ---------- 入力の行と選択肢 ---------- */
const g = new ParamGroup<Key>([REF], (v, k) => {
  if (!k) return;
  S.ref = v.ref;
  retarget();
  strList();
  sync();
});
S.ref = g.get('ref');

const fig = $('.a-fig');
new Choice<View>($('#p-view'), (v) => {
  S.view = v;
  sync();
});
new Choice<Spd>($('#p-spd'), (v) => {
  S.spd = v;
  tuneStrobe();
  sync();
});
new Choice<string>($('#p-scale'), (v) => {
  S.scale = Number(v);
  meter();
});
new Choice<string>($('#p-tol'), (v) => {
  S.tol = Number(v);
  meter();
  sync();
});
new Choice<Resp>($('#p-resp'), (v) => {
  S.resp = v;
});
/* 楽器と調弦。調弦の行は楽器ごとに 1 行あり、選んだ楽器の行だけを出す */
const tunRows = $$('.tunr');
for (const row of tunRows) {
  const v = row.id.replace('p-tun-', '');
  const c = new Choice<string>(row, (t) => {
    S.tun[v] = t;
    S.str = -1;
    sv = {};
    retarget();
    strings();
    sync();
  });
  S.tun[v] = c.value;
}
new Choice<string>($('#p-inst'), (v) => {
  S.inst = v;
  S.str = -1;
  sv = {};
  retarget();
  strings();
  sync();
});
const nmC = new Choice<Naming>($('#p-nm'), (v) => {
  S.nm = v;
  names();
});
const ocC = new Choice<string>($('#p-oc'), (v) => {
  S.c3 = v === '3';
  names();
});
new Choice<string>($('#p-acc'), (v) => {
  S.flat = v === 'f';
  names();
});
const tonC = new Choice<string>($('#p-ton'), (v) => {
  S.ton = Number(v);
  retarget();
  strList();
  sync();
});
new Choice<string>($('#p-tem'), (v) => {
  S.tem = v;
  retarget();
  strList();
  sync();
});
new Choice<string>($('#p-trn'), (v) => {
  S.tr = Number(v);
  sync();
});
/* 保存した値は Choice が生成の直後（マイクロタスク）に onChange で戻す。初めの値は aria-pressed から読む */
S.view = ($('#p-view button[aria-pressed="true"]').dataset.v ?? 'meter') as View;
S.nm = nmC.value;
S.c3 = ocC.value === '3';
S.ton = Number(tonC.value);

/* ---------- 表示の切り替えと、設定に合わせて変える文字 ---------- */
function sync(): void {
  const st = S.view === 'strobe';
  fig.classList.toggle('st', st);
  txt($('#hd-fig'), st ? 'ストロボ' : 'メータ');
  txt($('#s-view'), st ? `12 音 · 縞の速さ ${S.spd === 'hz' ? '周波数の差' : 'セント'}` : '針');
  txt($('#s-ref'), S.ref.toFixed(1));
  txt($('#s-tol'), `±${S.tol}`);
  const tem = TEMPERAMENTS.find((t) => t[0] === S.tem) ?? TEMPERAMENTS[0],
    tr = TRANSPOSE.find((t) => t[0] === S.tr) ?? TRANSPOSE[0];
  txt($('#s-tem'), (tem[0] === 'et' ? '平均律' : `${tem[1]}（主音 ${TONICS[S.ton]}）`) + (S.tr ? ` · ${tr[1]}` : ''));
  const i = instrumentOf(S.inst);
  txt(
    $('#s-inst'),
    i
      ? `${i.name}${i.tunings.length > 1 ? ` ${(i.tunings.find((t) => t.v === S.tun[i.v]) ?? i.tunings[0]).name}` : ''} · ${S.str < 0 ? '弦は自動' : `${strLabel(S.str)}に固定`}`
      : 'クロマチック',
  );
  for (const row of tunRows) row.hidden = row.id !== `p-tun-${S.inst}`;
  ocC.setOff(S.nm === 'ja', 'ハニホでは使いません（一点・二点…で表します）');
  tonC.setOff(S.tem === 'et', '平均律では使いません');
}

/* ---------- メータの目盛り ---------- */
const pct = (x: number) => `${(100 * x).toFixed(2)}%`;
function meter(): void {
  const t = meterTicks(S.scale),
    z = zoneSpan(S.tol, S.scale),
    fork = $('#mt-zone');
  attr($('#mt-grd'), 'd', t.grid);
  attr($('#mt-t1'), 'd', t.minor);
  attr($('#mt-t5'), 'd', t.mid);
  attr($('#mt-t10'), 'd', t.major);
  fork.style.left = pct(z.x0);
  fork.style.width = pct(z.x1 - z.x0);
  $('#mt').classList.toggle('s20', S.scale === 20);
}

/* ---------- 弦の並び ---------- */
/** 弦ごとの、最後に測ったずれ [セント] */
let sv: Record<number, number> = {};
const strBox = $('#strs');
function strLabel(i: number): string {
  const ins = instrumentOf(S.inst),
    st = strs();
  if (!ins || !st) return '';
  return ins.numbered ? `${st.length - i} 弦` : `${noteLabel(st[i], nameOpts()).name} 線`;
}
const devOf = (n: number) => {
  const d = deviations(S.tem, S.ton);
  return d ? d[((n % 12) + 12) % 12] : 0;
};
function strings(): void {
  const st = strs();
  strBox.hidden = !st;
  $('#p-strl').hidden = !st;
  if (!st) {
    strBox.innerHTML = '';
    return;
  }
  let h = `<button type="button" class="sbtn auto" data-i="-1" aria-pressed="${S.str < 0}" title="いちばん近い弦を自動で選択"><span>弦</span><b>自動</b><span class="d">—</span></button>`;
  /* 弦の線の太さ: 低い弦ほど太く 6〜1.5 px（並び順ではなく音の高さの順。ウクレレは 4 弦が 3 弦より高い） */
  const lo = [...st].sort((x, y) => x - y),
    gauge = (n: number) => (st.length > 1 ? 6 - (4.5 * lo.indexOf(n)) / (st.length - 1) : 3).toFixed(1);
  st.forEach((n, i) => {
    h += `<button type="button" class="sbtn" data-i="${i}" aria-pressed="${S.str === i}" title="${esc(`${strLabel(i)} ${noteText(n, nameOpts())}（${hz(hzOf(n, S.ref, devOf(n)))}）に固定`)}"><span>${esc(strLabel(i))}</span><b>${esc(noteText(n, nameOpts()))}</b><span class="d">—</span><span class="bar" style="--g:${gauge(n)}px" aria-hidden="true"><i class="none"></i></span></button>`;
  });
  strBox.innerHTML = h;
  strList();
}
strBox.addEventListener('click', (e) => {
  const b = (e.target as Element).closest<HTMLButtonElement>('.sbtn');
  if (!b) return;
  const i = Number(b.dataset.i);
  S.str = i < 0 || S.str === i ? -1 : i;
  for (const x of $$<HTMLButtonElement>('.sbtn', strBox))
    x.setAttribute('aria-pressed', String(Number(x.dataset.i) === S.str));
  retarget();
  sync();
});
const strText = (ins: Instrument, st: readonly number[], o = nameOpts()) =>
  `${st.map((n, i) => `${ins.numbered ? `${st.length - i} ` : ''}${noteText(n, o)} ${hzOf(n, S.ref, devOf(n)).toFixed(2)}`).join(' · ')} Hz`;
/** 弦の音の行の高さを取った条件（基準ピッチ・音律・主音） */
let strKey = '';
function strList(): void {
  const ins = instrumentOf(S.inst),
    st = strs();
  if (!ins || !st) return;
  txt($('#strl'), strText(ins, st));
  /* 楽器・調弦・音名の書き方を変えても行の数を変えないよう、どの組み合わせでもいちばん高い高さを取っておく。
     測る数を減らすため、字数の多い候補だけを測る */
  const key = `${S.ref}|${S.tem}|${S.ton}`;
  if (key === strKey) return;
  strKey = key;
  const wide = (t: string) => [...t].reduce((n, c) => n + (c.charCodeAt(0) > 0xff ? 2 : 1), 0),
    all: string[] = [];
  for (const nm of ['en', 'de', 'do', 'ja'] as const)
    for (const flat of [false, true])
      for (const i of INSTRUMENTS) for (const t of i.tunings) all.push(strText(i, t.notes, { nm, flat, c3: S.c3 }));
  all.sort((a, b) => wide(b) - wide(a));
  reserveHeight($('#strl'), all.slice(0, 8));
}

/* ---------- 12 音のストロボの窓 ---------- */
interface Win {
  el: HTMLElement;
  label: HTMLElement;
  bg: SVGPathElement[];
  st: SVGPathElement[];
}
/** 窓 p の段 o（0〜3 = 2〜5 オクターブ）。bg・st は下の段から順 */
const sbBox = $('#sb12');
const wins: Win[] = $$('.swin').map((el) => {
  const bg = $$<SVGPathElement>('.bgd', el).reverse(),
    st = $$<SVGPathElement>('.stp', el).reverse();
  return { el, label: $('span', el), bg, st };
});
const sb = new Strobe();
/** ストロボの基準を今の設定に合わせる */
const tuneStrobe = () => sb.tune(S.ref, deviations(S.tem, S.ton), S.spd);
function names(): void {
  wins.forEach((w, p) => {
    txt(w.label, noteLabel(60 + p, nameOpts()).name);
  });
  /* 窓の幅に収まるよう、音名の書き方ごとに字の大きさを変える（style.css の --k） */
  cls(sbBox, `sb12${S.nm === 'en' ? '' : S.nm === 'ja' ? ' jp' : ` tn-${S.nm}`}`);
  strings();
  sync();
  shown = null;
}

/* ---------- 推定 ---------- */
const xb = new Float64Array(NB),
  /** ストロボに渡す新しいサンプル（マイクとファイルは CH1 と CH2 の平均） */
  xs = new Float64Array(NB);
let onset = new Onset(48000),
  since0 = 0,
  fsCur = 0,
  epoch = a.epoch,
  lastAna = 0,
  /** 前の推定と前のフレームの入力の通し番号（AudioIn.seq） */
  anaPos = 0,
  stPos = 0,
  /** 推定 1 回にかかった時間 [ms]（重い端末では推定を間引く） */
  cost = 0,
  /** 直近の測定値（追跡の結果）と、表示用に平滑化したずれ */
  rd: Reading | null = null,
  cs = 0,
  seen = -1e9,
  clar = 0,
  win = 0;
const euro = new OneEuro(1);

/** 入力元や標本化周波数が変わったら、出だし・追跡・ストロボを始め直す */
function restart(): void {
  if (a.fs === fsCur && epoch === a.epoch) return;
  fsCur = a.fs;
  epoch = a.epoch;
  onset = new Onset(a.fs);
  since0 = 0;
  tracker.reset(true);
  rd = null;
  sb.reset();
  anaPos = stPos = a.seq;
}

function analyze(now: number): void {
  const fs = a.fs;
  /* マイクとファイルは CH1 と CH2 の平均。テスト信号は CH2 がリサジュー用に周波数比をずらした音なので CH1 だけ */
  if (a.src === 'test') xb.set(a.L);
  else for (let i = 0; i < NB; i++) xb[i] = 0.5 * (a.L[i] + a.R[i]);
  new HighPass(fs).process(xb);
  const n = Math.min(NB, Math.max(0, a.seq - anaPos));
  anaPos = a.seq;
  onset.push(xb, NB - n, n);
  if (onset.since !== since0) {
    since0 = onset.since;
    tracker.reset(true);
  }
  const since = Math.max(0, NB - onset.ago),
    [fmin, fmax] = range(),
    e = estimate(xb, NB, { fs, fmin, fmax, maxW: 16384 }, since, tracker.hint()),
    r = tracker.push(e),
    dt = Math.min(0.2, (now - lastAna) / 1000);
  clar = e?.clarity ?? 0;
  if (r) {
    euro.minCut = 1 / (2 * Math.PI * RESP[S.resp]);
    if (!rd || rd.tgt !== r.tgt || rd.si !== r.si || now - seen > 300) {
      euro.reset(r.cents);
      cs = r.cents;
    } else cs = euro.step(r.cents, dt);
    rd = r;
    seen = now;
    win = e?.w ?? 0;
    if (r.si >= 0) sv[r.si] = cs;
  }
}

/** ストロボ: 前のフレームから進んだサンプルを、通し番号つきで渡す */
function strobeFeed(): void {
  const k = Math.min(NB, Math.max(0, a.seq - stPos));
  stPos = a.seq;
  if (!k) return;
  if (a.src === 'test') for (let i = 0; i < k; i++) xs[i] = a.L[NB - k + i];
  else for (let i = 0; i < k; i++) xs[i] = 0.5 * (a.L[NB - k + i] + a.R[NB - k + i]);
  sb.feed(xs, 0, k, a.seq - k, a.fs);
}

/* ---------- 描画 ---------- */
const el = {
  mt: $('#mt'),
  ndl: $('#mt-ndl'),
  lo: $('#lp-lo'),
  ok: $('#lp-ok'),
  ring: $('#lp-ring'),
  hi: $('#lp-hi'),
  nt: $('#nt'),
  pre: $('#nt-pre'),
  n: $('#nt-n'),
  o: $('#nt-o'),
  cvl: $('#cvl'),
  cv: $('#cv'),
  fq: $('#fq'),
  osc: $('#osc-t'),
  stt: $('#stt'),
  sttT: $('#stt-t'),
  live: $('#live'),
  clBar: $('#cl-bar'),
  clT: $('#cl-t'),
  flg: $('#flg'),
};
/** 読み上げに出した文（変わったときだけ出し直す） */
let shown: string | null = null;
/** 最後に合格の幅に入っていた時刻 [ms]。外から入ったとき、中央のランプから輪を 1 回広げる。
    境目での揺れで繰り返さないよう、0.4 秒より長く外れていたときだけ */
let okAt = Number.NEGATIVE_INFINITY,
  ring: Animation | null = null;
const still = matchMedia('(prefers-reduced-motion: reduce)');
const flag = (v: unknown) => (v === false ? 'オフ' : v === true ? 'オン' : '不明');

function render(now: number, dt: number): void {
  const run = a.run,
    hold = !!rd && now - seen < 1500,
    on = !!rd && now - seen < 250,
    st = S.view === 'strobe';
  const c = hold ? cs : 0,
    ok = hold && Math.abs(c) <= S.tol,
    flat = hold && c < -S.tol,
    sharp = hold && c > S.tol;
  /* 針 */
  if (!st) {
    el.ndl.style.left = pct(needleX(c, S.scale));
    cls(el.ndl, on ? 'ndl' : 'ndl dim');
    el.mt.classList.toggle('ok', ok);
  }
  /* ランプと測定値 */
  cls(el.lo, `lo${flat || ok ? ' on' : ''}`);
  cls(el.ok, `ok${ok ? ' on' : ''}`);
  cls(el.hi, `hi${sharp || ok ? ' on' : ''}`);
  if (ok) {
    if (now - okAt > 400 && !still.matches)
      ring = el.ring.animate(
        [
          { transform: 'scale(.83)', opacity: 0.85 },
          { transform: 'scale(1.65)', opacity: 0 },
        ],
        { duration: 750, easing: 'ease-out' },
      );
    okAt = now;
  } else if (ring && (!run || !hold || still.matches)) {
    /* 止めた・音が消えた・動きを減らす設定にしたら、前の合格の輪を残さない */
    ring.cancel();
    ring = null;
  }
  const lab = hold && rd ? noteLabel(rd.tgt + S.tr, nameOpts()) : null;
  cls(el.nt, on ? 'ntl' : 'ntl dim');
  txt(el.pre, lab?.pre ?? '');
  txt(el.n, lab?.name ?? '—');
  /* 音名の窓の幅に収まるよう、カナ・漢字と 3 文字になるドイツ式は小さく */
  cls(el.n, lab && (S.nm === 'do' || S.nm === 'ja') ? 'jp' : lab && S.nm === 'de' ? 'tn-de' : '');
  txt(el.o, lab?.oct ?? '');
  cls(el.cvl, on ? 'cvl' : 'cvl dim');
  txt(el.cv, hold ? sg(c) : '—');
  txt(el.fq, hold && rd ? `${hz(rd.f)}（目標 ${hz(rd.ft)}）` : '—');
  const state = !run ? '停止中' : !hold ? '音を待っています' : ok ? '合っています' : flat ? '低い' : '高い';
  cls(el.stt, `stt${ok ? ' ok' : flat || sharp ? ' go' : ''}`);
  txt(el.sttT, state);
  const say = hold && rd ? `${noteText(rd.tgt + S.tr, nameOpts())} ${state}` : state;
  if (say !== shown) {
    shown = say;
    txt(el.live, say);
  }
  /* 弦の並び */
  if (!strBox.hidden)
    for (const b of $$<HTMLButtonElement>('.sbtn', strBox)) {
      const i = Number(b.dataset.i);
      if (i < 0) {
        txt($('.d', b), S.str < 0 && hold && rd && rd.si >= 0 ? strLabel(rd.si) : '—');
        continue;
      }
      const v = sv[i],
        has = v != null,
        bar = $('.bar i', b);
      txt($('.d', b), has ? sg(v) : '—');
      cls(bar, has ? (Math.abs(v) <= S.tol ? 'ok' : '') : 'none');
      if (has) bar.style.left = `${(50 + Math.max(-50, Math.min(50, v))).toFixed(1)}%`;
      b.classList.toggle('cur', S.str < 0 && hold && rd?.si === i);
    }
  /* ストロボ（窓 12 × 段 4）。音がない間も明るさは変えず、縞のない灰色にする。止めている間だけ暗くする */
  sb.frame(dt);
  if (st) {
    const tgt = hold && rd ? ((rd.tgt % 12) + 12) % 12 : -1,
      L = run ? 1 : 0.05;
    wins.forEach((w, p) => {
      cls(w.el, `swin${p === tgt ? (ok ? ' ok' : ' on') : ''}`);
      for (let o = 0; o < 4; o++) {
        const i = p * 4 + o,
          C = sb.c[i];
        attr(w.st[o], 'd', C > 0.02 ? stripes(o, sb.ph[i]) : '');
        attr(w.st[o], 'opacity', C.toFixed(2));
        attr(w.bg[o], 'opacity', (0.5 * (1 - C) * L).toFixed(2));
      }
    });
  }
}

/* 測定と入力の行（数値の文字は 10 回/s） */
function measure(): void {
  const hold = !!rd && perfNow() - seen < 1500;
  txt($('#o-f'), hold && rd ? hz(rd.f) : '—');
  txt($('#o-fn'), hold && rd ? `${noteText(rd.tgt + S.tr, nameOpts())} ${sg(cs)} セント` : '');
  txt($('#o-ft'), hold && rd ? hz(rd.ft) : '—');
  txt($('#o-df'), hold && rd ? `${sg(rd.f - rd.ft, 3)} Hz` : '—');
  txt($('#o-cl'), a.run ? clar.toFixed(2) : '—');
  txt($('#o-w'), win && a.run ? `${((win / a.fs) * 1000).toFixed(0)} ms` : '—');
  txt($('#o-wn'), win && a.run ? `${win} 点` : '');
  txt($('#o-fs'), a.run ? fmtR(a.fs, 'Hz', 4) : '—');
  /* 入力レベルは「入力」パネルの表示（直近 50 ms のピーク）と同じ値にする */
  txt($('#o-lv'), a.run ? ($('#lt0').textContent ?? '—') : '—');
  el.clBar.style.width = `${(a.run ? clar * 100 : 0).toFixed(1)}%`;
  cls(el.clBar, clar < 0.9 ? 'low' : '');
  txt(el.clT, a.run ? clar.toFixed(2) : '—');
  const m = a.src === 'mic' ? a.micSettings : null;
  txt(
    el.flg,
    m
      ? `エコー除去 ${flag(m.echoCancellation)} · ノイズ抑制 ${flag(m.noiseSuppression)} · 自動ゲイン ${flag(m.autoGainControl)}`
      : '—',
  );
}

/* ---------- 毎フレーム ---------- */
const frames = frameLoop(loop, { maxDt: 0.1, from: 'created' });
let lastMeas = 0;
function loop(dt: number, now: number): void {
  const fresh = a.pull(now);
  inTick(fresh);
  if (!a.run) {
    rd = null;
    clar = 0;
    attr(el.osc, 'd', '');
  } else if (fresh) {
    restart();
    strobeFeed();
    /* 推定は毎フレーム。1 回が重い端末では、かかった時間の 3 倍は空ける */
    if (now - lastAna >= Math.max(12, 3 * cost)) {
      const t0 = perfNow();
      analyze(now);
      attr(el.osc, 'd', oscTrace(xb, a.fs));
      cost = perfNow() - t0;
      lastAna = now;
    }
  }
  render(now, dt);
  if (now - lastMeas >= 100) {
    lastMeas = now;
    measure();
  }
}

meter();
strings();
names();
retarget();
frames.start();
