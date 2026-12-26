/**
 * 圧縮したファイルを自作の復号と ffmpeg の両方で読み、元の標本と比べる。
 *
 *   bun src/tools/flac/check-files.ts [RFC 9639 のテキスト]
 *
 * build.ts で重ねた後の、リポジトリの写しで動かす。合成音 9 種 × 設定 11 通りの 99 ファイル。
 * RFC のテキスト（https://www.rfc-editor.org/rfc/rfc9639.txt）を渡すと、付録 D の例 3 つも読む。
 * 検査値（CRC-8・CRC-16・MD5）が合わなければ、decode が例外を投げる。
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type MusicName, makeMusic } from '@lib/audio/sample-music';
import { mulberry32 } from '@lib/num/rng';
import { decode, encode, type Method } from './codec';

const FS = 44100,
  N = FS * 3,
  dir = mkdtempSync(join(tmpdir(), 'flac-check-')),
  to16 = (x: ArrayLike<number>) => Int32Array.from({ length: x.length }, (_, i) => Math.max(-32768, Math.min(32767, Math.round(x[i] * 32767)))),
  sounds: Record<string, Int32Array[]> = {};
for (const m of ['mix', 'drums', 'pluck', 'pad'] as MusicName[]) sounds[m] = makeMusic(m, FS, 3).map(to16);
sounds.sine = [Int32Array.from({ length: N }, (_, i) => Math.round(20000 * Math.sin((2 * Math.PI * 440 * i) / FS)))];
const rnd = mulberry32(5);
sounds.noise = [Int32Array.from({ length: N }, () => Math.floor(rnd() * 65536) - 32768)];
sounds.zero = [new Int32Array(N)];
/* 両端の値を行き来する、左右が逆の音 */
sounds.edge = [0, 1].map((c) => Int32Array.from({ length: N }, (_, i) => ((i + c) % 2 ? 32767 : -32768)));
/* ブロックの長さで割り切れない短い音 */
sounds.short = [sounds.sine[0].slice(0, 4099)];

const cases: [Method, number][] = [
  ...[0, 1, 2, 3, 4].map((order): [Method, number] => [{ kind: 'fixed', order }, 4096]),
  ...[8, 32].map((order): [Method, number] => [{ kind: 'lpc', order }, 4096]),
  ...[64, 1000, 4096, 16384].map((block): [Method, number] => [{ kind: 'auto' }, block]),
];
let files = 0,
  bad = 0;
for (const [name, ch] of Object.entries(sounds))
  for (const [method, block] of cases) {
    const b = encode(ch, { fs: FS, block, method, pair: true }).bytes,
      own = decode(b).ch,
      path = join(dir, 'a.flac');
    await Bun.write(path, b);
    const p = Bun.spawnSync(['ffmpeg', '-v', 'error', '-i', path, '-f', 's16le', '-']),
      pcm = new Int16Array(new Uint8Array(p.stdout).buffer),
      err = p.stderr.toString().trim();
    let miss = pcm.length === ch[0].length * ch.length ? 0 : 1;
    ch.forEach((c, k) => {
      for (let i = 0; i < c.length; i++) if (c[i] !== own[k][i] || c[i] !== pcm[i * ch.length + k]) miss++;
    });
    files++;
    if (miss || err) {
      bad++;
      console.log('NG', name, JSON.stringify(method), block, miss, err);
    }
  }
rmSync(dir, { recursive: true, force: true });
console.log(`ファイル ${files}・不一致 ${bad}`);

if (process.argv[2]) {
  const lines = (await Bun.file(process.argv[2]).text()).split('\n');
  for (const [a, b] of [
    [3158, 3166],
    [3369, 3391],
    [3941, 3951],
  ]) {
    const hex = [...lines.slice(a, b).join('\n').matchAll(/^\s+[0-9a-f]{8}: ((?:[0-9a-f]{4} ?|[0-9a-f]{2} ?)+)/gm)].map((m) => m[1].replace(/ /g, '')).join(''),
      d = decode(Uint8Array.from(hex.match(/../g) ?? [], (x) => Number.parseInt(x, 16)));
    console.log(`RFC の例 ${hex.length / 2} バイト・${d.fs} Hz・${d.ch.length} ch・${d.ch[0].length} 標本`);
  }
}
if (bad) process.exit(1);
