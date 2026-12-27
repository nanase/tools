/**
 * 聴き比べのページの Worker 側: 音源を 1 度だけ受け取るか作って持ち、入力レベルを掛けた列を使い回す。
 * 依頼の形（音源を作る gen・音源を渡す src）は、ページのエントリポイントが送る lib/audio-input/listen-source.ts の ListenSource と対になる。
 * 条件ごとの計算の依頼（run）と応答の形はページが決める
 */

import { dbToAmp } from '@lib/num/db';
import { makeSource, type SrcName, TEST_FS } from './test-source';

/** 試し音源を作る依頼 */
export interface GenJob {
  kind: 'gen';
  name: SrcName;
  f: number;
}
/** ファイルやマイクの音源を渡す依頼 */
export interface SrcJob {
  kind: 'src';
  /** チャンネルごとの列 */
  x: Float32Array[];
  F: number;
}

export class SourceCache {
  /** 音源の標本化周波数 [Hz] */
  F = TEST_FS;
  /** 音源が替わるたびに進む。この音源から計算した値のキャッシュのキーに混ぜる */
  ver = 0;
  private base: Float32Array[] = [];
  private xKey = '';
  private x: Float32Array[] = [];

  /** 音源を受け取る（試し音源は作る） */
  take(j: GenJob | SrcJob): void {
    if (j.kind === 'gen') {
      this.base = makeSource(j.name, j.f);
      this.F = TEST_FS;
    } else {
      this.base = j.x;
      this.F = j.F;
    }
    this.ver++;
  }

  /** 入力レベル lv [dB] を掛けた音源 */
  input(lv: number): Float32Array[] {
    const k = `${this.ver}|${lv}`;
    if (k !== this.xKey) {
      const g = dbToAmp(lv);
      this.x = this.base.map((c) => Float32Array.from(c, (v) => v * g));
      this.xKey = k;
    }
    return this.x;
  }
}
