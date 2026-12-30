/** 遅いテストの所要時間の目安 [秒] */
export const WEIGHTS: Record<string, number> = {
  'test/scripts/heavy-lock.test.ts': 16.1,
  'test/fm-radio.test.ts': 13.1,
  'test/scripts/repo-lock.test.ts': 10.0,
  'test/snapshot/calc-3.test.ts': 9.2,
  'test/signal-intersection.test.ts': 8.9,
  'test/battery.test.ts': 8.9,
  'test/geyser.test.ts': 8.6,
  'test/roundabout.test.ts': 6.3,
  'test/road-curve.test.ts': 6.2,
  'test/vvvf-brake.test.ts': 6.0,
  'test/train-signal.test.ts': 6.0,
  'test/scripts/headless.test.ts': 5.7,
  'test/wire-heating.test.ts': 5.4,
  'test/cassette-tape.test.ts': 5.2,
  'test/scripts/local-checks.test.ts': 5.0,
  'test/am-radio-detect.test.ts': 4.9,
  'test/lib/card-art.test.ts': 4.9,
  'test/halo-figure.test.ts': 4.8,
  'test/movable-bridge.test.ts': 4.7,
  'test/gps.test.ts': 4.6,
  'test/snow-crystal.test.ts': 4.5,
  'test/abs.test.ts': 4.1,
  'test/image-file-error.test.ts': 4.0,
  'test/elevator.test.ts': 3.8,
  'test/lib/db-complex.test.ts': 3.8,
  'test/vvvf-inverter.test.ts': 3.8,
  'test/analog-tv.test.ts': 3.5,
  'test/snapshot/fig-3.test.ts': 3.5,
  'test/sky-color.test.ts': 3.4,
  'test/am-radio-link.test.ts': 3.3,
};

export interface ShardFile {
  path: string;
  project: string;
}

/** 重いファイルから、合計時間の短い組へ入れる */
export function splitShards<T extends ShardFile>(files: readonly T[], count: number): T[][] {
  const shards: T[][] = Array.from({ length: count }, () => []);
  const totals = Array.from({ length: count }, () => 0);
  const weight = (f: T) => WEIGHTS[f.path] ?? 0.45;
  const key = (f: T) => `${f.project}\0${f.path}`;
  for (const f of [...files].sort(
    (a, b) => weight(b) - weight(a) || (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0),
  )) {
    const i = totals.indexOf(Math.min(...totals));
    shards[i].push(f);
    totals[i] += weight(f);
  }
  return shards;
}
