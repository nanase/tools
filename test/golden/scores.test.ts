/**
 * 楽器のページの曲データを固定する。曲ごとに、読み込んだデータ（notes()・テンポ・拍子・ストップなど）を
 * JSON にしたもののハッシュを比べる。PIECES に直接書いた曲の設定（テンポ・調弦など）は含めない。JSON はそのまま置くと全曲で数 MB になるので、ハッシュだけを持つ。
 * 曲の生成器や復号部を組み直しても、同じ値のままであること
 */
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { PIECES as FM_PIECES } from '../../src/tools/fm-synth/score';
import { PIECES as GUITAR_PIECES } from '../../src/tools/guitar/score';
import { PIECES as ORGAN_PIECES } from '../../src/tools/organ/score';
import { PIECES as PIANO_PIECES } from '../../src/tools/piano/score';
import { PIECES as TRUMPET_PIECES } from '../../src/tools/trumpet/score';
import { loadScore as trumpetScore } from '../../src/tools/trumpet/scores/load';
import { PIECES as VIOLIN_PIECES } from '../../src/tools/violin/score';
import { loadScore as violinScore } from '../../src/tools/violin/scores/load';

/** 文字列の SHA-256 の先頭 16 桁。曲データは読み込んだ値（計算した小数ではない）なので、環境では変わらない */
const textHash = (s: string): string => createHash('sha256').update(s).digest('hex').slice(0, 16);

/** 曲ごとのデータのハッシュ。曲 v → JSON のハッシュ */
async function table<P extends { v: string }>(
  ps: readonly P[],
  load: (p: P) => unknown,
): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const p of ps) out[p.v] = textHash(JSON.stringify(await load(p)));
  return out;
}

describe('曲データ', () => {
  it('ピアノ', async () => {
    expect(await table(PIANO_PIECES, (p) => p.load())).toEqual({
      arabesque1: '3697a7ba7b650f2e',
      bwv846: '44c899625e5798e4',
      campanella: '133c0343578ceefa',
      chaconne: 'b99c4a194e947ec3',
      fantaisie: '37e3362a48940f47',
      gnoss1: 'b43c5a47d2741dcf',
      gnoss2: '2e9c1e057eb482f4',
      gnoss3: 'ab2b5b298ea20a17',
      gymno1: '23ce7f770d5ce525',
      gymno2: 'fea054c683d5125a',
      gymno3: '6131cb04fc367cd2',
      jeux: '503d8b8f79bd1245',
      moon1: '822c98b8d5775b06',
      moon2: '535d2ec99bece257',
      moon3: '4809b27ab6df7636',
    });
  });
  it('オルガン', async () => {
    expect(await table(ORGAN_PIECES, (p) => p.load())).toEqual({
      buxwv155: '7e458e5bf50fac3a',
      bwv525: '762e30a00f451e2d',
      bwv542: '589bfd358cf6c60d',
      bwv564: 'd33bce69d028414d',
      bwv565: 'bd2f72b3e97a1397',
      bwv578: 'e11c72ff16fd519b',
      bwv582: 'c9add03bedea9c4d',
      bwv593: '4326141e3b4a4b79',
      bwv639: '5a936dd771f3e48f',
      bwv645: 'c76d080af35b7b37',
      canon: 'cbbce0d49fb3d8e8',
      dandrieu: 'd01f95fa7e28f7a1',
      gigout: '4f87934950841ec7',
      pomp: '00fdcd34637cf905',
      stanley65: '864ec15d9a9ac95c',
      wedding: '03438a15410433c7',
      widor5: 'abd0c11aef607863',
      widor6: '882f3a5d1fc928a5',
    });
  });
  it('FM音源', async () => {
    expect(await table(FM_PIECES, (p) => p.load())).toEqual({
      bwv779: 'ca4cc871b70aceed',
      entertainer: 'ef05ccad78677ff6',
      'fur-elise': '5e9ddb1c08d46961',
      kv331: '7a5c08f9c24b694c',
      kv525: '2b3776882903eee9',
      maple: '566c6412a2f848f8',
      'mountain-king': '7ebbb13476875cc2',
    });
  });
  it('ギター（データを持つ曲と読み込む曲）', async () => {
    expect(await table(GUITAR_PIECES, (p) => p.load?.() ?? { notes: p.notes })).toEqual({
      bwv1004: '9fff0825ca7754fa',
      bwv846: '92120f3083eba8d0',
      green: 'cac3d98c47888df0',
      minuet: '2f114e94ad8fb8c9',
    });
  });
  it('ヴァイオリン', async () => {
    expect(await table(VIOLIN_PIECES, (p) => violinScore(p.file))).toEqual({
      adagio: 'd58726f814afc3a3',
      allemanda: '56787a314f7afed6',
      chaconne: '21accfeaa09b41ac',
      corrente: 'b13986dff7689ffc',
      'eccles-adagio': '2ba41ab93c74df8d',
      'eccles-grave': '5aaf8a0796c12077',
      giga: '8dec4526e787a763',
      preludio: '6c6ae98f0346f203',
      sarabanda: '65495fe3b566f848',
    });
  });
  it('トランペット', async () => {
    expect(await table(TRUMPET_PIECES, (p) => trumpetScore(p.file))).toEqual({
      'ave-maria': '80a2a437db8a4c14',
      'bist-du-bei-mir': '7d578ed34287959d',
      minuet: '339c21e6821cc48d',
      napolitaine: 'c5dc3c05be202032',
      rejouissance: '6a0d62790c4f90cd',
      taps: '9069d220248a8d1c',
      'trumpet-shall-sound': 'bf8a1d70cbfc54e2',
    });
  });
});
