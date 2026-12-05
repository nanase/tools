/**
 * 曲を 1 つ書き出して確かめる: bun scripts/fm-songs/write.ts <id> [--parts]
 * scripts/fm-songs/<id>.ts の default（SMF のバイト列を返す関数）を src/tools/fm-synthesizer/songs/<id>.mid に書き、check.ts で鳴らす
 */
import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const [id, ...rest] = process.argv.slice(2);
if (!id) throw new Error('曲の id を渡してください');
const mod = (await import(`./${id}.ts`)) as { default: () => Uint8Array };
const out = new URL(`../../src/tools/fm-synthesizer/songs/${id}.mid`, import.meta.url);
writeFileSync(out, mod.default());
const p = spawnSync('bun', [fileURLToPath(new URL('check.ts', import.meta.url)), fileURLToPath(out), ...rest], {
  stdio: 'inherit',
});
process.exit(p.status ?? 0);
