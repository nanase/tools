# 手書き文字認識のデータの出典とライセンス

手書き文字認識のページの初期データは、外部のデータを加工したものです。このデータにはリポジトリの MIT ライセンスではなく、元のデータのライセンスが付きます。

| データ | ファイル | ライセンス |
| --- | --- | --- |
| 初期データ（数字 0〜9 を 30 件ずつ） | [data.ts](data.ts) | CC BY 4.0 |

ページのフッタには、初期データの出典とライセンスを表示します。

## 作り直し

```sh
bun run data:handwriting-data [保存先]
```

保存先に元のファイルがなければダウンロードします。zip の展開に unzip（なければ tar）、`.Z` の展開に gzip を使います。

## 初期データ（Optical Recognition of Handwritten Digits）

- 出典: E. Alpaydin, C. Kaynak, [Optical Recognition of Handwritten Digits](https://archive.ics.uci.edu/dataset/80/optical+recognition+of+handwritten+digits), UCI Machine Learning Repository, 1998
- DOI: [10.24432/C50P49](https://doi.org/10.24432/C50P49)
- ライセンス: [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- 使ったファイル: `optdigits-orig.tra.Z`（32 × 32 の白黒の画像 1934 件）
- 加工
  - 数字ごとに 30 件を、ファイルの中で等間隔に選んだ
  - ページで描いた文字と同じ方法（`model.ts` の `normalize`）で 16 × 16 に縮小し、濃さを 4 ビットにした
