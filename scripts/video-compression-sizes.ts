/**
 * 動画の圧縮のページの「場面ごとのデータ量」の表（src/tools/video-compression/sizes.json）を作る。
 * 使い方: bun run data:video-compression-sizes
 * 場面 × 書き方 × 画質 × I フレームの間隔のすべてを計算し、40 コマの合計のバイト数を書く。
 * 場面ごとに自分を子プロセスで起こして、並べて計算する。書いた後の改行は bunx biome check --write で整える
 */
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { fromRgba, METHODS, type Pic } from '../src/tools/video-compression/codec';
import { jobsOf, runJob } from '../src/tools/video-compression/job';
import {
  CLIP_N,
  type ClipId,
  compose,
  GOPS,
  H,
  PER_ROW,
  SCENES,
  type SceneId,
  STEPS,
  sceneOf,
  W,
} from '../src/tools/video-compression/scenes';

const DIR = new URL('../src/tools/video-compression/', import.meta.url);
async function load(id: ClipId): Promise<Pic[]> {
  const im = sharp(fileURLToPath(new URL(`clip/${id}.webp`, DIR))),
    out: Pic[] = [];
  for (let i = 0; i < CLIP_N[id]; i++) {
    const at = { left: (i % PER_ROW) * W, top: Math.floor(i / PER_ROW) * H, width: W, height: H };
    out.push(fromRgba(await im.clone().extract(at).ensureAlpha().raw().toBuffer(), W, H));
  }
  return out;
}
/** 場面 1 つ分。書き方 → 画質 → I フレームの間隔（コマごとに書くなら 1 つだけ）の順の表 */
async function sizes(v: SceneId): Promise<Record<string, number[][]>> {
  const src = compose(v, await Promise.all((sceneOf(v)?.clips ?? []).map(load))),
    total = (m: (typeof METHODS)[number], step: number, gop: number): number => {
      let bits = 0;
      for (const j of jobsOf(src, m, step, gop)) for (const d of runJob(j)) bits += d.coded.bits;
      return Math.round(bits / 8);
    };
  return Object.fromEntries(
    METHODS.map((m) => [m, STEPS.map((s) => (m === 'intra' ? [1] : [...GOPS]).map((g) => total(m, s, g)))]),
  );
}

const [only] = process.argv.slice(2);
if (only) process.stdout.write(JSON.stringify(await sizes(only as SceneId)));
else {
  const out: Record<string, unknown> = {},
    queue = SCENES.map((s) => s.v),
    one = async (): Promise<void> => {
      for (let v = queue.shift(); v; v = queue.shift()) {
        const p = spawn(process.execPath, [fileURLToPath(import.meta.url), v], {
          stdio: ['ignore', 'pipe', 'inherit'],
        });
        let s = '';
        for await (const b of p.stdout) s += b;
        out[v] = JSON.parse(s);
        console.log(v);
      }
    };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(8, availableParallelism() - 2)) }, one));
  const body = SCENES.map((s) => `  "${s.v}": ${JSON.stringify(out[s.v])}`).join(',\n');
  writeFileSync(new URL('sizes.json', DIR), `{\n${body}\n}\n`);
}
