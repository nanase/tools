/**
 * UART のページのエントリポイント。設定が変わるたびに 1 回の通信を計算し、その記録を再生位置に合わせて描く。
 * 開いたときは 1 文字目を受信した所で止めておく。文字を入力すると先頭から再生する
 */

import { resultMark } from '@lib/bus/format';
import { BusPlayer } from '@lib/bus/player';
import { initToolPage } from '@lib/page/tool-page';
import { Choice } from '@lib/ui/choice';
import { $, setText } from '@lib/ui/dom';
import { RM } from '@lib/ui/motion';
import { ParamGroup } from '@lib/ui/param';
import { addRow, mark } from '@lib/ui/reset';
import { forget, store } from '@lib/ui/store';
import { storedString } from '@lib/ui/stored';
import { Toggle } from '@lib/ui/toggle';
import { drawBoard } from './board';
import { errorText, fmtLimits, fmtPos, fmtT, received } from './format';
import { driftLimits, type Fmt, frameLen } from './line';
import { readCols, sayColor } from './paint';
import { PARAMS, type PKey, TEXT, TEXT_MAX } from './params';
import { type Config, type Sim, simulate } from './sim';
import { say } from './story';
import { drawWhole, drawZoom, wholeAt } from './waveform';

initToolPage();

const cvBus = $<HTMLCanvasElement>('#uar-bus'),
  cvZoom = $<HTMLCanvasElement>('#uar-zoom'),
  cvWhole = $<HTMLCanvasElement>('#uar-whole'),
  field = $<HTMLInputElement>('#uar-text');

const C: Config = { text: TEXT, baud: 9600, err: 0, noise: false, f: { data: 8, parity: 'n', stop: 1 } };

/* ---------- 再生 ---------- */
const player: BusPlayer<Sim> = new BusPlayer<Sim>({
  root: $('#uart'),
  status: { text: '#uar-st', led: '#uar-led' },
  rate: 4,
  simulate: () => simulate(C),
  /* 前後のボタンで止まる時刻: 1 ビットの読み取りを終えた所 */
  stops: (s) => s.rx.flatMap((r) => r.reads.map((q) => q.t + r.T / 16)),
  show: showResult,
  clocks: (_, pt, stops) => [stops.filter((t) => t <= pt).length, stops.length],
  fmtT: (t): string => (player.sim ? fmtPos(player.sim, t) : ''),
  draw: (s, pt) => {
    drawBoard(cvBus, s, pt);
    drawZoom(cvZoom, s, pt);
    drawWhole(cvWhole, s, pt, cvZoom.getBoundingClientRect().width);
    const n = say(s, pt);
    setText('#uar-say', n.t);
    $('#uar-say').style.color = sayColor(n.w);
  },
  readCols,
});
/**
 * 通信速度か受信側のずれが変わったら、同じビットの所から続ける。
 * 読み取りの時刻に止まっていれば、新しい設定の同じ読み取りへ移す。ほかは送信側のビットで数えた位置を保つ
 */
function keep(): void {
  const s = player.sim,
    i = s ? player.stops.findIndex((t) => Math.abs(t - player.pt) < 1e-6 * s.T) : -1,
    n = s ? player.pt / s.T : 0,
    end = !!s && player.pt === s.dur;
  player.recompute();
  queueMicrotask(() => {
    const z = player.sim;
    if (z) player.seek(end ? z.dur : (player.stops[i] ?? n * z.T));
  });
}
/** ほかの設定が変わったら、再生中は先頭から、止まっている間は 1 文字目を受信した所から見せる */
function restart(): void {
  player.recompute();
  queueMicrotask(() => player.seek(player.playing ? 0 : (player.sim?.rx[0]?.end ?? 0)));
}

/* ---------- 結果 ---------- */
function showResult(s: Sim): void {
  const res = $('#o-res'),
    got = document.createElement('span');
  got.className = s.ok ? 'ua-ok' : 'ua-ng';
  got.textContent = received(s.rx);
  res.innerHTML = s.tx.length ? resultMark('ua', s.ok) : '–';
  if (s.tx.length) res.append(got);
  setText('#o-err', errorText(s));
  setText('#o-lim', fmtLimits(driftLimits(s.c.f)));
  setText('#o-ch', fmtT(frameLen(s.c.f) * s.T));
  setText('#o-eff', `${Math.round((100 * s.c.f.data) / frameLen(s.c.f))} %`);
}

/* ---------- 入力 ---------- */
new ParamGroup<PKey>(PARAMS, (v) => {
  player.rate = v.rate;
  if (C.baud === v.baud && C.err === v.err) return;
  C.baud = v.baud;
  C.err = v.err;
  keep();
});
new Choice<string>($('#p-data'), (v) => {
  C.f = { ...C.f, data: v === '7' ? 7 : 8 };
  restart();
});
new Choice<string>($('#p-par'), (v) => {
  C.f = { ...C.f, parity: v as Fmt['parity'] };
  restart();
});
new Choice<string>($('#p-stop'), (v) => {
  C.f = { ...C.f, stop: v === '2' ? 2 : 1 };
  restart();
});
const noise = $('#tg-noise');
C.noise = new Toggle(noise, {
  key: 'v:noise',
  led: true,
  onChange: (on) => {
    C.noise = on;
    mark();
    restart();
  },
}).on;
addRow($('#p-noise'), { isMod: () => C.noise, reset: () => noise.click() });

const kept = storedString('text');
if (kept !== undefined) field.value = kept.slice(0, TEXT_MAX);
C.text = field.value;
function sync(): void {
  C.text = field.value;
  if (C.text === TEXT) forget('text');
  else store('text', C.text);
  mark();
  restart();
}
addRow($('#p-text'), {
  isMod: () => field.value !== TEXT,
  reset: () => {
    field.value = TEXT;
    sync();
  },
});
function typed(): void {
  /* 動きを減らす設定では、再生せずに 1 文字目を受信した所を見せる */
  if (!player.playing && !RM.matches && field.value) $('#tp-pp').click();
  sync();
}
field.addEventListener('input', (e) => {
  /* 変換中の文字は送らない */
  if (!(e as InputEvent).isComposing) typed();
});
field.addEventListener('compositionend', typed);

player.dragOn(cvWhole, (x) => (player.sim ? wholeAt(cvWhole, player.sim, x) : 0));
player.playing = false;
player.start();
restart();
