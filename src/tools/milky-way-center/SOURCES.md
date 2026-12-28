# 天の川といて座A*の出典とライセンス

このページの画像とデータのうち、外から取り込んだものを挙げます。これらにはリポジトリの MIT ライセンスではなく、それぞれの許諾が付きます。配布元のページと許諾は 2026-12-27 と 28 に確認しました。

| 素材 | ファイル（`public/milky-way-center/`） | ライセンス |
| --- | --- | --- |
| [ESO の画像 5 枚](#eso-の画像) | `v0`〜`v4`・`i2`〜`i12`・`glow`・`center.bin`・`tone.bin` | CC BY 4.0 |
| [ブラックホールの画像](#ブラックホールの画像) | `ring.webp` | CC BY 4.0 |
| [遠くの銀河](#遠くの銀河) | `field.webp` | CC BY 4.0 |
| [アンドロメダ銀河](#アンドロメダ銀河) | `andromeda.webp` | NASA の画像の利用条件（著作権の保護なし） |
| [2MASS の全天の画像](#2mass-の全天の画像) | `i0`・`i1`・`tone.bin` | パブリックドメイン |
| [Gaia の星](#gaia-の星) | `stars.bin` | 星表の値だけを使い、謝辞を表示する |
| [月と惑星の絵](#月と惑星の絵) | `discs.webp` | 月・火星はパブリックドメイン、木星・土星は CC BY 4.0 |
| [恒星の軌道](#恒星の軌道) | [orbits.ts](orbits.ts) | 論文の表の値 |
| [名前の位置](#名前の位置) | [names.ts](names.ts) | 星雲・星団・銀河は CC BY-SA 4.0、ほかは論文と星表の値 |

映っている画像のクレジットは映像の左下に表示し、縮尺と光の種類に合わせて替えます。フッタには全部のクレジットと加工の内容を表示します。2MASS と Gaia の謝辞の全文は「動作原理と式」にあります。

## 作り方

[scripts/milky-way-center/build.py](../../../scripts/milky-way-center/build.py) が `public/milky-way-center/` のファイルをすべて作ります。Python 3 と numpy・scipy・pillow・astropy が必要です。

```sh
bun run data:milky-way-center fetch <保存先>
bun run data:milky-way-center <保存先>
```

保存先は元のファイル（約 500 MB）を置くフォルダで、リポジトリの外にします。

## ESO の画像

- 許諾: <https://www.eso.org/public/outreach/copyright/>（CC BY 4.0）
  - クレジットは文言を変えずに、見える位置へ表示する
  - 5 枚のページに、この許諾と違う注記はない

| 画像 | クレジット | 映す範囲 |
| --- | --- | --- |
| [eso0932a](https://www.eso.org/public/images/eso0932a/) | ESO/S. Brunier | 可視光の全天 |
| [eso0934a](https://www.eso.org/public/images/eso0934a/) | ESO/S. Guisard (www.eso.org/~sguisard) | 可視光の銀河の中心の方向 |
| [eso1242a](https://www.eso.org/public/images/eso1242a/) | ESO/VVV Survey/D. Minniti（Acknowledgement: Ignacio Toledo, Martin Kornmesser） | 近赤外線の銀河の中心部 |
| [eso1920a](https://www.eso.org/public/images/eso1920a/) | ESO/Nogueras-Lara et al. | 近赤外線の銀河の中心 |
| [eso0846a](https://www.eso.org/public/images/eso0846a/) | ESO/S. Gillessen et al. | 近赤外線の中心の星団 |

- 加工
  - 切り抜き、銀河座標への変換、縮小、明るさと色の調整、ふちの透明化、AVIF への変換
  - `glow` は eso0846a と eso1920a から星を取り除いてぼかしたもの
  - `center.bin` は eso0846a から読み取った星の位置・明るさ・色
  - `tone.bin` は外側の画像に色と明るさを合わせるための表

## ブラックホールの画像

- [eso2208-eht-mwa](https://www.eso.org/public/images/eso2208-eht-mwa/)
  - クレジット: EHT Collaboration
  - ライセンス: CC BY 4.0
- 観測に合う多くの画像を平均したもの。天の北が上
- 加工: 縮小、回転（銀河の北を上にする）、切り抜き、ふちの透明化
- 画像の横幅は 139.06 マイクロ秒角とする
  - 配布元のページに縮尺がないので、[arXiv:2311.08680](https://arxiv.org/abs/2311.08680) の図 3 の縮尺の線から求めた
  - この縮尺で測った輪の直径は 51.6 マイクロ秒角で、論文の 51.8 ± 2.3 マイクロ秒角に合う

## 遠くの銀河

想像図の奥の空に使う、ハッブル・ウルトラ・ディープ・フィールドの画像です。

- [heic0406a](https://esahubble.org/images/heic0406a/)
  - クレジット: NASA, ESA, and S. Beckwith (STScI) and the HUDF Team
  - ライセンス: CC BY 4.0（[ESA/Hubble の利用条件](https://esahubble.org/copyright/)）
- 加工: sRGB への変換、2048 px への縮小、背景を黒にする調整、4 辺を黒くする処理、WebP への変換
- 1 枚を立方体の 6 面に貼って空の全体をおおうので、同じ銀河が何度も映る

## アンドロメダ銀河

想像図でブラックホールの真後ろを通る銀河です。紫外線の宇宙望遠鏡 GALEX の画像を使います。

- [PIA15416](https://science.nasa.gov/photojournal/andromeda/)
  - クレジット: NASA/JPL-Caltech
  - 個別の著作権の表示はない
- 利用条件は 2026-12-28 に確認した
  - [NASA の画像の利用条件](https://www.nasa.gov/nasa-brand-center/images-and-media/)では、NASA の画像はふつう著作権で保護されず、出所を NASA と表示して使える
  - NASA の推薦に見える使い方はできない。NASA と JPL のロゴは使わない
  - [JPL の画像の利用条件](https://www.jpl.nasa.gov/jpl-image-use-policy/)のページは 403 が返り、内容を確認できなかった
- 加工: 回転、切り抜き、手前の星（橙の点）を弱める、色の調整、だ円の外を黒くする処理、1024 px への縮小、WebP への変換
- 実際のアンドロメダ銀河はいて座A*の方向にない。光の曲がり方が見やすいように、位置・大きさ・明るさを決めて置いた

## 2MASS の全天の画像

- [配布元](https://www.ipac.caltech.edu/2mass/gallery/showcase/allsky_stars/)
  - クレジット: 2MASS/J. Carpenter, T. H. Jarrett, & R. Hurt
  - ライセンス: パブリックドメイン
- 加工: ハンメル図法から銀河座標への変換、縮小、明るさと色の調整、AVIF への変換

## Gaia の星

- [Gaia DR3](https://www.cosmos.esa.int/web/gaia/dr3) の `gaia_source` から、銀経・銀緯・G 等級・色（BP−RP）だけを使う
- いて座A*のまわりを、狭い範囲ほど暗い等級まで 6 段に分けて取り出す

## 画像の位置合わせ

元の画像と星表の星を対応させて、画像の座標を銀河座標に変換する式を求めました。係数は [coef.json](../../../scripts/milky-way-center/coef.json) にあります。

| 替わる画像 | 合わせる前のずれ | 合わせた後のずれ |
| --- | --- | --- |
| eso0932a → eso0934a | 1.38 px・2.12 px | 0.22 px・0.60 px |
| 2MASS → eso1242a | 15.6 px・25.8 px | 0.60 px・1.20 px |
| eso1242a → eso1920a | 11.1 px・11.3 px | 0.36 px・0.52 px |
| eso1920a → eso0846a | 7.98 px・8.65 px | 0.67 px・1.27 px |

- 値は画像が替わる縮尺で映像の幅を 1200 px としたときの、中央値と 90 % の点の値
- 可視光の画像は Gaia、近赤外線の画像は 2MASS の星表に合わせた

## 月と惑星の絵

「見かけの大きさ」の名前に添える小さな絵です。

| 絵 | 元の画像 | ライセンス |
| --- | --- | --- |
| 月 | `public/moon/color8.jpg`（[月のページの出典](../moon/SOURCES.md)） | パブリックドメイン |
| 火星 | `public/solar/mars.webp`（[太陽系のページの出典](../solar/SOURCES.md)） | パブリックドメイン |
| 木星・土星 | `public/jupiter/j2025a.webp`・`public/saturn/s2025a.webp`。NASA/ESA Hubble OPAL（PI: Simon, GO13937, STScI, DOI 10.17909/T9G593） | CC BY 4.0 |
| 金星・天王星・海王星・冥王星・自動車・ドーナツ | このリポジトリで描いた絵 | リポジトリと同じ |

- 惑星の見かけの直径は [NASA の Planetary Fact Sheet](https://nssdc.gsfc.nasa.gov/planetary/factsheet/) の最小と最大の値
- 月は距離 35.7 万〜40.7 万 km、月面の自動車（4 m）とドーナツ（10 cm）は 38.4 万 km から計算した値

## 恒星の軌道

- S. Gillessen et al., “An Update on Monitoring Stellar Orbits in the Galactic Center,” *The Astrophysical Journal*, vol. 837, 30, 2017（[arXiv:1611.09144](https://arxiv.org/abs/1611.09144)）
  - 表 3 の軌道要素 40 個と、表 4 の位置・速度・加速度 54 個
  - いて座A*までの距離（8320 パーセク）も同じ論文の値

## 名前の位置

どれも、いて座A*を原点にした銀河座標に変換した値です。

| 天体 | 元の表 |
| --- | --- |
| 恒星（シリウスなど 6 つ） | [Bright Star Catalogue, 5th Revised Ed.](https://vizier.cfa.harvard.edu/viz-bin/VizieR?-source=V/50)（D. Hoffleit and W. H. Warren Jr., 1991） |
| 星雲・星団・銀河 | [OpenNGC](https://github.com/mattiaverga/OpenNGC)（Mattia Verga、CC BY-SA 4.0） |
| IRS 1W・3・7・13E・16 | T. Paumard et al., *The Astrophysical Journal*, vol. 643, 1011, 2006 と T. Viehmann et al., *Astronomy & Astrophysics*, vol. 433, 117, 2005 の表の位置に 0.2 秒角以内で合う |
| アーチーズ星団・五つ子星団・いて座C | Wikipedia 英語版の [Arches Cluster](https://en.wikipedia.org/wiki/Arches_Cluster)・[Quintuplet Cluster](https://en.wikipedia.org/wiki/Quintuplet_Cluster)・[Sagittarius C](https://en.wikipedia.org/wiki/Sagittarius_C) の座標 |
| 木星・金星 | 画像 eso0932a に写っている位置。撮影の時期の計算とも合う |
