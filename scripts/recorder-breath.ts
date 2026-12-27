/**
 * src/tools/recorder/breath.ts（運指ごとの、ちょうどの高さで鳴る口の圧力）を作る。
 * bun run data:recorder-breath で実行する（数十秒かかる）。管の寸法（body.ts・bore.ts）・運指（fingers.ts）・
 * 発音のモデル（flute.ts・tone.ts）を変えたら作り直す。
 *
 * 圧力を 5 % 刻みで上げながら鳴る高さを測り、ずれが小さく、低い音ほど弱い息になり、息を 2 割ほど強めても
 * 弱めても別の音へ移らない圧力を選ぶ。最後に、その前後の細かい刻みでずれの最も小さい値にする
 */
import { writeFileSync } from 'node:fs';
import { hz } from '../src/tools/recorder/bore';
import { type Sys, table } from '../src/tools/recorder/fingers';
import { Shadow } from '../src/tools/recorder/shadow';
import { LOW, TOP, type Tone, tone } from '../src/tools/recorder/tone';
import { biomeFormat } from './lib/emit';

/** 息を強めていく目安の両端 [Pa] */
const SOFT = 80,
  HARD = 800;
/** ずれの大きさ [セント]。鳴らなければ大きな値 */
function error(t: Tone, p: number, f: number): number {
  const s = new Shadow();
  s.set(t, p);
  for (let k = 0; k < 14; k++) s.run(0.012);
  return s.f ? Math.abs(1200 * Math.log2(s.f / f)) : 999;
}
function breathOf(sys: Sys, m: number): [number, number] {
  const t = tone(sys, table(sys)[m]),
    f = hz(m),
    aim = SOFT * (HARD / SOFT) ** ((m - LOW) / (TOP - LOW));
  let best: [number, number] = [0, 999],
    cost = Number.POSITIVE_INFINITY;
  for (let p = 44; p < 950; p *= 1.05) {
    const e = error(t, p, f);
    if (e > 60) continue;
    const c =
      e +
      Math.abs(Math.log(p / aim)) * 4 +
      (error(t, p * 0.82, f) > 60 ? 14 : 0) +
      (error(t, p * 1.22, f) > 60 ? 14 : 0);
    if (c < cost) {
      cost = c;
      best = [p, e];
    }
  }
  if (!best[0]) throw new Error(`${sys} の ${m} が鳴りません`);
  const p0 = best[0];
  for (const q of [0.97, 0.985, 1.015, 1.03]) {
    const e = error(t, p0 * q, f);
    if (e < best[1]) best = [p0 * q, e];
  }
  return best;
}
const out: Record<Sys, Record<number, number>> = { b: {}, g: {} };
for (const sys of ['b', 'g'] as const) {
  const log: string[] = [];
  for (let m = LOW; m <= TOP; m++) {
    const [p, e] = breathOf(sys, m);
    out[sys][m] = Math.round(p);
    log.push(`${m}:${Math.round(p)} Pa/${e.toFixed(0)}`);
  }
  console.log(sys, log.join(' '));
}
const file = new URL('../src/tools/recorder/breath.ts', import.meta.url);
writeFileSync(
  file,
  `/** その運指がちょうどの高さで鳴る口の圧力 [Pa]（モデルで求めた値）。scripts/recorder-breath.ts で作る（直接編集しない） */
import type { Sys } from './fingers';

export const BREATH: Readonly<Record<Sys, Readonly<Record<number, number>>>> = ${JSON.stringify(out)};
`,
);
biomeFormat([file]);
