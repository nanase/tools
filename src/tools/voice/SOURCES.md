# 声のしくみの計算と資料の出典

音はすべて計算で作り、録音は使っていません。図も計算から描いています。

## 計算の式と値

| 使った所 | 資料 |
| --- | --- |
| 声道の断面（`tract.ts`）と子音の形（`plan.ts`） | B. H. Story「[A parametric model of the vocal tract area function for vowel and consonant simulation](https://doi.org/10.1121/1.1869752)」2005 の表 I・表 III。[著者の公開版](https://sites.arizona.edu/sapl/files/2023/10/story_jasa2005-1.pdf) |
| 管の壁の揺れと損失（`acoustic.ts` の `cell`） | M. M. Sondhi・J. Schroeter「[A hybrid time-frequency domain articulatory speech synthesizer](https://doi.org/10.1109/TASSP.1987.1165240)」1987 |
| 唇からの放射（`acoustic.ts` の `zRad`） | R. Caussé・J. Kergomard・X. Lurton「[Input impedance of brass musical instruments](https://doi.org/10.1121/1.390402)」1984 |
| 5 母音の共鳴の平均（`vowels.ts`） | 粕谷英樹・鈴木久喜・城戸健一「[年令，性別による日本語 5 母音のピッチ周波数とホルマント周波数の変化](https://www.jstage.jst.go.jp/article/jasj/24/6/24_KJ00001452443/_article/-char/ja)」1968 の表 2 |
| 声帯の音（`glottis.ts`） | G. Fant・J. Liljencrants・Q. Lin「[A four-parameter model of glottal flow](https://www.speech.kth.se/qpsr/1985/1985_26_4_001-013.pdf)」1985、G. Fant「[The LF-model revisited](https://www.speech.kth.se/qpsr/1995/1995_36_2-3_119-156.pdf)」1995 の式 1〜4 |
| 高さの細かな揺れ（`flutter`） | D. H. Klatt・L. C. Klatt「[Analysis, synthesis, and perception of voice quality variations among female and male talkers](https://doi.org/10.1121/1.398894)」1990 の式 1 |
| 声に混じる息の音 | C. Gobl「[Modelling aspiration noise during phonation using the LF voice source model](https://www.isca-archive.org/interspeech_2006/gobl06_interspeech.html)」2006 |
| すき間の息の音（`speaker.ts` の `noise`） | P. Birkholz「[Enhanced area functions for noise source modeling in the vocal tract](https://tu-dresden.de/ing/elektrotechnik/ias/stks/ressourcen/dateien/forschung/publikationen/birkholz-2014-issp.pdf)」2014 の表 1 |
| 鼻の通り道（`solve.ts`） | T. Pruthi・C. Y. Espy-Wilson・B. H. Story「[Simulation and analysis of nasalized vowels based on magnetic resonance imaging data](https://doi.org/10.1121/1.2722220)」2007 の図 1 |
| 文の声の高さ（`pitch.ts`） | 藤崎博也・広瀬啓吉「[Analysis of voice fundamental frequency contours for declarative sentences of Japanese](https://www.jstage.jst.go.jp/article/ast1980/5/4/5_4_233/_article)」1984 の表 2 |
| 音ごとの長さ（`plan.ts` の `K`・`VOWEL`） | 平戸毅・匂坂芳典「[種々の発話様式における韻律制御の検討](https://results.atr.jp/35th/techreport/TR-I-0149/TR-I-0149.pdf)」1990 の表 3.1 |
| 発音記号・無声化・「ん」の発音（`ipa.ts`・`kana.ts`） | H. Okada「[Japanese](https://doi.org/10.1017/S002510030000445X)」1991 |

- Sondhi・Schroeter と Caussé ほかの本文は読めていない。式の値は記憶と二次資料による
  - 唇の放射は、F. Silva ほか「[Approximation formulae for the acoustic radiation impedance of a cylindrical pipe](https://arxiv.org/abs/0811.3625)」の式 21・22 と比べ、計算に使う範囲で反射の大きさ・長さの補正とも 1.2 % 以内で一致した
  - 壁の揺れの値は、別の資料と照らせていない
- Story の論文には訂正（2009 年）がある。内容は確かめていない
- 鼻の通り道の断面積は図から読み取った値で、読み取りの誤差がある
- 子音の時間のうち、閉じている時間と息がもれる時間の分け方は自分で決めた。合計だけを資料の平均に合わせた

## 見本の文の高低

見本の文のアクセントは、[UniDic](https://clrd.ninjal.ac.jp/unidic/) と [Wiktionary](https://en.wiktionary.org/) の東京のアクセントで語ごとに確かめました。語が続いたときの変わり方は、次の所が資料と照らせていません。

- 「にわに」「にわ（二羽）」「きょかきょく」「ちりぬるを」「いしのうえ」
- 「さしすせそ」「ざじずぜぞ」（「あいうえお」に合わせた）
- 句の途中で語が続くときの、2 語目の始まりの高さ

## フォント

発音記号のフォントの出典とライセンスは [src/assets/fonts/SOURCES.md](../../assets/fonts/SOURCES.md) にあります。
