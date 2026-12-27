/**
 * I2C のページのエントリポイント。設定が変わるたびに 1 回の通信をシミュレートし、その記録を再生位置に合わせて描く。
 * 開いた直後から再生し、終わりで少し止まってから先頭へ戻る
 */

import { fmtF, hex, resultMark } from '@lib/bus/format';
import { BusPlayer } from '@lib/bus/player';
import { initToolPage } from '@lib/page/tool-page';
import { Choice } from '@lib/ui/choice';
import { $, $$, setHtml as html } from '@lib/ui/dom';
import { ParamGroup } from '@lib/ui/param';
import { Toggle } from '@lib/ui/toggle';
import { type Config, MODES, type ModeId, type Sim, simulate } from './bus';
import { drawBus, drawWhole, drawZoom, readCols, roleColor, wholeAt } from './fig';
import { PARAMS, type PKey } from './params';
import { say } from './story';

initToolPage();

const root = $('#i2c'),
  cvBus = $<HTMLCanvasElement>('#i2-bus'),
  cvWhole = $<HTMLCanvasElement>('#i2-whole'),
  cvZoom = $<HTMLCanvasElement>('#i2-zoom');

const C: Config = {
  mode: 'sm',
  rp: 4.7e3,
  cb: 100e-12,
  vdd: 3.3,
  op: 'w',
  addr: 0x48,
  data: [0x2a, 0x07],
  stretch: false,
  multi: false,
  sync: true,
};
/** スレーブが持つ 2 バイト（書き込みが成功すると置き換わる） */
let mem: Record<number, number[]> = {};

const fmtT = (s: number): string =>
  s < 1e-6
    ? `${Math.round(s * 1e9)} ns`
    : s < 1e-3
      ? `${Number((s * 1e6).toPrecision(3))} µs`
      : `${Number((s * 1e3).toPrecision(3))} ms`;

/* ---------- 再生と模擬 ---------- */
const player = new BusPlayer<Sim>({
  root,
  status: { text: '#i2-st', led: '#i2-led' },
  rate: 2,
  simulate: () => {
    const s = simulate(C, mem);
    if (C.op === 'w' && s.res === 'ok') mem = { ...mem, [C.addr]: s.mem[C.addr] };
    return s;
  },
  stops: clocks,
  show: (s) => {
    showResult(s);
    $('#i2-lg-m2').hidden = !C.multi;
  },
  clocks: (_s, pt, stops) => [stops.filter((t) => t <= pt).length, stops.length],
  fmtT,
  draw: (s, pt) => {
    drawBus(cvBus, s, pt);
    drawWhole(cvWhole, s, pt, cvZoom.getBoundingClientRect().width);
    drawZoom(cvZoom, s, pt);
    const n = say(s, pt),
      el = $('#i2-say');
    if (el.textContent !== n.t) el.textContent = n.t;
    el.style.color = n.w ? roleColor(n.w) : '';
  },
  readCols,
});

/* ---------- 結果 ---------- */
/** SCL が VIH を上へ越えた時刻 */
function clocks(s: Sim): number[] {
  const out: number[] = [];
  for (let i = 1; i < s.len; i++) if (s.vScl[i] > s.E.vih && s.vScl[i - 1] <= s.E.vih) out.push(i * s.dt);
  return out;
}
function showResult(s: Sim): void {
  const E = s.E;
  let ok = s.res === 'ok' && s.okData,
    t = ok ? (C.op === 'r' ? `成功 ${s.got.map(hex).join(' ')}` : '成功') : '';
  if (!ok) {
    if (E.vol > E.vil) t = 'Low にならない';
    else if (!s.frames.some((f) => f.k === 'addr')) t = 'ビットを読み取れない';
    else if (s.res === 'nack') t = 'NACK 応答なし';
    else if (s.res === 'nack-data') t = 'NACK 途中で中断';
    else if (s.res === 'ok') t = '読み違い';
    else t = '終わらない';
    ok = false;
  }
  html('#o-res', `${resultMark('i2', ok)}<span class="${ok ? 'i2-ok' : 'i2-ng'}">${t}</span>`);
  const trOver = E.tr > E.mode.tr;
  html('#o-tr', `<span class="${trOver ? 'i2-ng' : ''}">${fmtT(E.tr)}</span><small>上限 ${fmtT(E.mode.tr)}</small>`);
  html(
    '#o-vol',
    `<span class="${E.vol > E.vil ? 'i2-ng' : E.vol > 0.4 ? 'i2-wn' : ''}">${E.vol.toFixed(2)} V</span><small>VIL ${E.vil.toFixed(2)} V</small>`,
  );
  const f = 1 / s.period;
  html(
    '#o-clk',
    `<span class="${f < E.mode.f * 0.8 ? 'i2-wn' : ''}">${fmtF(f)}</span><small>設定 ${fmtF(E.mode.f)}</small>`,
  );
  html('#o-dur', fmtT(s.dur));
  const p = params;
  p.note('rp', `推奨 ${fmtR(E.rpMin)}〜${fmtR(E.rpMax)}`, C.rp < E.rpMin || C.rp > E.rpMax ? 'er' : '');
  p.note('cb', `上限 ${Math.round(E.mode.cmax * 1e12)} pF`, C.cb > E.mode.cmax ? 'er' : '');
}
const fmtR = (r: number): string => (r < 1e3 ? `${Math.round(r)} Ω` : `${Number((r / 1e3).toPrecision(3))} kΩ`);

/* ---------- 入力 ---------- */
const params = new ParamGroup<PKey>(PARAMS, (v) => {
  C.rp = v.rp;
  C.cb = v.cb;
  C.data = [v.d0, v.d1];
  player.rate = v.rate;
  player.recompute();
});
const syncData = () => {
  for (const k of ['d0', 'd1'] as const) params.setOff(k, C.op === 'r', C.op === 'r' ? '読み出しでは使いません' : '');
};
new Choice<string>($('#p-op'), (v) => {
  C.op = v === 'r' ? 'r' : 'w';
  syncData();
  player.pt = 0;
  player.hold = 0;
  player.recompute();
});
new Choice<string>($('#p-addr'), (v) => {
  C.addr = Number(v);
  player.pt = 0;
  player.hold = 0;
  player.recompute();
});
new Choice<string>($('#p-mode'), (v) => {
  C.mode = (v in MODES ? v : 'sm') as ModeId;
  player.recompute();
});
new Choice<string>($('#p-vdd'), (v) => {
  C.vdd = Number(v) || 3.3;
  player.recompute();
});
for (const b of $$<HTMLButtonElement>('[data-tg]')) {
  const k = b.dataset.tg === 'multi' ? 'multi' : 'stretch';
  const toggle = new Toggle(b, {
    key: `v:${k}`,
    led: true,
    onChange: (on) => {
      C[k] = on;
      player.pt = 0;
      player.hold = 0;
      player.recompute();
    },
  });
  C[k] = toggle.on;
}
syncData();

player.dragOn(cvWhole, (x) => (player.sim ? wholeAt(cvWhole, player.sim, x) : 0));
player.start();
