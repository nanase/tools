# 液晶の出典

2 色の画面・画素・層・分子の図はすべて自作の形で描いています。カラーの画面に映す絵は次の写真です。確認日は 2026 年 12 月 29 日です。

## 画像

| 絵 | ファイル | 出典 | 許諾 |
| --- | --- | --- | --- |
| 観覧車 | [wheel.jpg](../../../public/lcd/wheel.jpg) | DimiTalen, [View of Barcelona with the Giradabo ferris wheel in the foreground, 2023](https://commons.wikimedia.org/wiki/File:View_of_Barcelona_with_the_Giradabo_ferris_wheel_in_the_foreground,_2023.jpg)（Wikimedia Commons） | CC0 1.0 |
| 紅葉の林 | [autumn.jpg](../../../public/lcd/autumn.jpg) | ホワイトバランスのページと同じ生成画像。指示文は [ホワイトバランスの写真の作り方](../white-balance/SOURCES.md) にある | 自作 |
| 水槽 | [aquarium.jpg](../../../public/lcd/aquarium.jpg) | 同上 | 自作 |

どれも画面の画素の数に合わせて 960×600 に縮めています。観覧車は上下を切り抜きました。色は変えていません。

## 値の出典

| 値 | 出典 |
| --- | --- |
| 5CB の弾性定数・誘電率・回転粘度・屈折率（20 ℃、1 kHz、589.3 nm） | [Ackerman ほか](https://arxiv.org/abs/1706.09514) の補足表 1 |
| ねじれた層を通る光の割合 | [Gheorghiu と Panasyuk](https://arxiv.org/abs/1705.02683) の式 (8) |
| 斜めに見たときの計算方法 | Yu と Kwok, JOSA A 16, 2772 (1999) |
| 方式ごとのコントラスト・応答時間・用途 | [Chen ほか](https://doi.org/10.1038/lsa.2017.168) の表 1 |
| 2 色の画面で光が反射板との間を往復すること | NEC（現 Renesas Electronics）, Liquid Crystal Displays: Theory, Operation and Application の 2-9 ページ |
| 直流をかけてはいけないこと | 同上と [TI SLAA654A](https://www.ti.com/lit/pdf/slaa654)、NXP AN3219 |
| 層の構成と部品の名前、画素ごとのトランジスタ | シャープ「液晶の世界」の [原理](https://jp.sharp/products/lcd/tech/s2_1.html)・[構造](https://jp.sharp/products/lcd/tech/s2_3.html)・[駆動方式](https://jp.sharp/products/lcd/tech/s2_4_3.html) |

## 出典がなく、見やすさや計算から決めた値

- 層の厚さ。TN 方式は 550 nm の光の振動がちょうど 90° 回る 2.47 µm、IPS 方式は 1.61 µm
- IPS 方式の電極の間隔 6 µm と、電圧の上限（TN 方式 3 V、IPS 方式 2.5 V）
- 図の中の分子の数・大きさ・揺れ方
- 画素の間隔 0.25 mm と、時計の画面の幅 60 mm

## 確認できなかったこと

- 市販の画面に使う混合液晶の値。計算は 5CB だけで行う
- 時計や電卓の液晶の層の厚さ。計算の値より厚い可能性がある
- トランジスタが次の順番まで電圧を保つ時間。シャープの資料には「そのままの電圧を保」つとだけある
