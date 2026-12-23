# デモザイクのテスト画像の作り方

`public/demosaic/` のテスト画像は、自作のパストレーシングで計算して描いた絵です。写真・画像生成・ほかの人の素材は使っていません。

- 描画: [render.ts](../../../scripts/demosaic-scene/render.ts)
  - 場面は同じフォルダの `<名前>.glsl`、文字の面は `<名前>.tex.js`
- 大きさ: 384 × 256。1 画素は画素の面積の平均
- 形式: 可逆の WebP。圧縮の劣化を手法の誤差に混ぜないため

- 場面
  - 街角（`street`）: 奥へ続く柵、瓦屋根、自転車、レコードの看板、立て看板
  - 机の上（`desk`）: 本、ものさし、レコード、織物、色鉛筆

```sh
bun scripts/demosaic-scene/render.ts street street.png 360
cwebp -lossless -m 6 -exact street.png -o public/demosaic/street.webp
```
