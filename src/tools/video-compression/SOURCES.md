# 動画の圧縮の出典

場面の映像は米国国立公園局（National Park Service、NPS）が配布する動画の一部です。図とカードの図柄は自作しました。

## 映像

すべて 2026-12-25 に取得し、配布元のページで利用条件を確認しました。

| 素材 | 使う場面 | 撮影地 | 配布元のページ | 元の動画 | 使用箇所の開始時刻 | ライセンス |
| --- | --- | --- | --- | --- | --- | --- |
| `loco` | 走る機関車・場面の切り替わり・暗い場面のノイズ | グランドキャニオン国立公園 | [b-roll_hd29.htm](https://www.nps.gov/grca/learn/photosmultimedia/b-roll_hd29.htm) | `acf062ae-25e0-473c-9a5f-56871b2fab921080p.mp4` | 16.3 秒 | パブリックドメイン（条件 A） |
| `wolf` | 横へ動くカメラ | イエローストーン国立公園 | [vl_wolf.htm](https://www.nps.gov/yell/learn/photosmultimedia/vl_wolf.htm) | `yell-Wolves00102MTS1_1280x720.mp4` | 4.2 秒 | パブリックドメイン（条件 B） |
| `sheep` | 休むヒツジ | グランドキャニオン国立公園 | [b-roll_hd20.htm](https://www.nps.gov/grca/learn/photosmultimedia/b-roll_hd20.htm) | `919664dd-b22a-4e77-a318-513dda6de6a31080p.mp4` | 2.5 秒 | パブリックドメイン（条件 A） |
| `snow` | 降る雪 | イエローストーン国立公園 | [vl_snowfalling.htm](https://www.nps.gov/yell/learn/photosmultimedia/vl_snowfalling.htm) | `yell-Snow00472MTS_1280x720.mp4` | 2 秒 | パブリックドメイン（条件 B） |
| `rapids` | 急流 | グランドキャニオン国立公園 | [b-roll_hd12.htm](https://www.nps.gov/grca/learn/photosmultimedia/b-roll_hd12.htm) | `a7a63aa1-c522-406e-83d5-b2c5cdf86a7c1080p.mp4` | 2 秒 | パブリックドメイン（条件 A） |
| `air` | 空から見た崖 | グランドキャニオン国立公園 | [b-roll_hd10.htm](https://www.nps.gov/grca/learn/photosmultimedia/b-roll_hd10.htm) | `dd173aa9-0077-4e40-9438-8c7c81c169c31080p.mp4` | 5.3 秒 | パブリックドメイン（条件 A） |
| `bison` | 場面の切り替わりの後半 | イエローストーン国立公園 | [vl_bisonsummer.htm](https://www.nps.gov/yell/learn/photosmultimedia/vl_bisonsummer.htm) | `yell-341A2698MOV_1280x720.mp4` | 3 秒 | パブリックドメイン（条件 B） |

- 条件 A はグランドキャニオンの各ページの次の記載である
  - > The video files that may be downloaded from these web pages are "public domain" videos. You are free to use these videos without a release from the National Park Service. However, the videos must not be used to imply National Park Service endorsement
- 条件 B はイエローストーンの各ページの動画ごとにある次の記載である
  - > Copyright Info: Public domain

国立公園局がこのページを推奨していると受け取れる書き方をしません。画面の「映像の出典」には出典を書き、国立公園局が作ったものでも推奨するものでもないことを添えています。国立公園局の紋章は使いません。

### 加工

- 480×272 画素に縮めて上下か左右を切り、1 秒 15 コマで 40 コマ（`bison` は 20 コマ）を取り出した。横 5 コマずつ 1 枚に並べ、品質 82 の WebP にしている
- 「場面の切り替わり」は `loco` の 21〜34 コマ目、`bison` のすべて、`loco` の 35〜40 コマ目の順につないだ
- 「暗い場面のノイズ」は `loco` を暗くし、画素ごとに違うノイズを計算で足した（[scenes.ts](scenes.ts)）

### 作り直し

```bash
bun run data:video-compression-clips
bun run data:video-compression-sizes
```

1 つ目は元の動画を配布元から取得し、`clip/` の画像を作ります。ffmpeg が必要です。2 つ目で「場面ごとのデータ量」の表 [sizes.json](sizes.json) ができるので、符号化の計算を変えたときも実行してください。

## 計算の値

| 値 | 決め方 |
| --- | --- |
| マクロブロック 16×16 画素、動きベクトルの 1/4 画素の単位、隣の 3 ブロックの中央値からの予測、スキップ | [H.264（08/2021）](https://www.itu.int/rec/T-REC-H.264-202108-S/en)の定義 |
| 指数ゴロム符号の長さ | H.264 の 9.1 節 |
| 1 ビットの重さ λ = 0.134 × 量子化の幅² | H.264 の参照ソフトウェアの λ = 0.85 × 2^((QP − 12) / 3) を、量子化の幅で書き直した |
| 動きの探し方 | 規格の対象外（H.264 の 0.6.3 節）。隣と前のコマのベクトル、粗い格子の順に試し、良い所の周りを細かく調べる |
| 量子化の幅 8・14・26・44、丸めの境目 | 出典はなく、画質の違いが見えるように決めた |

全体の構成は T. Wiegand ほか “[Overview of the H.264/AVC Video Coding Standard](https://www.csd.uoc.gr/~hy474/bibliography/AVC_OverviewH.264.pdf),” IEEE TCSVT, 13(7), 560–576, 2003 で確認しました。

## 実際の規格から簡単にした所

| しくみ | このページの計算 |
| --- | --- |
| ループフィルタ | 省いた。低い画質ではブロックの境目が見える |
| 算術符号化（CABAC） | 省いた。指数ゴロム符号の長さでビット数を数える |
| マクロブロックの分割 | 省いた。動きベクトルは 16×16 画素に 1 つ |
| B フレームと、2 コマ以上前からの予測 | 省いた。参照元は 1 つ前のコマだけ |
| 1/4 画素の補間 | 6 タップのフィルタではなく、周りの 4 画素から線形補間で求める |
| フレーム内予測 | 平均・左から・上からの 3 通りだけ |
| 変換と量子化 | 整数変換ではなく 8×8 の DCT。量子化の幅はどの周波数でも同じ |
| 係数の記録形式 | 「0 が続く個数・大きさ・正負」の組にした独自の並べ方 |

省いたしくみがあるので、データ量は実際の H.264 のファイルと一致しません。
