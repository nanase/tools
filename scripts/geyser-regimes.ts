/**
 * 間欠泉のページの「熱と水の地図」の格子点を測る。熱と水の量の組み合わせごとにモデルを動かし、3 回噴くか、
 * 変わらなくなるまで続けて、温泉の種類（KINDS の番号）と噴出の間隔 [分] を src/tools/geyser/regimes.json に書く。
 * 使い方: bun run data:geyser-regimes（8 本で並べて 1 分ほど）
 */
import { writeFileSync } from 'node:fs';
import { isMainThread, parentPort, Worker } from 'node:worker_threads';
import { CELLS, HEAT, INFLOW } from '../src/tools/geyser/range';
import { measure } from './lib/geyser-regime';

const WORKERS = 8;
const measureAt = (i: number): [number, number] =>
  measure(INFLOW.value((i % CELLS) / (CELLS - 1)), HEAT.value(Math.floor(i / CELLS) / (CELLS - 1)));

/** 配る順。水が少ないほど溜まるまでが長いので、水の少ない列から配る */
const nth = (k: number): number => (k % CELLS) * CELLS + Math.floor(k / CELLS);

if (!isMainThread) {
  parentPort?.on('message', (i: number) => parentPort?.postMessage([i, measureAt(i)]));
} else {
  const cells: [number, number][] = [];
  let next = 0;
  /* 格子点ごとに掛かる時間が大きく違うので、手の空いた順に渡す */
  await Promise.all(
    Array.from(
      { length: WORKERS },
      () =>
        new Promise<void>((done, fail) => {
          const w = new Worker(new URL(import.meta.url)),
            give = (): void => {
              if (next < CELLS * CELLS) w.postMessage(nth(next++));
              else w.terminate().then(() => done(), fail);
            };
          w.on('message', ([i, cell]: [number, [number, number]]) => {
            cells[i] = cell;
            give();
          });
          w.on('error', fail);
          give();
        }),
    ),
  );
  const lines = cells.map((c) => `  [${c.join(', ')}]`);
  writeFileSync(new URL('../src/tools/geyser/regimes.json', import.meta.url), `[\n${lines.join(',\n')}\n]\n`);
}
