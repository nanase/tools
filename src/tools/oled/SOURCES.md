# 有機EL の出典

画素・層・分子の図と、画面に映す花火はすべて自作の形で描いています。ほかの 2 枚の絵は次の写真です。確認日は 2026 年 12 月 31 日と 2027 年 1 月 1 日です。

## 画像

どちらもほかのページの画像をそのまま読み込みます。

| 絵 | ファイル | 出典 | 許諾 |
| --- | --- | --- | --- |
| 夜の橋 | [night-0.webp](../../../public/image-stabilizer/night-0.webp) | Jan Senderek, [Bay Bridge at night](https://commons.wikimedia.org/wiki/File:Bay_Bridge_at_night_%28Unsplash%29.jpg)（Wikimedia Commons） | CC0 1.0 |
| 観覧車 | [wheel.jpg](../../../public/lcd/wheel.jpg) | DimiTalen, [View of Barcelona with the Giradabo ferris wheel in the foreground, 2023](https://commons.wikimedia.org/wiki/File:View_of_Barcelona_with_the_Giradabo_ferris_wheel_in_the_foreground,_2023.jpg)（Wikimedia Commons） | CC0 1.0 |

夜の橋は暗い部分が黒まで落ちていないので、いちばん暗い色を引いてから映します。

## 値の出典

| 値 | 出典 |
| --- | --- |
| 各層の厚さ（40・15・40 nm）・準位・発光材料の割合 15% | [Yadav ほか](https://doi.org/10.1038/s41598-020-66946-2) の本文と表 1 |
| 電子と正孔の移りやすさの大小の順 | 同上 |
| 素子の厚さが 1 µm 未満であること、発光の種類ごとの上限、取り出せる光の割合 約 20% | [Chen ほか](https://doi.org/10.1038/lsa.2017.168) |
| 小型の画面は塗り分け、大型テレビは白い光とカラーフィルターを使うこと | 同上 |
| 青の副画素が大きい理由、発光材料の寿命 | 同上 |
| 一重項と三重項の割合 1:3、カラーフィルターで明るさが約半分になること | [双葉電子工業](https://www.futaba.co.jp/product/oled/about) |
| ダイヤ形の並びと、副画素の形・大きさ | [DisplayMate の Galaxy S4 の測定](https://www.displaymate.com/Galaxy_S4_ShootOut_1.htm) |
| 緑の副画素の数が赤や青の 2 倍であることと、その理由 | [oled-info](https://www.oled-info.com/pentile)、[Fang ほか](https://doi.org/10.1017/ATSIP.2012.3) |
| 画素の回路と電流の式 | [Fan ほか](https://doi.org/10.3390/mi12121514) の式 (1) |
| 焼き付き | [ITmedia PC USER](https://www.itmedia.co.jp/pcuser/articles/1910/31/news003_2.html) |
| 白い光を作る発光層の組み合わせが世代で違うこと | [LG Display](https://www.lgdisplay.com/eng/technology/tandem-woled)、SID Digest [63-3](https://sid.org/Portals/sid/Files/SID-Digest/docs/63-3.pdf)・[63-4](https://sid.org/Portals/sid/Files/SID-Digest/docs/63-4.pdf) |
| 分子から分子へ移る割合の式 | [Miller と Abrahams](https://doi.org/10.1103/PhysRev.120.745) |

## 出典がなく、見やすさや計算から決めた値

- 1 段の厚さ 2.5 nm と、図の中の分子の数・大きさ・揺れ方
- 電極の準位（陰極 2.72 eV・陽極 5.48 eV）
- 準位のばらつき 0.05 eV と、比誘電率 3.5
- 電流 100% で 1 秒に流れる電子の数 1.1 個
- 励起子が金属に吸収される距離 20 nm
- スマートフォンの陽極にある金属の、手前の透明な電極の厚さ 10 nm
- 画素の数と大きさ。スマートフォンは 2400×1200 で 460 ppi、テレビは 3840×1920 で 65 型ほど

`table.json` は [measure.ts](measure.ts) で計算した結果です。層の値を変えたら作り直します。

## 確認できなかったこと

- テレビの副画素の順。赤・白・青・緑と仮定した
- 赤と青の発光材料の準位。緑と同じ値で計算する
- 最近の機種の副画素の寸法
