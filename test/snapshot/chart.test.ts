/**
 * リレー回路と論理ゲートのタイミングチャートの出力 SVG の固定。どの回路の例でも、同じ操作の記録から同じ文字列ができることを確かめる。
 * 記録は各ページの client.ts と同じ作り方で組む。文字列は長いので、場面ごとに長さとハッシュを残し、読む用に 2 つだけ全文を残す
 */
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { SAMPLES } from '../../src/tools/logic-gates/samples';
import { hazards, makeSim } from '../../src/tools/logic-gates/sim';
import { type ChartOpt, chartRows, chartSvg as gateChart, type Wave } from '../../src/tools/logic-gates/svg';
import type { Bit } from '../../src/tools/logic-gates/types';
import { DEFS } from '../../src/tools/relay-logic/circuits';
import { buildCircuit, loadsOn } from '../../src/tools/relay-logic/net';
import { Sim as RelaySim } from '../../src/tools/relay-logic/sim';
import { type ChartRow as RelayRow, chartSvg as relayChart } from '../../src/tools/relay-logic/svg';
import { snapPath } from './support';

const sha = (s: string): string => createHash('sha256').update(s).digest('hex').slice(0, 16);
const line = (name: string, s: string): string => `${name} ${s.length} ${sha(s)}`;

/* ---------- リレー回路 ---------- */
const WIN = 10000;
/** 回路を開いて、入力を順に操作した記録からチャートを組む */
function relayCases(id: string): { lines: string[]; full: string } {
  const def = DEFS.find((d) => d.id === id);
  if (!def) throw new Error(id);
  const sim = new RelaySim(def, buildCircuit(def.rungs, def.ins.length));
  sim.settle();
  const speed = def.speed ?? 1,
    wall0 = 20000,
    sim0 = sim.t;
  const wallOf = (t: number) => wall0 + (t - sim0) / speed;
  const hist = new Map<string, [number, number][]>();
  for (const q of def.ins) hist.set(`i:${q.id}`, [[wall0 - WIN, sim.inp[q.id]]]);
  for (const [k, r] of Object.entries(sim.R)) hist.set(`r:${k}`, [[wall0 - WIN, +r.a]]);
  for (const e of sim.G.E)
    if (e.k === 'load' && e.ld.kind === 'lamp')
      hist.set(`l:${e.ld.lb}`, [[wall0 - WIN, +loadsOn(sim.G, sim.cs).has(sim.G.E.indexOf(e))]]);
  sim.log = (k, t, v) => {
    const l = hist.get(k);
    if (!l) hist.set(k, [[wallOf(t), v]]);
    else l.push([wallOf(t), v]);
  };
  const rows = (): RelayRow[] => {
    const r: RelayRow[] = [];
    const ev = (k: string) => hist.get(k) ?? [];
    for (const q of def.ins) r.push({ lb: q.lb, k: 'in', ev: ev(`i:${q.id}`) });
    for (const k of Object.keys(sim.R)) r.push({ lb: k, k: 'rel', ev: ev(`r:${k}`) });
    for (const e of sim.G.E)
      if (e.k === 'load' && e.ld.kind === 'lamp') r.push({ lb: e.ld.lb, k: 'out', ev: ev(`l:${e.ld.lb}`) });
    return r;
  };
  const lines: string[] = [];
  let full = '';
  const shot = (tag: string) => {
    const now = wallOf(sim.t);
    for (const w of [120, 640]) {
      const s = relayChart(rows(), now, WIN, w);
      lines.push(line(`${id} ${tag} w${w}`, s));
      if (w === 640) full = s;
    }
  };
  shot('開いた直後');
  def.ins.forEach((q, i) => {
    /* 初めの値を反転し、しばらくして戻す（初めから 1 の入力もある） */
    const v0 = sim.inp[q.id];
    sim.set(q.id, 1 - v0);
    sim.advance(300 + 170 * i);
    shot(`${q.id} 反転`);
    sim.advance(700);
    sim.set(q.id, v0);
    sim.advance(900);
    shot(`${q.id} 戻す`);
  });
  sim.advance(12000);
  shot('窓の外へ流れた後');
  return { lines, full };
}

/* ---------- 論理ゲート ---------- */
const N = 28;
function gateCases(id: string): { lines: string[]; full: string } {
  const c = SAMPLES.find((x) => x.id === id);
  if (!c) throw new Error(id);
  const sim = makeSim(c);
  Object.assign(sim.inp, c.defIn ?? {});
  sim.settle();
  const snap = (): Record<string, Bit> => {
    const o: Record<string, Bit> = {};
    for (const n of c.nodes) if (n.t !== 'j') o[n.id] = sim.val(n.id);
    return o;
  };
  const hist: Record<string, Bit>[] = [];
  const first = snap();
  for (let i = 0; i < N; i++) hist.push(first);
  const run = () => {
    const last = hist[hist.length - 1];
    hist.push(last, last, snap());
    for (let i = 0; i < 60; i++) {
      if (!sim.tick()) break;
      hist.push(snap());
    }
  };
  for (const n of sim.p.inputs) {
    sim.inp[n.id] = (sim.inp[n.id] ? 0 : 1) as Bit;
    run();
  }
  for (const n of sim.p.inputs) {
    sim.inp[n.id] = (sim.inp[n.id] ? 0 : 1) as Bit;
    run();
  }
  const lines: string[] = [];
  let full = '';
  const hs = hist.slice(-N);
  const opts: [string, ChartOpt, boolean][] = [];
  for (const wave of ['sq', 'tr', 'fill', 'num'] as Wave[])
    opts.push([`${wave} 01`, { w: 640, nt: '01', wave, sel: null, hov: null }, false]);
  opts.push(['sq LH 途中の信号 選択 指す', { w: 400, nt: 'LH', wave: 'sq', sel: 5, hov: 9 }, true]);
  opts.push(['num LH 狭い', { w: 100, nt: 'LH', wave: 'num', sel: 3, hov: 3 }, true]);
  for (const [tag, o, mid] of opts) {
    const r = gateChart(chartRows(c, mid), hs, o);
    lines.push(line(`${id} ${tag}`, r.svg), `${id} ${tag} geo ${JSON.stringify(r.geo)}`);
    if (!full) full = r.svg;
  }
  lines.push(
    `${id} hazards ${JSON.stringify(
      hazards(
        hs,
        sim.p.outputs.map((n) => n.id),
      ),
    )}`,
  );
  return { lines, full };
}

describe('タイミングチャートの SVG', () => {
  it('リレー回路', async () => {
    const out: string[] = [];
    let readable = '';
    for (const d of DEFS) {
      const r = relayCases(d.id);
      out.push(...r.lines);
      if (d.id === 'tff') readable = r.full;
    }
    await expect(`${out.join('\n')}\n\n${readable}\n`).toMatchFileSnapshot(snapPath('chart', 'relay-logic'));
  });
  it('論理ゲート', async () => {
    const out: string[] = [];
    let readable = '';
    for (const c of SAMPLES) {
      const r = gateCases(c.id);
      out.push(...r.lines);
      if (c.id === 'dff') readable = r.full;
    }
    await expect(`${out.join('\n')}\n\n${readable}\n`).toMatchFileSnapshot(snapPath('chart', 'logic-gates'));
  });
});
