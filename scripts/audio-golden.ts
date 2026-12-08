/**
 * ページが実際に鳴らす音を記録し、前後で比べる（音の出力の固定）。音の配線を組み直す前に記録しておき、組み直した後に比べる。
 * 使い方は DEVELOPMENT.md の「音の出力の固定」
 *
 *   bun run dev                                          # 別の端末で開発サーバを起動しておく
 *   bun run audio-golden save <保存先> [場面…]            記録する。保存先は空か、まだないフォルダ
 *   bun run audio-golden <保存先> [場面…]                 もう一度記録して、保存先と比べる
 *   bun run audio-golden uncovered                        音を出すのに場面のないページを出す（ブラウザは使わない）
 *     --base http://127.0.0.1:4321   開く先（開発サーバか、bun run preview）
 *     --par 2      同時に開く場面の数（既定は 1。音は実時間で鳴るので、増やすと負荷で音が崩れることがある）
 *     --wav        左右の PCM を 16 ビットの WAV にして保存先（比べるときは --out の先）へ書く
 *     --out <dir>  比べたときの記録も残す
 *
 * 場面は scripts/loudness-scenes.ts と同じ。ヘッドレスの Edge（なければ環境変数 BROWSER のブラウザ）で開き、
 * AudioContext の出口の手前に挟んだ AudioWorklet（scripts/audio-tap.ts）で左右の PCM を取り出し、
 * 聞こえの大きさ（LUFS）とスペクトルの包絡（1/3 オクターブごとの dB）にして保存する。
 * 本物の AudioContext は実時間で鳴るので、PCM は回ごとに揺れる。揺れを減らすため、次の 3 つを固定する
 * - Math.random を種付きにする（scripts/behavior-page.ts の prelude と同じ式、同じ種）
 * - 日時を 2026-01-01 09:00 JST から始める（進む速さは実時間）
 * - 時間帯を日本時間にする
 * ページの時計は止められない（AudioContext の時計は音声のスレッドが実時間で進める）ので、behavior の仮想時間は使わない
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { analyze, compare, decodePcm, type Feature, toleranceOf } from './audio-analysis';
import { cdp, openTab, playScene } from './audio-scene';
import { type Block, freezeDate, type PcmDump, seedRandom, tap, tapProcessor } from './audio-tap';
import { launchHeadless } from './headless';
import { integrated } from './loudness-meter';
import { SCENES } from './loudness-scenes';

/** 乱数の種 */
const SEED = 1;
/** 日時の始まり（2026-01-01 00:00 UTC = 09:00 JST）[ms] */
const EPOCH_MS = 1767225600000;

/* ---------- 引数 ---------- */
function usage(msg?: string): never {
  if (msg) console.error(msg);
  console.error(
    '使い方:\n  bun run audio-golden save <保存先> [場面…]\n  bun run audio-golden <保存先> [場面…] [--out <dir>]\n  bun run audio-golden uncovered\n  共通: [--base URL] [--par N] [--wav]',
  );
  process.exit(2);
}
const args = process.argv.slice(2);
const opt = (k: string) => {
  const i = args.indexOf(k);
  if (i < 0) return undefined;
  const v = args[i + 1];
  if (v === undefined) usage(`${k} の値がありません`);
  args.splice(i, 2);
  return v;
};
const flag = (k: string) => {
  const i = args.indexOf(k);
  if (i >= 0) args.splice(i, 1);
  return i >= 0;
};
const base = (opt('--base') ?? 'http://127.0.0.1:4321').replace(/\/$/, ''),
  par = Number(opt('--par') ?? 1),
  outOpt = opt('--out'),
  wavOpt = flag('--wav');
if (!Number.isInteger(par) || par < 1) usage('--par には 1 以上の整数を渡してください');
if (wavOpt && outOpt === undefined && args[0] !== 'save')
  usage('--wav は、比べるときは --out と合わせて渡してください（WAV の書き先がありません）');

if (args[0] === 'uncovered') {
  const { uncovered } = await import('./audio-pages');
  const list = uncovered(Object.keys(SCENES), (n) => SCENES[n]?.page ?? n);
  console.log(`音を出すのに場面のないページ ${list.length} 件`);
  for (const [p, files] of list) console.log(`${p.padEnd(18)}${files.join('、')}`);
  process.exit(0);
}

const saving = args[0] === 'save';
if (saving) args.shift();
const dirArg = args.shift();
if (!dirArg) usage();
const dir = resolve(dirArg);
for (const p of args)
  if (!SCENES[p]) usage(`${p} の場面がありません。scripts/loudness-scenes.ts の SCENES に足してください`);
if (saving) {
  if (existsSync(dir) && (!statSync(dir).isDirectory() || readdirSync(dir).length > 0))
    usage(`保存先が空のフォルダではありません: ${dir}`);
} else {
  if (!existsSync(join(dir, 'scenes.json'))) usage(`記録がありません: ${join(dir, 'scenes.json')}`);
  if (outOpt && resolve(outOpt) === dir) usage('--out には保存先と別のフォルダを渡してください');
}
const baseScenes: string[] = saving ? [] : JSON.parse(readFileSync(join(dir, 'scenes.json'), 'utf8'));
for (const p of args) if (!saving && !baseScenes.includes(p)) usage(`${p} の記録が保存先にありません`);
const scenes = args.length ? args : saving ? Object.keys(SCENES) : baseScenes.filter((p) => SCENES[p]);
if (!(await fetch(`${base}/tools/`).catch(() => null))?.ok)
  throw new Error(`${base}/tools/ が開けません。bun run dev で開発サーバを起動してください`);

/* ---------- 記録する ---------- */
const { port, close } = launchHeadless('audio-golden', [
  '--autoplay-policy=no-user-gesture-required',
  '--window-size=1400,1000',
]);
await cdp(port);

/** 16 ビットのステレオ WAV */
function wav(l: Float32Array, r: Float32Array, fs: number): Buffer {
  const n = l.length,
    b = Buffer.alloc(44 + n * 4);
  b.write('RIFF', 0);
  b.writeUInt32LE(36 + n * 4, 4);
  b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(2, 22);
  b.writeUInt32LE(fs, 24);
  b.writeUInt32LE(fs * 4, 28);
  b.writeUInt16LE(4, 32);
  b.writeUInt16LE(16, 34);
  b.write('data', 36);
  b.writeUInt32LE(n * 4, 40);
  const s16 = (v: number) => Math.max(-32768, Math.min(32767, Math.round(v * 32768)));
  for (let i = 0; i < n; i++) {
    b.writeInt16LE(s16(l[i] as number), 44 + i * 4);
    b.writeInt16LE(s16(r[i] as number), 46 + i * 4);
  }
  return b;
}

/** 1 つの場面を鳴らして、特徴と PCM の大きさを返す。AudioContext が複数あれば、いちばん大きいものを採る */
async function record(name: string): Promise<{ f: Feature; wav: Buffer | null; pcmBytes: number; ms: number }> {
  const t0 = Date.now(),
    sc = SCENES[name] as NonNullable<(typeof SCENES)[string]>,
    tab = await openTab(port);
  try {
    await playScene(
      tab,
      base,
      name,
      sc,
      [
        `(${seedRandom.toString()})(${SEED})`,
        `(${freezeDate.toString()})(${EPOCH_MS})`,
        `(${tap.toString()})(${JSON.stringify(tapProcessor(true))}, true)`,
      ],
      { timezone: 'Asia/Tokyo' },
    );
    const ctxs = await tab.run<Block[][]>('window.__lu.take()');
    let best = -1,
      bestI = Number.NEGATIVE_INFINITY;
    for (const [i, b] of ctxs.entries()) {
      const v = integrated(b.map((x) => x[0]));
      if (best < 0 || v > bestI) [best, bestI] = [i, v];
    }
    const dump = best < 0 ? null : await tab.run<PcmDump | null>(`window.__lu.takePcm(${best})`);
    const [l, r] = dump ? decodePcm(dump.b64, dump.n) : [new Float32Array(0), new Float32Array(0)];
    const f = analyze(l, r, dump?.fs ?? 48000);
    return {
      f,
      wav: wavOpt && dump ? wav(l, r, dump.fs) : null,
      pcmBytes: l.length * 8,
      ms: Date.now() - t0,
    };
  } finally {
    await tab.close();
  }
}

const outDir = saving ? dir : outOpt ? resolve(outOpt) : null;
if (outDir) mkdirSync(outDir, { recursive: true });
const f2 = (v: number | null, w = 6) => (v === null ? '—'.padStart(w) : (v >= 0 ? '+' : '') + v.toFixed(2)).padStart(w);
const started = Date.now();
const queue = [...scenes],
  done: string[] = [],
  times: [string, number][] = [];
let same = 0,
  changed = 0,
  failed = 0,
  pcmTotal = 0,
  fileTotal = 0;
const worst = { lufs: 0, band: 0, spread: 0, active: 0, peak: 0 };
const bump = (k: keyof typeof worst, v: number) => {
  if (Math.abs(v) > Math.abs(worst[k])) worst[k] = v;
};

await Promise.all(
  Array.from({ length: Math.min(par, queue.length) }, async () => {
    for (let name = queue.shift(); name; name = queue.shift()) {
      const r = await record(name).catch((e: unknown) => {
        console.log(`── 記録できません ${name}: ${String(e).slice(0, 300)}`);
        failed++;
        return null;
      });
      if (!r) continue;
      times.push([name, r.ms]);
      pcmTotal += r.pcmBytes;
      done.push(name);
      const json = `${JSON.stringify(r.f)}\n`;
      if (outDir) {
        writeFileSync(join(outDir, `${name}.json`), json);
        fileTotal += Buffer.byteLength(json);
        if (r.wav) {
          writeFileSync(join(outDir, `${name}.wav`), r.wav);
          fileTotal += r.wav.length;
        }
      }
      const sec = `${(r.ms / 1000).toFixed(0)} 秒`;
      if (saving) {
        console.log(`${name.padEnd(30)}${sec}  ${r.f.lufs === null ? '無音' : `${r.f.lufs.toFixed(1)} LUFS`}`);
        continue;
      }
      let d: ReturnType<typeof compare>;
      try {
        const before = JSON.parse(readFileSync(join(dir, `${name}.json`), 'utf8')) as Feature;
        d = compare(before, r.f, toleranceOf(name));
      } catch (e) {
        console.log(`── 比べられません ${name}: ${String(e).slice(0, 300)}`);
        failed++;
        continue;
      }
      bump('lufs', d.lufs ?? 0);
      bump('band', d.band.db);
      bump('spread', d.spread);
      bump('active', d.active);
      bump('peak', d.peak);
      const line = `${name.padEnd(30)}LUFS ${f2(d.lufs)}  帯域 ${f2(d.band.db)}（${Math.round(d.band.hz)} Hz）  分布 ${f2(d.spread)}  ピーク ${f2(d.peak)}  ${sec}`;
      if (d.issues.length) {
        changed++;
        console.log(`${line}  差あり`);
        for (const s of d.issues.slice(0, 8)) console.log(`    ${s}`);
        if (d.issues.length > 8) console.log(`    … 残り ${d.issues.length - 8} 件`);
      } else {
        same++;
        console.log(`${line}  一致`);
      }
    }
  }),
);
close();

if (outDir) {
  const names = done.sort();
  writeFileSync(join(outDir, 'scenes.json'), `${JSON.stringify(names)}\n`);
}
times.sort((a, b) => b[1] - a[1]);
const mb = (b: number) => (b < 1024 * 1024 ? `${(b / 1024).toFixed(0)} KB` : `${(b / 1024 / 1024).toFixed(1)} MB`);
console.log(
  `\n${scenes.length} 場面 ${((Date.now() - started) / 60000).toFixed(1)} 分（同時に ${par}）。遅い順: ${times
    .slice(0, 3)
    .map(([p, ms]) => `${p} ${(ms / 1000).toFixed(0)} 秒`)
    .join('、')}`,
);
console.log(`取り出した PCM ${mb(pcmTotal)}${outDir ? `、保存した記録 ${mb(fileTotal)}` : ''}`);
if (saving) {
  console.log(`記録 ${done.length} 場面を ${dir} へ保存しました${failed ? `（記録できない場面 ${failed}）` : ''}`);
  process.exit(failed ? 1 : 0);
}
console.log(
  `最大の差: LUFS ${f2(worst.lufs)}、帯域 ${f2(worst.band)} dB、分布 ${f2(worst.spread)}、音のある区間 ${f2(worst.active)}、ピーク ${f2(worst.peak)}`,
);
const fresh = Object.keys(SCENES).filter((p) => !baseScenes.includes(p));
if (!args.length && fresh.length) console.log(`基準の記録にないので比べていない場面: ${fresh.join(' ')}`);
console.log(`一致 ${same}、差あり ${changed}、記録できない ${failed}`);
process.exit(changed || failed ? 1 : 0);
