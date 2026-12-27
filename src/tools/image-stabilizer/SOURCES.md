# 手ぶれ補正の写真と値の出典

## 写真

被写体の写真はどれも Wikimedia Commons にある CC0 かパブリックドメインの作品です。リポジトリの MIT ライセンスではなく、作品ごとのライセンスが付きます。

| `id` | 被写体 | 作品 | 作者 | ライセンス |
| --- | --- | --- | --- | --- |
| `clock` | 時計塔 | [ALT clock tower 2026](https://commons.wikimedia.org/wiki/File:ALT_clock_tower_2026.jpg) | UK bus Image | CC0 1.0 |
| `board` | バス停 | [SasayamaSangyoHSMaeN WingShinki 20230616](https://commons.wikimedia.org/wiki/File:SasayamaSangyoHSMaeN_WingShinki_20230616.jpg) | Olegushka | CC0 1.0 |
| `wheel` | 観覧車 | [View of Barcelona with the Giradabo ferris wheel in the foreground, 2023](https://commons.wikimedia.org/wiki/File:View_of_Barcelona_with_the_Giradabo_ferris_wheel_in_the_foreground,_2023.jpg) | DimiTalen | CC0 1.0 |
| `night` | 夜の橋 | [Bay Bridge at night (Unsplash)](https://commons.wikimedia.org/wiki/File:Bay_Bridge_at_night_%28Unsplash%29.jpg) | Jan Senderek | CC0 1.0 |
| `tram` | 走る路面電車 | [Kenosha Streetcar 2024-08-13](https://commons.wikimedia.org/wiki/File:Kenosha_Streetcar_2024-08-13.jpg) | GR_Pei | パブリックドメイン |

- 取得日: 2026-12-24
- ライセンスと作者は、Commons の API が返した値で確認した
- 写真の縮小と切り出しは [scripts/image-stabilizer-photos.ts](../../../scripts/image-stabilizer-photos.ts) で行う。元の写真はリポジトリに入れない

```sh
bun run data:image-stabilizer-photos <元の写真のフォルダ> [id ...]
```

元の写真のフォルダはリポジトリの外に置き、写真を上の表の `id` の名前（`clock.jpg` など）で入れます。

作り方は次のとおりです。

- 横 3・縦 2 に切る。時計塔だけは、車のナンバーと看板が入らないように上側を使う
- 写真の全体と、横の 64 %・33 %・17 % の範囲を切り出して 4 段階にする（[subjects.ts](subjects.ts) の `LEVELS`）
- 横 2,000 画素を超える段階の画像を縮め、品質 84 の WebP にする。細かい模様の多いバス停・観覧車・路面電車は、横 1,600 画素・品質 60 にする
- 路面電車は 3 枚に分ける
  - `tram-<段>.webp`: 電車を消した背景。電車の両端を折り目にして、外側の景色を内側へ折り返す。電車に隠れて見えない中央は単色にする
  - `tram-<段>-car.webp`: 電車だけを残した写真
  - `tram-<段>-mask.webp`: 電車の輪郭。写真を見て多角形で取った
- 色と明るさは変えない

## 手の揺れ

値は [shake.ts](shake.ts) にあります。

| 値 | このページ | 出典 |
| --- | --- | --- |
| 手持ちのカメラの角速度の平均 | 2.18°/秒 | Xiao ほか（2007）のデジタルスチルカメラの測定値 |
| 揺れの周波数 | 28 Hz まで。1 Hz 前後と 8〜11 Hz が大きい | ST の白書の図 8 |
| 大きな揺れ | 手持ちの 6 倍 | 可動範囲の端に当たる様子が見えるように選んだ値 |
| 細かく速い揺れ | 30 Hz、振幅 0.035° を足す | 遅れが見えるように選んだ値 |

- 周波数ごとの大きさは図 8 から読んだおおよその形で、測定データそのものではない
- 揺れは周波数の違う正弦波の和で作り、位相と大きさを番号から決まる乱数で散らす。同じ番号なら同じ揺れになる

## 路面電車の動き

- 時速 25 km・距離 52 m とした。車体の長さを約 14 m とすると、50 mm の画角に写った大きさがこの距離に合う
- 速さはこのページで決めた値で、写真を撮ったときの速さではない

## 補正

| 値 | このページ | 出典 |
| --- | --- | --- |
| レンズシフトで補正できる角度 | ±1° | ソニーの特許 US 5,822,122 A。±1° あれば実際の揺れの補正に足りると書かれている |
| センサーの可動範囲 | ±1.5 mm | PENTAX K-1 の仕様にある構図微調整の範囲（上下左右 ±1.5 mm） |
| 部品が目標を追う速さ | 75 Hz、減衰比 0.7 の 2 次遅れ | 目標に 0.02 秒以内で着く設計の例（Wang ほか、2017）に収まるように選んだ値 |
| ゆっくりした動きを除く境界の周波数 | 0.04 Hz | このページで決めた値 |

- US 5,822,122 A の ±1° は、角度を変えられるプリズムで補正する方式の値。補正レンズの方式にも当てはめた
- K-1 の ±1.5 mm は撮影者が構図の調整に使える範囲で、手ぶれ補正で動く範囲としては公表されていない
- 補正に使う 2 軸のコイル・磁石・位置センサーの配置は、キヤノンの特許 US 6,415,105 B1 の図を参考に簡略化した

## ぶれの幅

- 目立ち始めるぶれは 30 µm とした。35 mm 判で点とみなす円の直径によく使われる値で、「1 ÷ 焦点距離 秒」の目安とも合う（Xiao ほか、2007）
- 1 画素は 6 µm とした。横 36 mm に 6,000 画素が並ぶ大きさに当たる

## 文書

- Xiao, Pincenti, John, Johnson, “Camera motion and mobile imaging,” Proc. SPIE 6502, 650204, 2007: <https://doi.org/10.1117/12.706974>
- STMicroelectronics, “Optical image stabilization (OIS),” White paper: <https://www.st.com/resource/en/white_paper/ois_white_paper.pdf>
- Wang, Qiu, Chao, Sensors 17(10), 2333, 2017: <https://doi.org/10.3390/s17102333>
- Sony, US Patent 5,822,122 A: <https://patents.google.com/patent/US5822122A/en>
- Canon, US Patent 6,415,105 B1: <https://patents.google.com/patent/US6415105B1/en>
- リコーイメージング「PENTAX K-1 製品仕様」: <https://www.ricoh-imaging.co.jp/japan/products/k-1/spec/>
- CIPA, DC-X011-2014（英訳）: <https://corp.dxomark.com/wp-content/uploads/2025/11/CIPA-DC-X011-2014_E.pdf>
- 村田製作所「MEMS技術の基礎知識 ジャイロセンサ」: <https://www.murata.com/ja-jp/products/sensor/library/mems-basic/gyro>
- キヤノン「手持ち撮影の可能性を広げる手ブレ補正」: <https://global.canon/ja/quality/story/2023-image-stabilizer.html>
