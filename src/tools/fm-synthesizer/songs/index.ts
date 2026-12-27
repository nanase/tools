/**
 * 同梱の曲（MIDI ファイル。DOM に依存しない）。曲を選んだときに読み込む。
 * .mid は scripts/fm-synthesizer-songs.ts で作る（直接編集しない）
 */

import ballad from './ballad.mid?url';
import baroque from './baroque.mid?url';
import bossa from './bossa.mid?url';
import celtic from './celtic.mid?url';
import groove from './fm-groove.mid?url';
import funk from './funk.mid?url';
import jazz from './jazz.mid?url';
import kv525 from './kv525.mid?url';
import pezel24 from './pezel24.mid?url';
import rock from './rock.mid?url';
import techno from './techno.mid?url';
import woo29 from './woo29.mid?url';

export interface Song {
  v: string;
  name: string;
  /** 作曲者・作品 */
  by: string;
  /** 出典（「曲の出典」パネルに表示する） */
  credit: string;
  /** 出典のページ（このサイトで作った曲は空） */
  url: string;
  load: () => Promise<ArrayBuffer>;
}

const get = (u: string) => () =>
  fetch(u).then((r) => {
    if (!r.ok) throw new Error(String(r.status));
    return r.arrayBuffer();
  });

export const SONGS: readonly Song[] = [
  {
    v: 'groove',
    name: 'FM グルーヴ',
    by: 'このサイトのために作った曲',
    credit:
      'このページのために作った 7 パートの曲です（エレクトリックピアノ・ベース・ストリングス・ブラス・フルート・ビブラフォン・打楽器）。打楽器は 8 つのパッドがどれも鳴るように書きました。',
    url: '',
    load: get(groove),
  },
  {
    v: 'kv525',
    name: 'アイネ・クライネ・ナハトムジーク',
    by: 'W. A. モーツァルト（K. 525 第 1 楽章）',
    credit:
      '音符は Mutopia Project の弦楽四重奏の楽譜（作成者は匿名、底本 IMSLP、Mutopia-2007/01/01-900、パブリックドメイン）の MIDI です。第 1・第 2 ヴァイオリン・ヴィオラ・チェロの各パートに同じ楽器の音色を割り当てています。',
    url: 'https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=900',
    load: get(kv525),
  },
  {
    v: 'woo29',
    name: '行進曲 WoO 29',
    by: 'L. v. ベートーヴェン',
    credit:
      '音符は Mutopia Project の管楽合奏の楽譜（Stelios Samelis 作成、底本 Breitkopf und Härtel、Mutopia-2007/06/19-991、パブリックドメイン）の MIDI です。音色は元の MIDI のまま（イングリッシュホルン・ファゴット・クラリネット）です。',
    url: 'https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=991',
    load: get(woo29),
  },
  {
    v: 'pezel24',
    name: 'ソナタ 第 24 番',
    by: 'J. ペツェル（金管合奏）',
    credit:
      '音符は Mutopia Project の金管合奏の楽譜（U. Weigelt 作成、底本 Frommann, Leipzig 1670、Mutopia-2013/03/23-1648、パブリックドメイン）の MIDI です。元の MIDI には音色の指定がないので、上の声部からトランペット・トロンボーン・チューバを割り当てました。',
    url: 'https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1648',
    load: get(pezel24),
  },
  {
    v: 'jazz',
    name: '夜更けの階段',
    by: 'このサイトのために作った曲（ジャズ）',
    credit: 'このページのために作った曲です（テナーサックス・トランペット・ピアノ・ウッドベース・ドラム）。',
    url: '',
    load: get(jazz),
  },
  {
    v: 'bossa',
    name: '夕凪の窓辺',
    by: 'このサイトのために作った曲（ボサノヴァ）',
    credit:
      'このページのために作った曲です（ナイロンギター・フルート・ビブラフォン・エレクトリックピアノ・ストリングス・アコースティックベース・打楽器）。',
    url: '',
    load: get(bossa),
  },
  {
    v: 'baroque',
    name: '鍵盤と弦の協奏曲',
    by: 'このサイトのために作った曲（バロック）',
    credit:
      'このページのために作った 8 パートの曲です（ハープシコードの独奏・ハープシコードの通奏低音・ヴァイオリン 1・ヴァイオリン 2・ヴィオラ・チェロ・コントラバス・ピッツィカートストリングス）。',
    url: '',
    load: get(baroque),
  },
  {
    v: 'rock',
    name: '鉄の稜線',
    by: 'このサイトのために作った曲（ロック）',
    credit:
      'このページのために作った曲です（ディストーションギター 2 本・リードギター 2 本・クリーンギター・ロックオルガン・ピックベース・ドラム）。',
    url: '',
    load: get(rock),
  },
  {
    v: 'funk',
    name: '九番街ストラット',
    by: 'このサイトのために作った曲（ファンク）',
    credit:
      'このページのために作った 8 パートの曲です（スラップベース・クラビネット・ミュートギター・ブラスセクション・アルトサックス・シンセリード・エレクトリックピアノ・ドラム）。',
    url: '',
    load: get(funk),
  },
  {
    v: 'techno',
    name: 'ネオンの回路',
    by: 'このサイトのために作った曲（エレクトロ）',
    credit:
      'このページのために作った曲です（のこぎり波リード・矩形波リード・シンセベース・シンセパッド・アルペジオ・効果音・ドラム）。',
    url: '',
    load: get(techno),
  },
  {
    v: 'ballad',
    name: 'ともしびの窓',
    by: 'このサイトのために作った曲（バラード）',
    credit:
      'このページのために作った曲です（エレクトリックピアノ・オーボエ・フレットレスベース・ストリングス・スローストリングス・フルート・ソプラノサックス・ハープ・チェレスタ・打楽器）。',
    url: '',
    load: get(ballad),
  },
  {
    v: 'celtic',
    name: '霧の丘',
    by: 'このサイトのために作った曲（ケルト）',
    credit:
      'このページのために作った 8 パートの曲です（ヴァイオリンとフィドル・フルートとピッコロ・バグパイプ・スチールギター・バンジョー・ハープ・アコースティックベース・打楽器）。',
    url: '',
    load: get(celtic),
  },
];

export const songOf = (v: string): Song | undefined => SONGS.find((s) => s.v === v);
