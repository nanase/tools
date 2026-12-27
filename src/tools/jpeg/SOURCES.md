# JPEG のサンプル画像の出典

サンプル画像 `public/still/still.webp`（机の上の静物）は自作です。写真、生成 AI の画像、ほかの人の素材は使っていません。

- 距離関数で表した場面を、WebGL の自作のレイトレーシングで描く
- 物に印刷した文字は macOS の Hiragino Sans・Helvetica Neue・Arial で描き、テクスチャの画像にして貼る
- 画像の破損のページのサンプル画像「静物」も同じファイルを使う

## 作り直し

```sh
bun run data:still-images [名前 ...]
```

場面は [still-images-scenes.ts](../../../scripts/still-images-scenes.ts)、物に印刷する文字と模様は [still-images-textures.ts](../../../scripts/still-images-textures.ts) にあります。

WebP への変換には cwebp を使い、可逆で保存します。元の画像に色差の間引きや量子化の跡があると、このページで比べる JPEG の劣化と区別できなくなるためです。
