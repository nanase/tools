# 偏光の出典

池・店・空・机の景色は CC0 の素材と自作の形から作った画像に、反射・散乱・偏光板の計算を重ねて描いています。景色の見る向きは [scenes.ts](scenes.ts)、計算は [view-shaders.ts](view-shaders.ts) にあります。
光の道すじの図は [solids.ts](solids.ts) の形だけで描き、外部の素材は使っていません。

## 画像

素材はすべて [Poly Haven](https://polyhaven.com/) のもので、CC0 1.0 です。配布元は `https://polyhaven.com/a/<名前>` です。

| ファイル | 使う場所 | 素材 |
| --- | --- | --- |
| `lake.webp` | 池に映る空と木 | 周りの光 `troodos_pond_footbridge` |
| `bed.webp` | 池の底 | 面の画像 `ganges_river_pebbles` |
| `koi.webp` | 泳ぐ鯉 5 種 | 形と模様は自作。周りの光 `troodos_pond_footbridge` |
| `street.webp` | 店のガラスに映る通り | 周りの光 `venetian_crossroads` |
| `shop.webp` | 店の中と外の壁 | 下の表 |
| `sky.webp` | 青空と雲 | 周りの光 `rosendal_plains_1` |
| `desk.webp`・`screen.webp` | 机と、液晶の画面の光 | 下の表 |

`shop.webp`・`desk.webp`・`screen.webp`・`koi.webp` は Blender 4.5 LTS で描きました。

| 場面 | モデル | 面の画像 | 周りの光 |
| --- | --- | --- | --- |
| 店 | `potted_plant_02`・`tea_set_01`・`wicker_basket_01`・`croissant`・`decorative_book_set_01`・`brass_vase_01`・`ceramic_vase_01` | `plastered_wall`・`brown_planks_03` | `venetian_crossroads` |
| 机 | `tea_set_01`・`potted_plant_02` | `wood_table_001` | `comfy_cafe` |

店の壁・窓わく・棚と、ノートパソコンとその画面の画像は自作です。実在の製品の形やロゴは使っていません。

### 加工

- 周りの光は明るさの平均をそろえ、平方根を取って 8 ビットの WebP にした。シェーダで 2 乗して戻す
- `lake.webp` は地平線より上だけ、`street.webp` はガラスに映る範囲だけを残した
- `sky.webp` は太陽の反対側の左右 56°、仰角 -6°〜56° だけを残した
- 机は画面を消した画像と画面の光だけの画像に分けて描いた。画面の光だけを偏光させるためである

## 値の出典

| 値 | 出典・決め方 |
| --- | --- |
| 水の屈折率 1.333、ガラスの屈折率 1.52 | 可視光での代表的な値 |
| 青空の偏光の最大値 80 % | 太陽の高さ 30° で約 60 %、地平線で 85 % という測定の範囲から選んだ。[Harrington ほか](https://arxiv.org/abs/1105.2615) |
| テープ 1 枚の厚さ 30 µm・複屈折 0.012（積は 360 nm） | [Slepkov](https://arxiv.org/abs/2206.06983) の表 1 の荷造り用のテープ |
| 液晶の層の厚さと複屈折の積 476 nm | 振動の向きが 90° 回る条件から、550 nm について求めた。式は [Gheorghiu と Panasyuk](https://arxiv.org/abs/1705.02683) の式 (8) |

次の値には出典がなく、見やすさと目安から決めました。

- 液晶の屈折率 1.52 と 1.62、電圧と分子の傾きの関係、3 段階の電圧
- 図の中の波の長さ・速さ・振れ幅
- 池の深さ・水のにごり・水面の波・鯉の泳ぎ方
- 景色の明るさ。円の中は計算より 1.25 倍明るい
- 写真の青い所を青空の光とみなす境目
- 液晶の画面の光の振動の向き 45°

## 解説の出典

解説の文書は [Theory.astro](Theory.astro) の「出典」にあります。
