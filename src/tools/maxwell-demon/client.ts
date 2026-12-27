/**
 * マクスウェルの悪魔のページのエントリポイント。開いた直後から悪魔が動き、毎フレーム計算を進めて図を描き直す。
 * 動きを減らす設定のときは停止した状態で開く
 */

import { commaJa } from '@lib/num/format';
import { initToolPage } from '@lib/page/tool-page';
import { Choice } from '@lib/ui/choice';
import { $, $$, setHtml as html, setText as txt } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { reserveHeight } from '@lib/ui/keep-height';
import { RM } from '@lib/ui/motion';
import { ParamGroup } from '@lib/ui/param';
import { store, stored, storeToggle } from '@lib/ui/store';
import { onThemeChange } from '@lib/ui/theme';
import { drawBox, fitBox } from './box';
import { drawLedger, drawTape, drawTemp, J_PER_BIT, kelvin, readCols, sci } from './fig';
import { Gas, K0, type Mode, MS, type Rule } from './gas';
import { MODE_OPT, modeHint, PARAMS, type PKey, ROOM_NAME } from './params';
import { gapMax, type Layout, lenMax } from './rooms';

initToolPage();

const root = $('#mxd'),
  gas = new Gas(20),
  S = { run: !RM.matches, speed: 1, ledger: true };

/* ---------- 再生 ---------- */
const playBtn = $<HTMLButtonElement>('#mxd-play'),
  handBtn = $<HTMLButtonElement>('#mxd-hand');
function syncUi(): void {
  playBtn.setAttribute('aria-pressed', String(S.run));
  playBtn.classList.toggle('on', S.run);
  txt('#mxd-playT', S.run ? '停止' : '再生');
  $('#mxd-led').classList.toggle('on', S.run);
  txt('#mxd-st', S.run ? '再生中' : '停止中');
  handBtn.hidden = gas.mode !== 'hand';
  handBtn.setAttribute('aria-pressed', String(gas.hand));
  handBtn.classList.toggle('on', gas.hand);
}
playBtn.addEventListener('click', () => {
  S.run = !S.run;
  syncUi();
});
$('#mxd-reset').addEventListener('click', () => {
  gas.reset();
  syncUi();
});
$('#mxd-erase').addEventListener('click', () => gas.erase());

/* 手で扉を開け閉めする */
const hand = (open: boolean) => {
  gas.setHand(open);
  syncUi();
};
handBtn.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  handBtn.setPointerCapture(e.pointerId);
  hand(true);
});
for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture'] as const)
  handBtn.addEventListener(ev, () => hand(false));
const typing = (t: EventTarget | null) => t instanceof HTMLElement && !!t.closest('input, textarea, [contenteditable]');
addEventListener('keydown', (e) => {
  if (e.code !== 'Space' || gas.mode !== 'hand' || typing(e.target) || e.repeat) return;
  e.preventDefault();
  hand(true);
});
addEventListener('keyup', (e) => {
  if (e.code === 'Space' && gas.mode === 'hand') hand(false);
});
addEventListener('blur', () => hand(false));

/* ---------- 入力 ---------- */
const layoutC = new Choice<Layout>($('#p-layout'), () => syncRooms()),
  doorsC = new Choice($('#p-doors'), () => syncRooms());
/** 今の気体を置いたときの設定。変わったら分子を置き直す */
let placed = '';
function apply(v: Record<PKey, number>): void {
  const layout = layoutC.value,
    spec = { layout, doors: Number(doorsC.value), gap: v.gap / 100, len: v.len / 100 },
    hot = layout === 'core' ? v.hot / K0 : 1,
    key = [layout, spec.doors, spec.len, hot, v.n].join();
  if (key !== placed) {
    placed = key;
    gas.setRooms(spec);
    gas.hot = hot;
    gas.reset(v.n);
  } else gas.gap = spec.gap;
  gas.vth = v.vth / MS;
  gas.cap = v.cap;
  S.speed = v.speed / 100;
  syncUi();
}
const params = new ParamGroup<PKey>(PARAMS, apply),
  DEF = { n: params.def('n').v, gap: params.def('gap').v, len: params.def('len').v },
  /** 利用者が決めた値。部屋の形で上限が下がっても、戻したときに使えるよう覚えておく */
  want: Partial<Record<PKey, number>> = {};
for (const k of ['n', 'gap', 'len'] as const) {
  if (params.get(k) !== DEF[k]) want[k] = params.get(k);
  params.on(k, (v) => {
    want[k] = v === params.def(k).v ? undefined : v;
  });
}
/** 既定値と上限を部屋の形に合わせる。利用者が決めた値は、上限に収まる範囲で残す */
function limit(k: 'n' | 'gap' | 'len', def: number, max = params.def(k).max): void {
  params.update(k, { max, v: Math.min(def, max) });
  const v = Math.min(want[k] ?? def, max);
  if (v !== params.get(k)) params.set(k, v, { silent: true });
}
/** 真ん中の部屋の分子の数の既定値。20 個では中が 4 個ほどになり、1 個の出入りで温度が大きく動く */
const N_CORE = 100;
function syncRooms(): void {
  const layout = layoutC.value,
    [a, b] = ROOM_NAME[layout];
  limit('n', layout === 'core' ? N_CORE : DEF.n);
  limit('gap', DEF.gap, Math.round(gapMax(layout, Number(doorsC.value)) * 100));
  limit('len', DEF.len, Math.round(lenMax(layout) * 100));
  params.setOff('hot', layout !== 'core', layout === 'core' ? '' : '真ん中の部屋だけ');
  txt('#m-l0', `${a}の温度`);
  txt('#m-l1', `${b}の温度`);
  txt('#m-ln', `分子の数 ${a} / ${b}`);
  txt('#mxd-r0', `${a}から`);
  txt('#mxd-r1', `${b}から`);
  txt('#mxd-hint', modeHint(gas.mode, layout));
  apply(params.values());
}

/* 悪魔の種類と通す分子 */
const RULE_KEY = 'rule',
  ruleBtns = $$<HTMLButtonElement>('#mxd-rule button'),
  isOn = (b: HTMLButtonElement) => b.getAttribute('aria-pressed') === 'true',
  bits = (r: Rule) => r.flat().map(Number).join('');
{
  const sv = stored(RULE_KEY);
  if (typeof sv === 'string' && /^[01]{4}$/.test(sv)) {
    const [a, b, c, d] = [...sv].map((x) => x === '1');
    gas.rule = [
      [a, b],
      [c, d],
    ];
  }
}
let ready = false;
const syncMode = (m: Mode) => {
  /* 「自分で指定」を選んだら、直前の悪魔の決まりから始める。開いた直後は保存した決まりを使う */
  const from = gas.policy();
  if (m === 'rule' && gas.mode !== 'rule' && from && ready) {
    gas.rule = from;
    store(RULE_KEY, bits(from));
  }
  gas.mode = m;
  gas.hand = false;
  const p = gas.policy(),
    speedy = !!p?.some(([f, s]) => f !== s);
  for (const b of ruleBtns) {
    b.disabled = !p;
    b.setAttribute('aria-pressed', String(!!p?.[Number(b.dataset.s)][Number(b.dataset.f)]));
  }
  txt('#mxd-hint', modeHint(m, layoutC.value));
  params.setOff('vth', !speedy, speedy ? '' : '速さで分ける悪魔だけ');
  syncUi();
};
const modeC = new Choice<Mode>($('#p-mode'), syncMode);
/* 通す分子を変えたら「自分で指定」に移る */
for (const b of ruleBtns)
  b.addEventListener('click', () => {
    b.setAttribute('aria-pressed', String(!isOn(b)));
    const [x, y, z, w] = ruleBtns.map(isOn);
    gas.rule = [
      [x, y],
      [z, w],
    ];
    store(RULE_KEY, bits(gas.rule));
    modeC.choose('rule');
    syncMode('rule');
  });
syncRooms();
syncMode(modeC.value);
ready = true;
/* 悪魔の種類で説明の行数が変わらないよう、いちばん長い説明の高さを取っておく */
reserveHeight(
  $('#mxd-hint'),
  MODE_OPT.flatMap(([m]) => [modeHint(m, 'half'), modeHint(m, 'core')]),
);

/* エントロピーの収支の表示 */
const ledT = $<HTMLButtonElement>('#mxd-ledT'),
  ledP = $('.mxd-ledp'),
  top = $('#mxd-top');
function syncLedger(): void {
  ledT.setAttribute('aria-pressed', String(S.ledger));
  $('.led', ledT).classList.toggle('on', S.ledger);
  ledP.hidden = !S.ledger;
  top.classList.toggle('one', !S.ledger);
}
ledT.addEventListener('click', () => {
  S.ledger = !S.ledger;
  syncLedger();
});
storeToggle(ledT);

/* ---------- 表示の値 ---------- */
const deg = (T: number) => {
  const c = kelvin(T) - 273;
  return c < 0 ? `−${-c}` : `${c}`;
};
function meters(): void {
  const { N, T } = gas.stats(),
    t = (k: 0 | 1) => (N[k] ? `${kelvin(T[k])} <small>K</small><small class="c">${deg(T[k])} ℃</small>` : '—');
  html('#m-tl', t(0));
  html('#m-tr', t(1));
  txt('#m-nn', `${N[0]} / ${N[1]}`);
  html('#m-bits', gas.mode === 'none' ? '—' : `${commaJa(gas.meas)} <small>回</small>`);
  if (!S.ledger) return;
  txt('#m-tape', `${commaJa(gas.tape.length)} / ${commaJa(gas.cap * gas.demons.length)} ビット`);
  txt(
    '#m-erased',
    gas.erased
      ? `消したビット ${commaJa(gas.erased)}・出した熱 ${sci(gas.erased * J_PER_BIT)} J 以上`
      : '1 ビットあたり kT ln 2 以上の熱',
  );
}

/* ---------- 毎フレーム ---------- */
const cvBox = $<HTMLCanvasElement>('#mxd-box'),
  cvTemp = $<HTMLCanvasElement>('#mxd-temp'),
  cvLed = $<HTMLCanvasElement>('#mxd-ledg'),
  cvTape = $<HTMLCanvasElement>('#mxd-tape');
const recolor = () => readCols(root);
onThemeChange(recolor);

function loop(dt: number): void {
  if (S.run && dt > 0) gas.run(dt * S.speed);
  fitBox(cvBox, top.classList.contains('one') ? 560 : 440);
  drawBox(cvBox, gas);
  if (!$('.mxd-tempp').classList.contains('shut')) drawTemp(cvTemp, gas);
  if (S.ledger) {
    drawLedger(cvLed, gas);
    drawTape(cvTape, gas);
  }
  meters();
}
for (const b of $$('.mxd-steps .how svg')) b.setAttribute('focusable', 'false');
recolor();
syncUi();
syncLedger();
frameLoop(loop, { maxDt: 0.05 }).start();
