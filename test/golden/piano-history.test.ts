/**
 * 過去のピアノの音（public/piano-history/）の波形の記録と、一番新しいバージョンと今の「ピアノ」の音の比較
 */
import { readFileSync, writeSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { parseBoard } from '../../src/lib/acoustics/piano/board-data';
import { NO_DAMPER } from '../../src/lib/acoustics/piano/model';
import { pianoTypeOf } from '../../src/lib/acoustics/piano/strings';
import { reverbSpec, roomOf } from '../../src/lib/audio/reverb';
import { VERSIONS } from '../../src/tools/piano/history/versions';
import type { Host } from '../../src/tools/piano/history/voice';
import { DIST, UNI, VEL } from '../../src/tools/piano/params';
import { pieceOf, playEvents } from '../../src/tools/piano/score';
import { hammerSpeed } from '../../src/tools/piano/velocity';
import { FS, rms } from '../helpers/audio';
import { expectAudio } from './pcm';
import { Worklet } from './worklet-scope';

type Synth = (m: unknown) => void;
const g = globalThis as unknown as { onmessage: ((e: { data: unknown }) => void) | null; self: unknown };
/** 読み込むと onmessage を置く Worker のファイルを読み、指示を受ける関数を返す */
async function loadSynth(load: () => Promise<unknown>): Promise<Synth> {
  g.onmessage = null;
  await load();
  const f = g.onmessage as ((e: { data: unknown }) => void) | null;
  if (!f) throw new Error('Worker が onmessage を置いていない');
  return (data) => f({ data });
}
const file = (id: string, f: string) => pathToFileURL(`public/piano-history/${id}/${f}.js`).href;
const bin = new Uint8Array(readFileSync('public/piano/concert.bin')).buffer;

const hosts = new Map<string, Host>(),
  synths = new Map<string, Synth>();
beforeAll(async () => {
  vi.stubGlobal('self', globalThis);
  vi.stubGlobal('postMessage', () => undefined);
  for (const { id } of VERSIONS) {
    hosts.set(id, (await import(/* @vite-ignore */ file(id, 'host'))) as Host);
    await import(/* @vite-ignore */ file(id, 'worklet'));
    synths.set(id, await loadSynth(() => import(/* @vite-ignore */ file(id, 'synth'))));
  }
});

/** 鍵 45・69 を続けて打ち、低いほうを途中で離した 0.5 秒 */
function play(
  host: Pick<Host, 'NO_DAMPER' | 'room' | 'piano'>,
  synth: Synth,
  name: string,
  room: string,
  dist: number,
): Float32Array[] {
  const w = new Worklet(name, FS),
    { node, synth: spec } = host.piano('concert', FS, bin);
  synth({ type: 'port', port: { postMessage: (m: unknown) => w.send(structuredClone(m)) } });
  for (const m of node) w.send(structuredClone(m));
  w.send(host.room(room, dist));
  for (const m of spec) synth(m);
  [45, 69].forEach((key, i) => {
    const free = new Uint8Array(88);
    for (const k of [45, 69].slice(0, i + 1)) free[k - 21] = 1;
    free.fill(1, host.NO_DAMPER - 21);
    synth({ type: 'strike', id: i + 1, key, v: 2.5, soft: false, thump: 1, free, at: 0.02 + 0.1 * i, gen: 0 });
  });
  w.send({ type: 'release', at: 0.3, key: 45, n: 2, contact: false });
  return w.run(Math.round(0.5 * FS));
}
const voice = (id: string): [Host, Synth] => {
  const h = hosts.get(id),
    s = synths.get(id);
  if (!h || !s) throw new Error(id);
  return [h, s];
};

/** テストを落とさずに知らせる。通ったテストの console は表示しない形式があるので、直接書く */
const tell = (s: string) => writeSync(2, `\n[お知らせ] ${s}\n`);

/** 今の「ピアノ」を、過去のバージョンと同じ窓口で鳴らす（src/lib/acoustics/piano/audio.ts と同じ指示を送る） */
const today: Pick<Host, 'NO_DAMPER' | 'room' | 'piano'> = {
  NO_DAMPER,
  room: (v, dist) => ({ type: 'room', r: reverbSpec(roomOf(v), dist) }),
  piano: (type, fs, data = bin) => ({
    node: [],
    synth: [
      {
        type: 'spec',
        spec: { type: pianoTypeOf(type), a4: 440, stretch: true, unison: UNI.v, hard: 1, board: undefined },
        board: parseBoard(data),
        fs,
      },
    ],
  }),
};

describe('過去のピアノの音', () => {
  it.each(VERSIONS.map((v) => [v.id, v] as const))('%s の波形', async (id, v) => {
    const ch = play(...voice(id), `piano-${id}`, v.room, v.dist);
    expect(rms(ch[0])).toBeGreaterThan(1e-4);
    await expectAudio(`piano-history/${id}`, FS, ch);
  });

  /* 「ピアノ」の音を変えた PR の中では必ず違ってくるので、落とさずに知らせるだけにする */
  it('一番新しいバージョンが今の「ピアノ」の音と違えば知らせる', async () => {
    const v = VERSIONS[VERSIONS.length - 1],
      old = play(...voice(v.id), `piano-${v.id}`, v.room, v.dist);
    let diff = Infinity;
    try {
      await import('../../src/lib/acoustics/piano/worklet');
      const synth = await loadSynth(() => import('../../src/lib/acoustics/piano/synth')),
        now = play(today, synth, 'piano-model', v.room, DIST.v);
      diff = Math.max(...old.map((x, c) => rms(x.map((y, i) => y - now[c][i])) / rms(x)));
    } catch (e) {
      tell(String(e));
    }
    /* 曲の弾き方と、MIDI 機器のベロシティの直し方 */
    const p = pieceOf('moon3'),
      d = await p.load(),
      [host] = voice(v.id),
      same =
        JSON.stringify(host.song(p.v, d)?.ev) === JSON.stringify(playEvents(p, d.notes, VEL.v, 'auto', d.pedal)) &&
        [1, 32, 64, 96, 127].every((x) => host.midi(x) === hammerSpeed(x));
    /* −100 dB より小さい差は、計算機ごとの丸めの違いとみなす */
    if (!(diff < 1e-5) || !same)
      tell(
        `「ピアノ」の音が、改良記録の一番新しいバージョン（${v.id}）と違います。design/pages/piano.md の「改良記録にバージョンを足す」を参照`,
      );
    expect(old).toHaveLength(2);
  });
});
