# フィルムの現像の値の出典

フィルムの現像のページの計算と図に使う値の出どころです。ISO 400 の 35 mm 白黒フィルム 1 種類を、一般的な現像液の原液で現像する場合を対象にしています。元の資料の製品は Kodak TRI-X 400（400TX）と D-76 ですが、画面には製品名を出しません。

## 特性曲線

式と定数は [curve.ts](curve.ts) にあります。

- 出典は Kodak の技術資料 [F-4017](https://kodakprofessional.com/sites/default/files/wysiwyg/film/f4017_trix_320400.pdf)（2021 年 10 月）の p. 9 の図。35 mm の 400TX を、20 °C の D-76 で大型タンクを使って現像した 4 本の曲線
- PDF の中の曲線の座標から、露光量の対数で 0.2 おきに濃度を読み取った。読み取った 76 点は [test/film-development.test.ts](../../../test/film-development.test.ts) にある
- 立ち上がりと頭打ちの丸い曲線に、時間で伸びる傾きを掛けた式を、76 点に合わせた
  - 差は二乗平均で 0.015、最大で 0.043
- 標準の 7.75 分で求めた明暗の差の強さは 0.56 で、資料が目標とするコントラストインデックスの 0.56 と合う
  - コントラストインデックスの代わりに、かぶりより 0.1 濃い点から露光量の対数で 1.3 先までの平均の傾きを使う
- 6 分より短い時間と 12 分より長い時間は同じ式を延ばした値

## 温度と時間

| 温度 | 計算の結果 | 資料の値（大型タンク） |
| --- | --- | --- |
| 18 °C | 9.22 分 | 9¼ 分 |
| 20 °C | 7.75 分 | 7¾ 分 |
| 21 °C | 7.11 分 | 7 分 |
| 22 °C | 6.52 分 | 6½ 分 |
| 24 °C | 5.48 分 | 5½ 分 |

- 資料の値は F-4017 の表
- 18〜24 °C の外は同じ式を延ばした値

## 停止・定着・水洗の時間

| 工程 | 画面の値 | 資料の値 | 出どころ |
| --- | --- | --- | --- |
| 停止 | 約 30 秒 | 30 秒 | F-4017 |
| 定着 | 約 5 分 | 5〜10 分（急速な定着液では 2〜4 分） | F-4017 |
| 水洗 | 約 10 分 | 5〜10 分 | [ILFORD HP5 Plus の技術資料](https://mail.kennethleegallery.com/pdf/HP5Plus.pdf) |

## 潜像と粒

| 値 | 出どころ |
| --- | --- |
| 現像できる潜像は、銀の原子 3〜4 個以上 | T. Tani, Physics Today, vol. 42, no. 9, pp. 36–41, 1989 の[前文](https://doi.org/10.1063/1.881181) |
| 現像で銀が 10 億倍以上に増える | 同上 |
| ハロゲン化銀の結晶は 0.2〜2 µm | T. Vitale, [Film Grain, Resolution and Fundamental Film Particles](https://cool.culturalheritage.org/videopreservation/library/film_grain_resolution_and_perception_v24.pdf), 2010 |
| 乳剤の厚さの中に数十〜数百の粒が重なる | 同上 |
| 現像でできた銀は細い糸の形。細いもので太さ約 20 nm | 塩澤・平賀、[日本写真学会誌 50 巻 2 号 pp. 150–151](https://doi.org/10.11454/photogrst1964.50.150)、1987 の抄録 |

- Physics Today の記事は前文だけ、日本写真学会誌の論文は抄録だけを読んだ
- 粒の大きさの分布、面積あたりの数、層の数は、合う資料が見つからず目安で決めた

## 現像液と定着液の働き

- 現像液が光の当たった結晶を選んで銀に変えること、時間を延ばすと濃くなること: [Photographic developer](https://en.wikipedia.org/wiki/Photographic_developer)（Wikipedia）
- 定着の反応と、定着しないと残った結晶が黒ずむこと: [Photographic fixer](https://en.wikipedia.org/wiki/Photographic_fixer)（Wikipedia）
- 濃度と特性曲線の定義: [Densitometry](https://en.wikipedia.org/wiki/Densitometry)・[Sensitometry](https://en.wikipedia.org/wiki/Sensitometry)（Wikipedia）

## 失敗の見え方

- 露出の不足と過多、現像の不足としすぎ、定着の不足で、ネガとプリントがどう見えるか: [Evident の解説](https://evidentscientific.com/en/microscope-resource/knowledge-hub/photomicrography/bwprocessingerrors)
- 先に定着すると像が出ないことは、定着液が結晶を溶かす働きからの推論
- 判定の境目の値はプリントの見え方をもとに決めた

## 写真

`public/film-development/canal.webp` は、[Poly Haven](https://polyhaven.com/a/san_giuseppe_bridge) の HDRI「San Giuseppe Bridge」（CC0）から切り出した。

- 8K の HDRI を、左右 −80°・上下 5°・横の画角 60° で 1536 × 1024 に切り出した
- 輝度の中央値を 0 とする 2 を底とした対数（段）にし、−9〜+3 段を 0〜255 の値で記録した

粒・フィルムの縁の文字・しくみの図は自作。
