# 画像の拡大縮小のサンプル画像の出典

サンプル画像は外部の画像や写真を使わず、このリポジトリのプログラムで描いています。月面だけは NASA の公開データから計算しています。

| サンプル画像 | ファイル | 作り方 | ライセンス |
| --- | --- | --- | --- |
| 湖畔 | [lakeside.webp](../../../public/image-resize/lakeside.webp) | 光の経路を計算して自作 | リポジトリと同じ |
| 駅 | [station.webp](../../../public/image-resize/station.webp) | 光の経路を計算して自作 | リポジトリと同じ |
| 市松 | [spheres.webp](../../../public/image-resize/spheres.webp) | 光の経路を計算して自作 | リポジトリと同じ |
| 月面 | [limb.webp](../../../public/image-resize/limb.webp) | 高さと色のデータに日を当てて計算 | 元のデータはパブリックドメイン |

名前の末尾が `-s` のファイルは、画像を選ぶボタンに表示する縮小版です。

新聞・地形図・ドット絵・テストカードはブラウザの中で描きます。画像ファイルはありません。

## 自作の 3D の場面

[scripts/image-resize-samples.ts](../../../scripts/image-resize-samples.ts) で描きます。形・材質・露出は [scripts/image-resize-scenes/](../../../scripts/image-resize-scenes/) にあります。

```sh
bun scripts/image-resize-samples.ts <lakeside | station | spheres> [1 画素の光線の数] [出力先]
```

## 月面

[scripts/image-resize-moon.ts](../../../scripts/image-resize-moon.ts) で描きます。

```sh
bun scripts/image-resize-moon.ts [出力先]
```

高さと色は [月のデータの出典](../moon/SOURCES.md)にある `height8.png` と `color8.jpg` を使います。
