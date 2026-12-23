![Tools + Simulators: 電子から音響・光学・天文まで](.github/banner.svg)

電子回路の計算と、楽器・光学・天文のシミュレーションができるツール集です。

<https://nanase.cc/tools/>

## 動かし方

[mise](https://mise.jdx.dev/) で Node と bun を入れてから、次を実行します。

```sh
mise install
bun install
bun run dev
```

<http://localhost:4321/tools/> で開きます。ほかのコマンドと公開の仕組みは [DEVELOPMENT.md](DEVELOPMENT.md) にあります。

## ライセンス

MIT です。

ただし、次のデータには元のライセンスが付きます。出典とライセンスはリンク先にあります。

- 楽器のページの曲: [SCORES.md](SCORES.md)
- ハロ（暈）のページの写真（`public/photos/halo/`）: [src/tools/halo/photos.ts](src/tools/halo/photos.ts)
- 日食のページのデータ: [src/tools/solar-eclipse/SOURCES.md](src/tools/solar-eclipse/SOURCES.md)
- 月のページのデータ: [src/tools/moon/SOURCES.md](src/tools/moon/SOURCES.md)
- 木星のページのデータとコード: [src/tools/jupiter/SOURCES.md](src/tools/jupiter/SOURCES.md)
- 土星のページのデータとコード: [src/tools/saturn/SOURCES.md](src/tools/saturn/SOURCES.md)
- 日の出と日の入りのページのデータ: [src/tools/sunrise/SOURCES.md](src/tools/sunrise/SOURCES.md)
- ヴァイオリンの f 字孔の輪郭を使う次のもの: [src/tools/violin/SOURCES.md](src/tools/violin/SOURCES.md#図の画像)
  - ページの図の画像（`src/tools/violin/bake/` の WebP 4 枚）
  - 輪郭の点の列（`src/lib/cards/shared/violin-shapes.ts` の `FHOLE`）
  - カードの図柄（`src/lib/cards/arts/vn.ts`）
- 式の書体（`src/assets/fonts/lm-math-web.woff2`）: [src/assets/fonts/SOURCES.md](src/assets/fonts/SOURCES.md)
