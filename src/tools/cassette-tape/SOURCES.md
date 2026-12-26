# カセットテープの音源と値の出典

## 音源

見本の曲は FM ラジオのページと同じファイルを使います。ファイルは [public/fm-radio/](../../../public/fm-radio/) にあり、一覧は [tracks.ts](../../lib/radio/tracks.ts) です。

どれも CC0 かパブリックドメインです。作者・配布元・加工は [../fm-radio/SOURCES.md](../fm-radio/SOURCES.md) に、ページの「音源の出典」に出す文は [credits.ts](../../lib/radio/credits.ts) にあります。

使うのは、曲ごとに次の位置から 24 秒間です（[sources.ts](sources.ts)）。

| 曲 | 始まり |
| --- | --- |
| `jazz` | 34 秒 |
| `techno` | 48 秒 |
| `piano` | 0 秒 |
| `voice` | 17 秒 |

- 両端の 0.04 秒をなめらかに変え、いちばん大きい所を 1 にそろえる
- 400 Hz と 8 kHz の音は計算で作る
- 選んだ音楽ファイルはブラウザの中だけで処理し、外へ送らない

## 資料に基づく値

| 値 | このページ | 資料 |
| --- | --- | --- |
| テープの速さ | 4.76 cm/s | Philips |
| 片側のトラックの幅 | 0.6 mm | Philips |
| ヘッドのすき間 | 2 µm | Philips（録音と再生を兼ねるヘッド） |
| テープとヘッドの距離 | 0.2 µm | 0.1〜0.3 µm（Philips） |
| 磁性層とフィルムの厚さ | 5 µm と 8 µm | Fox C90 |
| 3 次の歪みが 3 % になる磁気の強さ | 基準から +2.2 dB | 315 Hz の MOL（Fox C90） |
| ヒスノイズの大きさ | 基準の音から −50 dB | S/N 48 dB 以上（Fox C90）、45 dB 以上（NAB） |
| 回転むらの成分 | 3・4.6・7.5・32 Hz | ベルト・クラッチ・キャプスタン・モータ（Philips） |
| 回転むらの上限 | 0.2 % | 重み付きの実効値（NAB） |

- 基準の磁気は 250 nWb/m
- このページの回転むらは、重みを付けない実効値である
- 磁性層の薄さで減る高い音（Philips の式にある）は計算しない。録音と再生の補正ですべて戻るとみなす

## 計算の式

| 使った所 | 資料 |
| --- | --- |
| すき間・距離・傾きの損失（[head.ts](head.ts)） | Philips。傾きの式は McKnight の資料とも照らした |
| 録音・バイアス・損失・回転むらをつないだ流れ | Chowdhury |
| 転写しやすい波長（[flaws.ts](flaws.ts)） | 3M。テープの厚さの 2π 倍 |

[test/cassette-tape.test.ts](../../../test/cassette-tape.test.ts) で、式と資料の値に合うことを確かめます。

## 仮の値

資料で確かめられなかった値です。

- 転写の「実物に近い」値の −55 dB
  - Maxell の UD カセットの仕様書に、C60・C90・C120 で 63・58・57 dB とあるらしい。検索結果の抜粋で見ただけで、原文は開けなかった
- 転写で先に聞こえる音を、後に聞こえる音の 0.7 倍にする割合
  - 3M の資料では、磁性面が内側のオープンリールで外側の層のほうが強い。カセットは磁性面が外側なので逆になるとみなした
- 転写の時間差を決める、巻きの半径 18 mm
- 磁性体の粒が向きを変える強さの散らばりと、バイアスの大きさ（[magnet.ts](magnet.ts)）
  - 歪みが資料の値になるように、全体の目盛りを合わせた
- バイアスがずれたときの、高い音の増減（[head.ts](head.ts) の `response`）
- 録音の前に高い音を持ち上げる回路の強さ（[tape.ts](tape.ts) の `PRE`）
- はがれとしわの長さ・深さ・数、しわの山の高さ
- 回転むらの 0.55 Hz の成分と、成分どうしの割合
- ダビングに使う別のデッキのずれ（[causes.ts](causes.ts) の `COPY_DECK`）
- 録音レベル・バイアス・すき間・汚れ・傾き・はがれ・しわの「実物に近い」値

強調の値は、違いを聴き取れるように実物より強くしました。

## 文書

- Philips Technical Review, Vol. 31, No. 3, 1970: <https://www.musicaememoria.com/docs/PTechReview-31-1970-077.pdf>（Musica et Memoria が置いている写し）
- Mulann, “FOX C90 Technical Data”: <https://images.static-thomann.de/pics/atg/atgdata/document/specs/501989_fox_c90_technical_data.pdf>
- 3M, “Analog Audio Mastering Tape Print-Through”, 1994: <https://aes2.org/wp-content/uploads/2025/02/printthrough.pdf>
- NAB, “Audio Recording and Reproducing Standards for Audio Cassette Tape Systems”: <https://www.richardhess.com/tape/history/NAB/NAB_Cassette_Tape_Standard_1976_searchable.pdf>（Richard Hess が置いている写し）
- J. G. McKnight, “Azimuth and Interchannel Time Displacement Error in Multi-Track Magnetic Tape Recording”, AES Preprint 1666: <https://www.discolathe.com/.pdfs/McKnight_on%20country%20laning.pdf>
- J. Chowdhury, “Real-Time Physical Modelling for Analog Tape Machines”, DAFx 2019: <https://dafx2019.bcu.ac.uk/papers/DAFx2019_paper_3.pdf>

ページの解説の出典は [Theory.astro](Theory.astro) の「出典」にあります。
