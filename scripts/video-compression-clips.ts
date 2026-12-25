/**
 * 動画の圧縮のページの素材（src/tools/video-compression/clip/*.webp）を作る。
 * 使い方: bun run data:video-compression-clips [素材の名前…]
 * 元の動画は米国国立公園局のサイトから、使う所だけを ffmpeg で読む（出典は src/tools/video-compression/SOURCES.md）。
 * 1 秒 15 コマで取り出したコマを、横 5 コマずつ 1 枚に並べる。作り直したら data:video-compression-sizes も流す
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, statSync } from 'node:fs';
import sharp from 'sharp';
import { CLIP_N, type ClipId, FPS, H, PER_ROW, W } from '../src/tools/video-compression/scenes';

const GRCA = 'https://www.nps.gov/nps-audiovideo/audiovideo/',
  YELL = 'https://www.nps.gov/nps-audiovideo/legacy/yell/';
/** 元の動画と、使う所の始まり（秒） */
const FROM: Readonly<Record<ClipId, readonly [url: string, start: number]>> = {
  loco: [`${GRCA}acf062ae-25e0-473c-9a5f-56871b2fab921080p.mp4`, 16.3],
  wolf: [`${YELL}D7BDFCFA-155D-451F-67A2FC9E5B5D6130/yell-Wolves00102MTS1_1280x720.mp4`, 4.2],
  sheep: [`${GRCA}919664dd-b22a-4e77-a318-513dda6de6a31080p.mp4`, 2.5],
  snow: [`${YELL}47CBB38B-155D-451F-671F7E8EB4CBBAAF/yell-Snow00472MTS_1280x720.mp4`, 2],
  rapids: [`${GRCA}a7a63aa1-c522-406e-83d5-b2c5cdf86a7c1080p.mp4`, 2],
  air: [`${GRCA}dd173aa9-0077-4e40-9438-8c7c81c169c31080p.mp4`, 5.3],
  bison: [`${YELL}FDC8AC8C-155D-451F-6709D7392955B151/yell-341A2698MOV_1280x720.mp4`, 3],
};
const OUT = new URL('../src/tools/video-compression/clip/', import.meta.url).pathname;

const ids = process.argv.slice(2);
mkdirSync(OUT, { recursive: true });
for (const [id, n] of Object.entries(CLIP_N) as [ClipId, number][]) {
  if (ids.length && !ids.includes(id)) continue;
  const [url, start] = FROM[id],
    filter = [
      `fps=${FPS}`,
      `scale=${W}:${H}:force_original_aspect_ratio=increase:flags=lanczos`,
      `crop=${W}:${H}`,
      `tile=${PER_ROW}x${n / PER_ROW}`,
    ].join(','),
    r = spawnSync(
      'ffmpeg',
      [
        ...['-v', 'error', '-ss', String(start), '-i', url],
        ...['-vf', filter, '-frames:v', '1', '-f', 'image2pipe', '-c:v', 'png', '-'],
      ],
      { maxBuffer: 1 << 28 },
    );
  if (r.status) throw new Error(`${id}: ${r.stderr}`);
  await sharp(r.stdout).webp({ quality: 82, effort: 4 }).toFile(`${OUT}${id}.webp`);
  console.log(id, `${Math.round(statSync(`${OUT}${id}.webp`).size / 1024)} KB`);
}
