/**
 * エンコードは本物（encoder.ts）で行い、復号はブラウザの decodeAudioData に頼るため、
 * ここでは原音を粗く丸めた列を復号した音の代わりに使う。図の描画の確認が目的で、音質は問わない
 */
import { encode, FS } from '../../../src/tools/mp3/encoder';
import { evaluate, NBANDS, shifted, spectrogram } from '../../../src/tools/mp3/evaluate';
import { COL, drawSg, readCols, type SgMode, sgBottom, sgF, sgTime, sgY } from '../../../src/tools/mp3/fig';
import { makeSource, type SrcName } from '../../../src/tools/mp3/sources';
import { canvas, type Scenes } from '../support';

/** 音源と条件から、図に要るものを作る（worker.ts と同じ手順） */
function analyze(name: SrcName, kbps: number, lp: number) {
  const src = makeSource(name, 0.6),
    enc = encode(src, { kbps, lowpass: lp, capture: 0 }),
    n = src[0].length,
    dec = shifted(
      Float32Array.from(src[0], (v) => Math.round(v * 24) / 24),
      0,
      n,
    );
  return {
    dur: n / FS,
    so: spectrogram(src[0]),
    sd: spectrogram(dec),
    ev: evaluate(src[0], dec, lp),
    types: enc.stats.types,
    size: enc.bytes.length,
  };
}

/** 3 つの図（原音・MP3・雑音と閾値）を、再生位置の有無とローパスの有無で描く */
function draw(name: SrcName, kbps: number, lp: number) {
  const a = analyze(name, kbps, lp),
    figs = (['orig', 'mp3', 'over'] as SgMode[]).map((m) => canvas(640, m === 'over' ? 170 : 150)),
    key = `${name}|${kbps}|${lp}`;
  for (const pos of [null, a.dur * 0.4]) {
    drawSg(figs[0], { mode: 'orig', sg: a.so, lp, dur: a.dur }, name, pos);
    drawSg(figs[1], { mode: 'mp3', sg: a.sd, lp, dur: a.dur, types: a.types }, key, pos);
    drawSg(
      figs[2],
      { mode: 'over', sg: a.so, lp, dur: a.dur, ratio: a.ev.ratio, ratioT: a.ev.T, nBands: NBANDS },
      key,
      pos,
    );
  }
  return { bytes: a.size, T: a.ev.T, nmr: a.ev.nmr, over: a.ev.over, short: a.types.filter((t) => t === 2).length };
}

/** 音源・ビットレート・ローパスを変えて描く。座標の換算（時間・周波数）も */
export default (): Scenes => {
  readCols(document.documentElement as unknown as Element);
  return {
    mix128: () => draw('mix', 128, 0),
    mix64lp: () => draw('mix', 64, 16000),
    drums: () => draw('drums', 96, 18000),
    coords: () => {
      const modes: SgMode[] = ['orig', 'mp3', 'over'];
      return {
        col: COL.ink,
        bottom: modes.map((m) => sgBottom(m, 150)),
        time: [40, 325, 630].map((x) => sgTime(x, 640)),
        y: modes.map((m) => sgY(8000, m, 150)),
        f: modes.map((m) => sgF(60, m, 150)),
      };
    },
  };
};
