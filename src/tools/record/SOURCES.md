# レコードの音源と値の出典

## 音源

サンプル曲は FM ラジオのページと同じファイルを使います。ファイルは [public/fm-radio/](../../../public/fm-radio/) にあり、一覧は [tracks.ts](../../lib/radio/tracks.ts) です。

どれも CC0 かパブリックドメインです。作者・配布元・加工は [../fm-radio/SOURCES.md](../fm-radio/SOURCES.md) に、ページの「音源の出典」に表示する文は [credits.ts](../../lib/radio/credits.ts) にあります。

- 曲はブラウザの中で溝の形に変える。ファイルは書き換えない
- 停止中の図に使う 0.6 秒の断片（`<id>-clip.mp3`）は使わない
- 選んだ音楽ファイルはブラウザの中だけで処理し、外へ送らない

1 kHz・3 kHz・10 kHz の音は計算で作ります（[cut.ts](cut.ts) の `cutTone`）。

## 盤と溝の寸法

値は [disc.ts](disc.ts) と [cut.ts](cut.ts) にあります。

| 値 | このページ | 規格 |
| --- | --- | --- |
| 音を刻む最も外側の溝の半径 | 146 mm | 直径で最大 292.1 mm（E4） |
| 音を刻む最も内側の溝の半径 | 60 mm | 直径で 120.6 mm（E4） |
| 溝の開き | 90° | 90° ± 5°（E4） |
| 音のないときの溝の幅 | 60 µm（深さ 30 µm の 2 倍） | モノラルで 56 µm 以上（E4） |
| 盤の直径 | 302 mm | 301.6 ± 0.8 mm（E4） |
| 隣の溝までの距離 | 136 µm | 規定なし |

中心のずれと反りは聴いて分かるように規格の許容値より大きくしました。JIS S 8502 の許容値は中心のずれが 0.2 mm、反りが 1.5 mm です。

ほこりの大きさと数は測定値ではなく、このページで仮に決めました。

## 針先の丸み

値は [params.ts](params.ts) の `TIPS` にあります。Audio-Technica の用語集にある寸法から選びました。

| 針 | 溝に沿う向き | 溝を横切る向き | 用語集の寸法 |
| --- | --- | --- | --- |
| 丸針 | 18 µm | 18 µm | 0.6〜0.7 mil（約 15〜18 µm） |
| 楕円針 | 8 µm | 18 µm | 0.3 × 0.7 mil（7.6 × 17.8 µm） |
| ラインコンタクト針 | 5 µm | 18 µm | 7 × 40 µm。シバタ針は 5 × 75 µm |

ラインコンタクト針の溝を横切る向きの丸みは、図で針先が溝に収まる大きさに合わせた値です。音の計算には使いません。

## 録音と再生の補正

時定数の 3180・318・75 µs は RIAA の規格の値です。[riaa.ts](riaa.ts) に追加した 7.5 µs は規格の値ではなく、標本化でずれる高い音の特性を補うために選びました。[test/record.test.ts](../../../test/record.test.ts) で、20 kHz まで規格との差が 1 dB に収まることを確認します。

## 文書

- RIAA Bulletin No. E4、1978: <https://www.bostonaudiosociety.org/pdf/RIAA%20Bulletins%20E1%20&%20E4_1978%20LP%20dimensional%20standards.pdf>（Boston Audio Society が公開している複製）
- R. Harley, “How the LP Works,” The Absolute Sound、2007: <https://dohmannaudio.com/wp-content/uploads/2024/06/How-the-LP-works-Robert-Harley-TAS-2007.pdf>（Dohmann Audio が公開している複製）
- Audio-Technica, “Cartridge-making Dictionary”: <https://docs.audio-technica.com/eu/Cartridges_Glossary_EN.pdf>
- JIS S 8502 の条文の転載: <https://www7a.biglobe.ne.jp/~yosh/jis_s8502.htm>（個人のページで、表の列が崩れている部分がある）
- Wikipedia “RIAA equalization”: <https://en.wikipedia.org/wiki/RIAA_equalization>
- Wikipedia “LP record”: <https://en.wikipedia.org/wiki/LP_record>

ページの解説の出典は [Theory.astro](Theory.astro) の「出典」にあります。
