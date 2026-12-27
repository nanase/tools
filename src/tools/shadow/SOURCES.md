# シャドウマップの出典

影の計算は [shader.ts](shader.ts) の `shadow`、描画は [engine.ts](engine.ts)、場面の形は [scenes.ts](scenes.ts) にあります。

## 素材

面に貼る画像は [Poly Haven](https://polyhaven.com/) の CC0 の素材です。色の画像（1K）だけをダウンロードし、1024 × 1024 の WebP に変換して `public/shadow/` に置いています。CC0 なので表記は必須ではありませんが、作者を記録します。

| ファイル | 使用箇所 | 素材 | 作者 | 利用条件 |
| --- | --- | --- | --- | --- |
| `pave.webp` | 敷石・歩道 | [Concrete Pavement 02](https://polyhaven.com/a/concrete_pavement_02) | Charlotte Baglioni | CC0 |
| `asphalt.webp` | 街路の車道 | [Asphalt 02](https://polyhaven.com/a/asphalt_02) | Rob Tuytel | CC0 |
| `brick.webp` | れんがの壁 | [Brick Wall 001](https://polyhaven.com/a/brick_wall_001) | Rob Tuytel・Dimitrios Savva | CC0 |
| `plaster.webp` | 部屋と庭の壁 | [Plastered Wall 04](https://polyhaven.com/a/plastered_wall_04) | Rob Tuytel | CC0 |
| `conc.webp` | 階段・石の縁 | [White Plaster 02](https://polyhaven.com/a/white_plaster_02) | Rob Tuytel | CC0 |
| `wood.webp` | 椅子・机・ベンチ・木の柵 | [Oak Wood Planks](https://polyhaven.com/a/oak_wood_planks) | Dimitrios Savva | CC0 |
| `floor.webp` | 部屋の床 | [Hinoki Planks](https://polyhaven.com/a/hinoki_planks) | Charlotte Baglioni | CC0 |
| `bark.webp` | 木の幹と枝 | [Japanese Zelkova Bark](https://polyhaven.com/a/japanese_zelkova_bark) | Charlotte Baglioni | CC0 |
| `grass.webp` | 芝 | [Leafy Grass](https://polyhaven.com/a/leafy_grass) | Charlotte Baglioni | CC0 |
| `soil.webp` | 土の道 | [Grass Path 3](https://polyhaven.com/a/grass_path_3) | Rob Tuytel | CC0 |

次の物は外部の素材を使わず、[scenes.ts](scenes.ts) と [mesh.ts](mesh.ts) の計算で形を作っています。

- 椅子・机・ベンチ・鉢植え・ボール
- 木・枝・葉・落ち葉・生け垣
- 柵・階段・手すり・石垣
- 建物・街灯・車・横断歩道
- 部屋の電球・笠・湯のみ・花瓶・本

## 計算の出典

| 内容 | 出典 |
| --- | --- |
| 光源から見た深度を記録して比べる方法、面が自分に影を落とすのを防ぐバイアス | Williams 1978 |
| 比べた結果を平均する PCF | Reeves・Salesin・Cook 1987 |
| 半影の幅の式 `(dr − db) × L ÷ db`、遮る物の探索 36 点・平均 64 点 | Fernando 2005（PCSS）とそのサンプルのシェーダ |
| シャドウアクネとピーターパン現象の呼び名、傾きに応じたバイアス | Microsoft Learn “Common Techniques to Improve Shadow Depth Maps” |

論文と文書の一覧は [Theory.astro](Theory.astro) の「出典」にあります。

次の値には出典がなく、見やすさと目安から決めました。

- 場面の大きさ・太陽の高さと向き・シャドウマップに収める範囲
- 見どころごとの解像度とバイアス（[params.ts](params.ts) の `caseOpt`）
- 傾きに応じたバイアスの係数 0.75 と `tan θ` の上限 8
- 平均する点の並べ方
- 光の強さ・空の色・霧・彩度
