# 小型ロケットの出典

飛行の計算は [flight.ts](flight.ts)、大気と風は [atmosphere.ts](atmosphere.ts)、条件の範囲は [params.ts](params.ts)、音は [sound.ts](sound.ts) にあります。

資料は 2026-12-31 と 2027-01-01 に確認しました。

## 地面の画像

`public/sounding-rocket/` の画像は、次の素材を [scripts/sounding-rocket-land.ts](../../../scripts/sounding-rocket-land.ts) で加工したものです。

| ファイル | 使用箇所 | 出典 | 利用条件 |
| --- | --- | --- | --- |
| `c0`〜`c4.webp` | 中心から 230 km までの色 | USGS The National Map の [USGSImageryOnly](https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer)（NAIP の航空写真） | パブリックドメイン |
| `c5`・`c6.webp` | 中心から 2,600 km までの色 | 同じサーバが広い範囲で返す [Blue Marble Next Generation](https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/)（NASA Earth Observatory） | NASA の画像。表記は必須ではないが、出典を記録する |
| `h0`〜`h6.webp` | 標高 | [USGS 3D Elevation Program (3DEP)](https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer)、2026-12-22 版 | パブリックドメイン |

- 提供元が求める表記は「Map services and data available from U.S. Geological Survey, National Geospatial Program.」
- 色は加工している。州ごとの撮影日による違いをそろえ、空気の青いかすみを減らし、海を暗くした
- 航空写真 1 枚ごとの提供元と、Blue Marble の利用条件の正式な名前は確認できていない

機体・観客・車・雲・煙・パラシュートの形と音は、外部の素材を使わず計算で作っています。

## 計算の値

| 項目 | このツールの値 | 出典 |
| --- | --- | --- |
| 大気 | 標準大気。地上の気温との差は高度 11 km までに 0 へ戻す | [U.S. Standard Atmosphere, 1976](https://ntrs.nasa.gov/citations/19770009539) |
| 固体の推進薬の比推力（真空） | 257.7 秒 | [Aftershock II](https://www.uscrpl.com/aftershock-ii) の全力積 229,212 N·s と推進薬の重さ 200 lb から計算 |
| ハイブリッドの燃え方 | 最後の 4 割は弱い燃焼 | [HEROS 3](https://doi.org/10.2322/tastj.16.312) |
| 液体の推進薬の比推力（真空） | 249 秒 | [EUCASS2017-418](https://doi.org/10.13009/EUCASS2017-418) の 500 N 級エンジンの設計値を真空の値へ換算 |
| 標準の燃焼時間 | 25 秒 | Improved Orion の 24 秒に近い値。NASA TP-20230006855 の付録 A.2 |
| ドローグシュートを開く高度 | 4.6 km | [REXUS User Manual v7.17](https://rexusbexus.net/wp-content/uploads/2021/12/RX_UserManual_v7-17_26Nov21.pdf) の 4.1.4 節（15,000 ft） |
| メインパラシュートを開く高度 | 地面から 1 km | EUCASS2019-0411 |
| 先端を分ける時期 | 最高点の 2 秒後 | 最高点で分けることは Aftershock II と EUCASS2019-0411。推力が弱く、最高点を過ぎても燃えているときは燃焼終了の 2 秒後（仮の値） |
| 観客までの距離 | 640 m | Tripoli Research Safety Code（2009 年 1 月版）の 2,000 ft より外側。現行版は未確認 |
| 上空での音の弱まり | 式は聞こえ方に合わせた | 薄い空気で弱まることは [Sutherland・Bass (2004)](https://doi.org/10.1121/1.1631937) |
| 機首が風上へ向く動き | 剛体の回転として計算 | [NASA Glenn Research Center](https://www1.grc.nasa.gov/beginners-guide-to-aeronautics/rocket-weather-cocking/) |

## 検算

| 項目 | 計算 | 比べた値 |
| --- | --- | --- |
| Aftershock II の最高点（海抜） | 142.9 km | 143.4 ± 8.3 km |
| Aftershock II の最高速度 | 1,725 m/s | 1,610 m/s |
| [Traveler IV](https://www.uscrpl.com/traveler-iv) の最高点（海抜） | 約 97 km | 103.6 ± 5.0 km |
| 空気がないときの速度の増え方 | 1,507.1 m/s | 1,507.0 m/s（ツィオルコフスキーの式から重力の分を引いた値） |
| 空気がないときの最高点 | 136.71 km | 136.73 km（エネルギーの式） |

- Aftershock II の直径 0.218 m・全長 4.27 m・発射角 85°・気温 20 ℃・追い風 3 m/s は資料で確認できず、仮の値を使った。無風にするか気温を 5 ℃ 上げると、最高点は 1〜2 km 低くなる
- Traveler IV は推進薬の重さが公表されていない。最高速度が公表値と同じになる重さを選んだので、比べられるのは最高点だけである
- 最高速度が 7 % 高いので、速く飛んでいる間の空気抵抗が小さすぎる可能性がある

## 出典のない仮の値

- 速度で変わる抗力係数、尾翼の力、自転の速さ
- 固体（低煙）の比推力 239 秒とハイブリッドの比推力 236 秒。どちらも公表値からの見積もり
- 推力の時間変化と、ノズルの出口の面積
- パラシュートの抗力面積（0.86 m² と 32 m²）と、開くまでの時間、揺れの速さ
- 高度による風の強さの変化
- 表面温度を求める板の厚さ 3 mm と、先端からの距離 0.5 m
- 雲の底の高さ（発射地点から 2.5 km）と厚さ 1.1 km
- 炎・煙・砂ぼこり・海の波・浮いた機体の動き
