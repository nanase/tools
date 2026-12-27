# 色空間のページのデータの出典

ページで使う表と定数の出典です。ページの「動作原理と式」の出典の一覧にも同じものを挙げています。

| データ | ファイル | 出典 |
| --- | --- | --- |
| スペクトルの軌跡（380〜700 nm、5 nm ごとの x・y） | [locus.ts](locus.ts) の `LOCUS5` | CIE 15:2004 *Colorimetry* 3rd ed. の CIE 1931 2° 標準観測者の色度座標（表 T.4）。小数 4 桁 |
| 主波長の求め方 | [locus.ts](locus.ts) の `dominant` | CIE 15:2004 §9.1 |
| sRGB の変換の式と原色 | [color.ts](color.ts) の `lin`・`gam`・`GAMUTS` | IEC 61966-2-1:1999。式は `@lib/gfx/color` の `srgbToLinear`・`linearToSrgb` を使う |
| 線形 sRGB と XYZ の行列 | [color.ts](color.ts) の `M_RX`・`M_XR` | B. J. Lindbloom, “RGB/XYZ Matrices”（brucelindbloom.com）の sRGB・D65 の値 |
| 白色点 D65 | [color.ts](color.ts) の `WN`・`W65` | XYZ は行列 `M_RX` の行の和（白 (1, 1, 1) を変換した値）で (0.95047, 1, 1.08883)。xy はそこから求めた約 (0.31273, 0.32902)。公表の xy (0.3127, 0.3290)（IEC 61966-2-1）とは 5 桁目で違うが、画素の白と主波長の基準の白を 1 つにそろえるため、こちらを使う |
| CIELAB の式 | [color.ts](color.ts) の `xyz2lab`・`lab2linrgb` | ISO/CIE 11664-4:2019。ε = 216/24389、κ = 24389/27 |
| OKLab の行列 | [color.ts](color.ts) の `linrgb2oklab`・`oklab2linrgb` | B. Ottosson, “A perceptual color space for image processing”（2020）の M1・M2（線形 sRGB から直接） |
| Display P3 の原色 | [color.ts](color.ts) の `GAMUTS` | SMPTE EG 432-1:2010（白色点は D65） |
| 色票の 24 色 | [samples.ts](samples.ts) の `CHART_HEX` | 値は Wikipedia 英語版「ColorChecker」の表の “Manufacturer's sRGB color values”（X-Rite “ColorChecker Colorimetric Data” を出典とする値。2014 年 11 月に顔料が替わる前の色票）。色票そのものは McCamy ほか（1976）。描くときに RGB の各成分へ共通の ±3 のノイズを足す |
| サンプルの写真 | `public/white-balance/<id>.jpg` | ホワイトバランスのページの写真を同じ URL で読む。画像生成で作った画像（[white-balance/SOURCES.md](../white-balance/SOURCES.md)） |

サイトの共通の部品にある CIE の等色関数（`@lib/gfx/color`）は Wyman らの近似式で、軌跡の端（380 nm と 700 nm 付近）が表とずれます。色度図の軌跡は表の値を使うため、このページでは使っていません。

## テスト

`test/color-space.test.ts` が、6 色（赤・緑・青・白・灰・橙）の変換の値と、原色の xy から組み立てた行列での別の計算（試作の `check2.py` を移植したもの）を比べます。軌跡は、補間した曲線が 5 nm ごとの表の点を通ることを検査します。
