/**
 * 多数の天体の計算の Worker。同じファイルで、計算役・手伝い・エネルギーを数える役のどれにもなる。
 * - 計算役: {k:'load'} で状態を受け、{k:'to'} で目標の時刻まで進めて Snap を返す（届いた順に 1 つずつ）
 * - 補助: {k:'helper', port} でポートを受け取り、計算役からの処理（木の加速度・星の移動）を担当する
 * - エネルギー: {k:'E'} で質量のある天体の全エネルギーを数えて返す
 */
import { type EnergyJob, Engine, energyOf, helper, type Mode, type Payload, snapOf } from './engine';

export type ToWorker =
  | { k: 'load'; gen: number; mode: Mode; S: Payload; E0?: number; E0t?: number }
  | { k: 'to'; gen: number; t: number; budget: number }
  | { k: 'helper'; port: MessagePort }
  | { k: 'ports'; ports: MessagePort[] }
  | EnergyJob;

/** エネルギーの答え */
export interface EnergyReply {
  k: 'E';
  tag: 'base' | 'cur';
  gen: number;
  t: number;
  E: number;
}

const E = new Engine();
type Job = Extract<ToWorker, { k: 'load' } | { k: 'to' }>;
const Q: Job[] = [];
let busy = false;

async function pump(): Promise<void> {
  busy = true;
  for (let d = Q.shift(); d; d = Q.shift()) {
    try {
      if (d.k === 'load') await E.load(d.mode, d.S, d.E0, d.E0t);
      else await E.to(d.t, d.budget);
      const s = snapOf(E, d.gen);
      if (s) postMessage(s, { transfer: [s.x.buffer, s.v.buffer] });
    } catch (err) {
      postMessage({ err: String((err as Error)?.stack ?? err), gen: d.gen });
    }
  }
  busy = false;
}

self.onmessage = (e: MessageEvent<ToWorker>) => {
  const d = e.data;
  if (d.k === 'helper') helper(d.port);
  else if (d.k === 'ports') E.setPorts(d.ports);
  else if (d.k === 'E') postMessage({ k: 'E', tag: d.tag, gen: d.gen, t: d.t, E: energyOf(d) } satisfies EnergyReply);
  else {
    Q.push(d);
    if (!busy) void pump();
  }
};
