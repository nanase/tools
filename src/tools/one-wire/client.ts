/**
 * 1-Wire のページのエントリポイント。設定が変わるたびに 1 回の通信を計算し、その記録を再生位置に合わせて描く。
 * 開いたときは通信の前で止めておく。ビットを選ぶと、そのビットだけをゆっくり再生して止まる
 */
import { resultMark } from '@lib/bus/format';
import { BusPlayer } from '@lib/bus/player';
import { initToolPage } from '@lib/page/tool-page';
import { widthQuery } from '@lib/ui/breakpoints';
import { choice } from '@lib/ui/choice';
import { $, setText } from '@lib/ui/dom';
import { RM } from '@lib/ui/motion';
import { ParamGroup } from '@lib/ui/param';
import { drawBoard } from './board';
import { COL, readCols } from './paint';
import { LEN, type PKey, RATE_ONE, T1, T2 } from './params';
import { type Call, type Config, carry, correct, type Rec, SPEED, simulate, slotAt } from './sim';
import { degrees, heading, say } from './story';
import { drawStrip, drawTable, type Hit, hitAt, tableHeight } from './table';
import { drawWave, lastOf, timeAt } from './waveform';

initToolPage();

const cvTable = $<HTMLCanvasElement>('#owr-table'),
  cvStrip = $<HTMLCanvasElement>('#owr-strip'),
  cvBoard = $<HTMLCanvasElement>('#owr-board'),
  cvWave = $<HTMLCanvasElement>('#owr-wave'),
  saying = $('#owr-say'),
  track = $('#tp-trk'),
  all = $<HTMLDetailsElement>('#owr-all'),
  pc = widthQuery('--pc'),
  hint = matchMedia('(pointer:coarse)').matches ? 'タップで再生' : 'クリックで再生';

let c: Config = { n: 1, call: 'skip', temp: [T1.v, T2.v], len: LEN.v },
  rate = 1;
const hits = { table: [] as Hit[], strip: [] as Hit[] };

/* ---------- 再生 ---------- */
/** i 番目のビットの終わりの時刻。測定は強いプルアップを終える前に止め、最後のビットは通信の終わりまで進む */
const endOf = (r: Rec, i: number): number => (i === r.slots.length - 1 ? r.dur : lastOf(r.slots[i]));
const rangeOf = (r: Rec, i: number): [number, number] => [r.slots[i].t + 0.5, endOf(r, i)];

const player: BusPlayer<Rec> = new BusPlayer<Rec>({
  root: $('#one-wire'),
  status: { text: '#owr-st', led: '#owr-led' },
  rate,
  once: true,
  simulate: () => simulate(c),
  stops: (r) => r.slots.map((s) => s.end),
  range: (r, t, dir) => {
    const i = slotAt(r, t) + dir;
    if (i < 0) return [0, 0];
    if (i >= r.slots.length) return [r.dur, r.dur];
    return dir > 0 ? rangeOf(r, i) : [endOf(r, i), endOf(r, i)];
  },
  rateAt: (r, t) => (player.partial ? RATE_ONE : rate) * SPEED[r.slots[Math.max(0, slotAt(r, t))].kind],
  show: (r) => {
    cvTable.style.height = `${tableHeight(r)}px`;
  },
  /* リセットと測定は数えない */
  clocks: (r, t) => {
    const bits = r.slots.filter((s) => s.kind === 'write' || s.kind === 'read');
    return [bits.filter((s) => t >= s.end - 1).length, bits.length];
  },
  fmtT: (t) => `${(t / 1000).toFixed(2)} ms`,
  draw,
  readCols,
});
function draw(r: Rec, t: number): void {
  const i = slotAt(r, t),
    line = say(r, t);
  hits.table = drawTable(cvTable, r, t, hint);
  hits.strip = drawStrip(cvStrip, r, t);
  drawBoard(cvBoard, r, t);
  drawWave(cvWave, r, t, pc.matches);
  /* 続けて再生している間は読み上げない */
  saying.setAttribute('aria-live', player.playing && !player.partial ? 'off' : 'polite');
  setText('#owr-say', line.text);
  saying.style.color = line.tone === 'ok' ? COL.s : line.tone === 'bad' ? COL.warn : '';
  track.setAttribute('aria-valuetext', heading(r, i));
  showResult(r, t >= r.dur);
}

/* ---------- 読み取り結果 ---------- */
let shown = '';
function showResult(r: Rec, done: boolean): void {
  const ok = correct(r),
    key = done ? `${ok}${r.temp}` : '';
  if (key === shown) return;
  shown = key;
  const el = $('#owr-res');
  el.className = done ? (ok ? 'ow-ok' : 'ow-ng') : 'static';
  el.innerHTML = done ? resultMark('ow', ok) : '–';
  if (done) el.append(`${degrees(r.temp)} °C`);
}

/* ---------- 図の操作 ---------- */
function pick(list: readonly Hit[], e: MouseEvent): boolean {
  const i = hitAt(list, e.offsetX, e.offsetY),
    r = player.sim;
  if (i < 0 || !r) return false;
  player.playTo(...rangeOf(r, i));
  return true;
}
cvStrip.addEventListener('click', (e) => pick(hits.strip, e));
cvTable.addEventListener('click', (e) => {
  const zoom = $('#owr-zoom');
  /* 狭い画面では表が図の下にあるので、選んだら図まで戻す */
  if (pick(hits.table, e) && zoom.getBoundingClientRect().top < -40)
    zoom.scrollIntoView({ behavior: RM.matches ? 'auto' : 'smooth', block: 'start' });
});

/* 波形のドラッグは、押したときのビットの中だけを動く */
let held = 0;
cvWave.addEventListener('pointerdown', () => {
  player.pause();
  if (player.sim) held = Math.max(0, slotAt(player.sim, player.pt));
});
player.dragOn(cvWave, (x) => {
  const b = cvWave.getBoundingClientRect();
  return player.sim ? timeAt(player.sim, held, x - b.left, b.width) : 0;
});
track.addEventListener('pointerdown', () => player.pause());

/* 全部のビットの表は、広い画面ではいつも開く */
pc.addEventListener('change', () => {
  all.open = pc.matches;
});

/* ---------- 設定 ---------- */
/** 設定が変わったら、再生を止めて同じ種類のビットに留まる */
function change(next: Partial<Config>): void {
  c = { ...c, ...next };
  const old = player.sim,
    t = player.pt;
  if (!old) return;
  player.pause();
  player.recompute();
  queueMicrotask(() => {
    if (player.sim) player.seek(carry(old, player.sim, t));
  });
}
const call = choice<Call>('call', (v) => change({ call: v })),
  count = choice('n', (v) => {
    syncCount(v);
    change({ n: v === '2' ? 2 : 1 });
  }),
  speed = choice('rate', (v) => {
    rate = Number(v);
    player.dirty = true;
  });
function syncCount(v: string): void {
  call.setOff(v === '1', '1 台のときは指定不要');
  $('#p-t2').hidden = v === '1';
}
syncCount(count.value);
rate = Number(speed.value);
c = { ...c, n: count.value === '2' ? 2 : 1, call: call.value };
new ParamGroup<PKey>([T1, T2, LEN], (v) => change({ temp: [v.t1, v.t2], len: v.len }));

player.playing = false;
player.start();
