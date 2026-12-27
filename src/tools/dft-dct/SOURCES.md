# DFT と DCT の出典

写真はどれも CC0 で公開されたものです。縞・しくみの図・カードの図柄は自作しました。

## 写真

| `id` | サンプル画像 | 出典 | 作者 | ライセンス | ファイル |
| --- | --- | --- | --- | --- | --- |
| `teapot` | ティーポット | [Teapot and mug on table (Unsplash)](https://commons.wikimedia.org/wiki/File:Teapot_and_mug_on_table_(Unsplash).jpg) | Jorge Garcia | CC0 1.0 | `public/dft-dct/teapot.webp` |
| `tulip` | チューリップ | [Tulip Field (Unsplash)](https://commons.wikimedia.org/wiki/File:Tulip_Field_(Unsplash).jpg) | Peter Kasprzyk | CC0 1.0 | `public/dft-dct/tulip.webp` |
| `night` | 夜の橋 | [手ぶれ補正の出典](../image-stabilizer/SOURCES.md)の `night` | Jan Senderek | CC0 1.0 | `public/image-stabilizer/night-0.webp` |
| `wheel` | 観覧車 | 同じく `wheel` | DimiTalen | CC0 1.0 | `public/image-stabilizer/wheel-0.webp` |
| `clock` | 時計塔 | 同じく `clock` | UK bus Image | CC0 1.0 | `public/image-stabilizer/clock-1.webp` |
| `brick` | れんがの壁 | [シャドウマップの出典](../shadow/SOURCES.md)の `brick.webp` | Rob Tuytel・Dimitrios Savva | CC0 | `public/shadow/brick.webp` |

- ほかのページの写真はコピーを作らず、同じファイルを読み込む。切り取る範囲は [photos.ts](photos.ts) にある
- ティーポットとチューリップは元の写真から次の正方形を切り出し、1024 画素に縮小して品質 86 の WebP にした

| `id` | 元の写真の大きさ | 縮小後の幅 | 切り出しの左上 | 一辺 |
| --- | --- | --- | --- | --- |
| `teapot` | 5937×3958 | 1920 | 604, 141 | 1138 |
| `tulip` | 3000×2250 | 1920 | 320, 0 | 1280 |

## 計算

| 内容 | 出典 |
| --- | --- |
| 2 次元の DFT と DCT の式、係数の大きさのそろえ方、折り返し | G. Strang, “[The Discrete Cosine Transform](https://doi.org/10.1137/S0036144598336745),” SIAM Review, 41(1), 135–147, 1999 |
| 端の段差が変換結果に作る十字、写真を 2 枚の画像に分ける式（定理 2 の式 11） | L. Moisan, “[Periodic plus Smooth Image Decomposition](https://doi.org/10.1007/s10851-010-0227-1),” J. Math. Imaging Vision, 39(2), 161–179, 2011 |

次の値は出典がなく、見え方で決めました。

| 値 | 決め方 |
| --- | --- |
| 層の境目 8・20・48・110・220 回 | どのサンプル画像でも、1 枚足すたびに写真の変わり方が見える |
| 変換結果の明るさ log₁₀(1 + 強さ) ÷ 4 | 弱い波の模様と強い波の差がどちらも見える |
| 段差から出た分が 0.3 より弱い波は赤くしない | 丸めの誤差が赤く出ない |
| 端がつながるとみなす差（隣の画素の差の 1.4 倍 + 2 段） | サンプル画像 7 枚の判定が並べた写真の見た目と合う |
