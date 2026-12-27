# オートフォーカスの出典

カメラの画面の写真は、パブリックドメインか CC0 の素材を距離ごとに切り分け、3D の描画と重ねて作りました。図は [draw.ts](draw.ts)・[inside.ts](inside.ts)・[figures.ts](figures.ts) で描いています。

## 写真

| 場面 | 使った部分 | 素材 | 作者・ライセンス |
| --- | --- | --- | --- |
| 街角 | 猫 | [Marnhe du Plooy 2014 (Unsplash).jpg](https://commons.wikimedia.org/wiki/File:Marnhe_du_Plooy_2014_(Unsplash).jpg) | Marnhe du Plooy、CC0 |
| 街角 | 遠くの建物 | [Vyborg - Old town and Knight's House - 2026-08.jpg](https://commons.wikimedia.org/wiki/File:Vyborg_-_Old_town_and_Knight%27s_House_-_2026-08.jpg) | Александр Сигачёв、CC0 |
| 喫茶店 | 窓の外の花 | [SZ Shenzhen Longgang JiHua 18 Ganli Road Gankeng Ancient Town old houses n flora April 2025 R12S 06.jpg](https://commons.wikimedia.org/wiki/File:SZ_Shenzhen_Longgang_JiHua_18_Ganli_Road_Gankeng_Ancient_Town_old_houses_n_flora_April_2025_R12S_06.jpg) | TIADMEAEYPM、CC0 |
| 湖 | 雪の山と空 | [Jackson Lake Overlook (40350844930).jpg](https://commons.wikimedia.org/wiki/File:Jackson_Lake_Overlook_(40350844930).jpg) | GrandTetonNPS、パブリックドメイン |
| 湖 | 水面 | [Stormy Skies Above Jackson Lake and the Tetons (28284764448).jpg](https://commons.wikimedia.org/wiki/File:Stormy_Skies_Above_Jackson_Lake_and_the_Tetons_(28284764448).jpg) | GrandTetonNPS、パブリックドメイン |
| 湖 | ヨット | [Catalina 28 Mk II sailboat Lake Effect 5092.jpg](https://commons.wikimedia.org/wiki/File:Catalina_28_Mk_II_sailboat_Lake_Effect_5092.jpg) | Ahunt、CC0 |
| 湖 | カモメと岩 | [Portside Drama.](https://www.flickr.com/photos/24490288@N04/55559152808) | Terry Kearney、CC0 1.0 |
| 動物園 | シマウマ・塀・地面・遠くの屋根 | [Chapman's Zebra (Equus burchellii chapmanni)](https://www.flickr.com/photos/59724445@N07/5798277289) | Vladislav Litvinov、CC0 1.0 |
| 動物園 | キリン | [Giraffe](https://www.flickr.com/photos/106648653@N05/38177101112) | upsidedown astronomer、CC0 1.0 |

3D の描画には Blender 4.5 LTS と [Poly Haven](https://polyhaven.com/) の素材を使いました。どれも CC0 1.0 で、配布元は `https://polyhaven.com/a/<名前>` です。

| 場面 | モデル | 面の画像 | 周りの光 |
| --- | --- | --- | --- |
| 街角 | `planter_box_02`・`periwinkle_plant`・`street_lamp_02` | `cobblestone_floor_08`・`plastered_wall`・`brown_planks_03` | `german_town_street` |
| 喫茶店 | `tea_set_01`・`book_encyclopedia_set_01`・`potted_plant_02`・`croissant` | `wood_table_001`・`brown_planks_03` | `comfy_cafe` |
| 湖 | `periwinkle_plant` | なし | `delta_2` |
| 動物園 | なし | なし | `delta_2` |

金網・看板・壁・窓・ブラインド・縦格子・吊り下げの明かり・石の塀は自作です。

### 加工

- 写真から物を切り抜き、切り抜いた跡を周りの色で埋めた
- ヨットの帆のマーク・番号・船名を消した
- 地面・机・水面は距離ごとに分け、奥行きに沿ってぼけ方が変わるようにした
- 夜の写真は昼の写真から作り、暗くして明かりを追加している（[photos.ts](photos.ts)）
- 距離と位置は `photo/<場面>/layers.json` にある。距離は実際の撮影距離ではなく、違いが分かるように決めた値

## 計算の値

| 値 | 決め方 |
| --- | --- |
| 焦点距離 85 mm・撮像素子 36×24 mm | 人や動物の撮影で広く使われる組み合わせ |
| ピントが合ったとみなすぼけの径 0.03 mm | 36×24 mm の撮像素子で広く使われる値 |
| 像のずれの式 | 半円の重心を通る光から求めた。ぼけの大きさに比例することは Garg らの論文と一致する |
| 差の絶対値の合計と、画素より細かい位置の求め方 | US 9,973,679 B2 の方法にならった |

次の値には出典がなく、見やすさで決めました。

- レンズの速さの上限 45 mm/s と加速度 1100 mm/s²
- 1 回の測定にかかる時間 1/60 秒
- ノイズの量。明るさ 12 EV・F1.4 で 1 画素あたり 0.12 % とし、光の量の平方根に反比例させる
- ずれが決まったとみなすかどうかの境目
- コントラスト方式で 1 回に動かす量

## 苦手な被写体

模様のない面・同じ模様の繰り返し・距離の違う物の混在・暗い場所が苦手なことは、次の資料で確認しました。特定のメーカーの名前は画面に表示しません。

- [Canon のサポート情報](https://asia.canon/en/support/8202538700)と EOS 70D の使用説明書
- Nikon D100 の使用説明書
- Pentax K-r の使用説明書

像がずれる向きと量、コントラスト方式の往復の動きは、[豊田堅二氏の連載「ミラーレスカメラ・テクノロジー」第 3 回](https://dc.watch.impress.co.jp/docs/column/ml/1186808.html)も参考にしました。

## 解説の出典

解説の文書は [Theory.astro](Theory.astro) の「出典」にあります。
