# 世界の音階の値と旋律の出典

「世界の音階」のページで使う音階の値と、鳴らす旋律の出典です。値は [scales.ts](scales.ts) と [spread.ts](spread.ts) にあります。どれも数値だけを参考にし、図や文章は写していません。

## DaMuSc

ジャワ・タイ・エジプト・マラウイの実測値は測定値のデータベース DaMuSc から引いた。間隔を足し合わせて、いちばん下の音からの高さに直した。

- 配布元: [jomimc/DaMuSc](https://github.com/jomimc/DaMuSc)
- 著作権表示: © 2022–2026 John M. McBride and contributors
- ライセンス: [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- 論文: McBride JM, Passmore S, Tlusty T (2023) Convergent evolution in a large cross-cultural database of musical scales. PLoS ONE 18(12): e0284851. <https://doi.org/10.1371/journal.pone.0284851>

| 音階 | DaMuSc の番号 | 元の出典 |
| --- | --- | --- |
| スレンドロ | M0364〜M0391 | Surjodiningrat W, Sudarjana PJ, Susanto A (1972) Tone Measurements of Outstanding Javanese Gamelans in Jogjakarta and Surakarta. Gadjah Mada University Press |
| ペロッグ | M0341〜M0363 | 同上 |
| タイの 7 音 | M0206〜M0209・M0211・M0212・M0059〜M0061 | Garzoli J（下の「タイ」を参照）、Morton D (1976) The Traditional Music of Thailand. University of California Press |
| ラスト（エジプト）・バヤーティー・ヒジャーズ | M0426 | Mokhtar M, Mosharrafa AM (1937) Modes in modern Egyptian music. Nature 140(3543): 548–549. <https://doi.org/10.1038/140548b0> |
| ヴァリンバの 7 音 | M0103〜M0105・M0109〜M0116 | Van Zanten W (1980) The equidistant heptatonic scale of the Asena in Malawi. African Music 6(1): 107–125. <https://doi.org/10.21504/amj.v6i1.1099> |

## 原文を読んで確かめたもの

- 箏の 3 つの調弦
  - Ellis AJ (1885) On the Musical Scales of Various Nations. Journal of the Society of Arts 33: 485–527 の表（[スキャン](https://soundandscience.net/wp-content/uploads/2023/03/435_Ellis1885_MusicalScales_pdf.pdf)）
  - 都節音階と比べるため、第 5 弦から数え直した
- ティジータ・アンバッセル
  - Kimberlin CT, [Ethiopia: Three Chordophone Traditions の解説書](https://folkways-media.si.edu/docs/folkways/artwork/UNES08074.pdf)にある間隔の表（Kimberlin 1976 からの引用）
  - 間隔は 5 セント刻みのおよその値で、足すと 1190 と 1195 セントになる
- 琉球音階
  - [金城厚「琉球音階再考」](https://www.jstage.jst.go.jp/article/toyoongakukenkyu1936/1990/55/1990_55_91/_article/-char/ja/)（東洋音楽研究 55、1990）
  - よりどころの音の諸説と、3 番目の音が高めになる例がある。セントの実測値はないため、値は計算で求めた
- 日本の 4 つの音階の並び
  - [植村幸生「早わかり小泉理論」](https://www.geidai.ac.jp/labs/koizumi/results/lecture1_uemura.pdf)（2017）
  - もとの小泉文夫『日本伝統音楽の研究 1』（1958）は読めていない

## 原文を確かめられていないもの

- ジャワ・エジプト・マラウイの実測値
  - DaMuSc の値をそのまま使い、元の論文と本は読んでいない
- タイの 7 音
  - Garzoli J (2015) [The Myth of Equidistance in Thai Tuning](https://www.oldaawmjournal.iftawm.org/articles/2015b/Garzoli_AAWM_Vol_4_2.pdf). Analytical Approaches to World Music 4(2) を読んだが、使った値は本文にない。データベースへ著者から提供された値である
- ブルース
  - Cutting CB (2018) Microtonal Analysis of “Blue Notes” and the Blues Scale. Empirical Musicology Review 13(1–2): 84–99 の要旨にある 3 つの値（319・583・1038 セント）を使った。本文は読めていない
  - ほかの音は 5 度の積み重ねの計算値
- 北インドの 3 つのラーガ
  - 使う音と大事にする音は、二次資料（[ブーパーリー](https://ragajunglism.org/ragas/bhupali/)・[バイラヴ](https://ragajunglism.org/ragas/bhairav/)・[ビームパラーシー](https://ragajunglism.org/ragas/bhimpalasi/)）で確かめた
  - 値は整数の比の計算値
- ラスト（トルコ）
  - 1 オクターブを 53 に分ける理論の値で、実測値ではない
- ドリア旋法・フリギア旋法
  - 長く唱える音は二次資料で確かめた。値は 5 度の積み重ねの計算値
- バヤーティー・ヒジャーズの音の並び
  - 二次資料（[Bayati](https://www.maqamworld.com/en/maqam/bayati.php)・[Hijaz](https://www.maqamworld.com/en/maqam/hijaz.php)）で確かめ、上の実測値から音を選んだ

## 旋律

どれも [tunes.ts](tunes.ts) に、音階の何番目の音かで打ち込みました。5 音の音階で鳴らす形は 7 音の形をもとに作り直したものです。

### 喜びの歌

ベートーヴェン「交響曲 第 9 番」作品 125 の始めの 8 小節。7 音の形を下の楽譜と照らし合わせた。

- 出典: [Mutopia Project の楽譜](https://www.mutopiaproject.org/ftp/BeethovenLv/ode/ode.ly)
- 入力: Peter Chubb
- ライセンス: パブリックドメイン

### きらきら星

フランスの民謡（Ah! vous dirai-je, maman）で広く知られた旋律。7 音の形を公開の楽譜と照らし合わせた。

- ライセンス: パブリックドメイン

「ゆっくりした旋律」はこのページのために作りました。「上りと下り」は音階の音を順に鳴らすだけです。
