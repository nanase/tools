/**
 * SPI のページの入口。設定が変わるたびに 1 回の通信を模擬し、その記録を再生位置に合わせて描く。
 * 開いた直後から再生し、終わりで少し止まってから頭へ戻る
 */

import { fmtF, hex, resultMark } from '@lib/bus/format';
import { BusPlayer } from '@lib/bus/player';
import { initToolPage } from '@lib/page/tool-page';
import { Choice } from '@lib/ui/choice';
import { $, setHtml as html } from '@lib/ui/dom';
import { ParamGroup } from '@lib/ui/param';
import { Toggle } from '@lib/ui/toggle';
import { type Config, DEVS, type Mode, resultOf, type Sim, simulate, unsureBits } from './bus';
import { COL_W, colHeight } from './column';
import { drawBus } from './fig';
import { fmtMargin, fmtT, fmtUnsure } from './format';
import { readCols, sayColor } from './paint';
import { PARAMS, type PKey } from './params';
import { say } from './story';
import { drawWhole, drawZoom, wholeAt } from './waveform';

initToolPage();

const root = $('#spi'),
  cvBus = $<HTMLCanvasElement>('#sp-bus'),
  cvWhole = $<HTMLCanvasElement>('#sp-whole'),
  cvZoom = $<HTMLCanvasElement>('#sp-zoom');

const C: Config = {
  mode: 0,
  order: 'msb',
  f: 1e6,
  len: 0.1,
  conn: 'cs',
  dest: 0,
  both: false,
  data: [0x2a, 0x07, 0x5a],
};

/* ---------- 再生と模擬 ---------- */
const player = new BusPlayer<Sim>({
  root,
  status: { text: '#sp-st', led: '#sp-led' },
  rate: 1,
  simulate: () => simulate(C),
  /* 前後のボタンで止まる時刻: CS とすべてのエッジ */
  stops: (s) => [s.tCs, ...s.edges.map((e) => e.t), s.tUp],
  show: showResult,
  /* 読み取りのエッジを数えたものがクロック数 */
  clocks: (s, pt) => [Math.min(s.nb * 8, s.samples.filter((x) => x.i === 0 && x.t <= pt).length), s.nb * 8],
  fmtT,
  draw: (s, pt) => {
    /* 狭い画面では箱を縦に積むので、配線図を高くする */
    const hb = cvBus.getBoundingClientRect().width < COL_W ? `${colHeight(s.chain)}px` : '';
    if (cvBus.style.height !== hb) cvBus.style.height = hb;
    drawBus(cvBus, s, pt);
    drawWhole(cvWhole, s, pt, cvZoom.getBoundingClientRect().width);
    drawZoom(cvZoom, s, pt);
    const n = say(s, pt),
      el = $('#sp-say');
    if (el.textContent !== n.t) el.textContent = n.t;
    el.style.color = sayColor(n.w);
  },
  readCols,
});

/* ---------- 結果 ---------- */
/* 結果の欄は 1 行なので、どれも幅 320 px に収まる長さにする。LED 間の遅れの内訳は配線図の下の一言が挙げる */
const RES = {
  ok: '成功',
  both: '2 台の MISO が衝突',
  mode: 'モードの不一致',
  'mode-late': 'モードと MISO の遅れ',
  'mode-order': 'モードとビットの順',
  'mode-late-order': 'モードと遅れとビットの順',
  late: 'MISO の遅れで読み違い',
  'late-hop': 'MISO と LED 間の遅れ',
  'late-order': 'MISO の遅れとビットの順',
  'late-hop-order': '遅れとビットの順',
  order: 'ビットの順の不一致',
  bad: '読み違い',
} as const;
function showResult(s: Sim): void {
  const r = resultOf(s),
    ok = r === 'ok';
  html('#o-res', `${resultMark('sp', ok)}<span class="${ok ? 'sp-ok' : 'sp-ng'}">${RES[r]}</span>`);
  const wM = s.want.get(0) ?? [],
    unsure = unsureBits(s);
  /* 値が同じでも不定のビットがあれば赤のまま。値の違いで説明できないので、不定のビットを添える */
  html(
    '#o-gm',
    `<span class="${s.errM ? 'sp-ng' : ''}">${s.devs[0].got.map(hex).join(' ')}</span><small>正しくは ${wM.map(hex).join(' ')}${unsure.length ? `、${fmtUnsure(unsure)}` : ''}</small>`,
  );
  const gs = s.chain ? [3, 2, 1].map((i) => s.devs[i].got.at(-1) ?? 0) : s.devs[s.sel[0] + 1].got,
    ws = s.chain ? s.c.data.slice(0, 3) : s.c.data.slice(0, 2);
  html(
    '#o-gs',
    `<span class="${s.errS ? 'sp-ng' : ''}">${gs.map(hex).join(' ')}</span><small>${s.chain ? 'LED 3・2・1、' : ''}正しくは ${ws.map(hex).join(' ')}</small>`,
  );
  html(
    '#o-mg',
    `<span class="${s.margin < 0 ? 'sp-ng' : s.margin < 5e-9 ? 'sp-wn' : ''}">${fmtMargin(s.margin)}</span><small>往復 ${fmtT(s.rt)}・半周期 ${fmtT(s.h)}</small>`,
  );
  html('#o-dur', `${fmtT(s.tUp - s.tCs)}<small>${s.nb * 8} クロック・${fmtF(C.f)}</small>`);
  params.note('f', `半周期 ${fmtT(s.h)}`);
  params.note('len', `片道 ${fmtT(s.d)}`);
}

/* ---------- 入力 ---------- */
const params = new ParamGroup<PKey>(PARAMS, (v) => {
  C.data = [v.d0, v.d1, v.d2];
  C.f = v.f;
  C.len = v.len;
  player.rate = v.rate;
  player.recompute();
});
const both = $<HTMLButtonElement>('#tg-both');
const syncBoth = () => {
  both.disabled = C.conn === 'chain';
};
const dest = new Choice<string>($('#p-dest'), (v) => {
  C.dest = Math.max(0, Math.min(DEVS.length - 1, Number(v) || 0));
  player.pt = 0;
  player.hold = 0;
  player.recompute();
});
const syncConn = () => {
  const ch = C.conn === 'chain';
  dest.setOff(ch, 'デイジーチェーンでは使いません');
  params.setOff('d2', !ch, '個別の CS では使いません');
  syncBoth();
};
new Choice<string>($('#p-conn'), (v) => {
  C.conn = v === 'chain' ? 'chain' : 'cs';
  syncConn();
  player.pt = 0;
  player.hold = 0;
  player.recompute();
});
new Choice<string>($('#p-mode'), (v) => {
  const m = Number(v);
  C.mode = (m >= 0 && m <= 3 ? m : 0) as Mode;
  player.recompute();
});
new Choice<string>($('#p-order'), (v) => {
  C.order = v === 'lsb' ? 'lsb' : 'msb';
  player.recompute();
});
const bothTg = new Toggle(both, {
  key: 'v:both',
  led: true,
  onChange: (on) => {
    C.both = on;
    player.pt = 0;
    player.hold = 0;
    player.recompute();
  },
});
C.both = bothTg.on;
syncConn();

player.dragOn(cvWhole, (x) => (player.sim ? wholeAt(cvWhole, player.sim, x) : 0));
player.start();
