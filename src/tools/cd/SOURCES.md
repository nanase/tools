# CD の値の出典

CD のページで使う音源と、計算に使う値の出どころです。写真の素材は使っていません。

## 音源

FM ラジオのページと同じファイルを使います。ファイルは [public/fm-radio/](../../../public/fm-radio/) にあり、一覧は [tracks.ts](../../lib/radio/tracks.ts) です。

どれも CC0 かパブリックドメインです。作者・配布元・加工は [../fm-radio/SOURCES.md](../fm-radio/SOURCES.md) に、ページの「音源の出典」に出す文は [credits.ts](../../lib/radio/credits.ts) にあります。

## 規格の値

出典は ECMA-130 第 2 版（1996 年 6 月、ISO/IEC 10149 と同じ内容）です。CD-ROM の規格で、ディスクの形と光の条件は音楽の CD と共通です。

| 値 | 使う所 | 規格の箇所 |
| --- | --- | --- |
| 波長 780 nm、開口数 0.45、開口の縁の明るさが中心の 50 % 以上 | [optics.ts](optics.ts) | 5.1.1 |
| 樹脂の屈折率 1.55、厚さ 1.2 mm | [optics.ts](optics.ts)・[player.ts](player.ts) | 8.6 |
| データを記録する所の直径 50〜116 mm | [travel.ts](travel.ts) | 8.6 |
| 反りの上限 ±0.4 mm | [params.ts](params.ts) | 9 |
| 500 Hz を超える揺れの上限 ±1 µm | [drive.ts](drive.ts) の `RESIDUE` | 10 |
| トラックの間隔 1.6 µm、線速度 1.2〜1.4 m/s、4.3218 Mbit/s | [travel.ts](travel.ts) | 11.3・11.4 |
| 誤り訂正（CIRC） | [encode.ts](encode.ts) | Annex C |
| 8 ビットと 14 ビットの対応表 | [efm-table.ts](efm-table.ts) | Annex D |
| つなぎの 3 ビットの選び方 | [encode.ts](encode.ts) | Annex E |

- 規格: <https://ecma-international.org/publications-and-standards/standards/ecma-130/>
- 対応表は、PDF の表を読み取って作った。[test/cd.test.ts](../../../test/cd.test.ts) で、重なりがないことと、0 の続く数が 2〜10 個であることを確かめる

## 規格にない値

規格はピットの高さと幅を数で決めておらず、読み取った信号の大きさで決めています。

| 値 | 出典 |
| --- | --- |
| ピットの高さ 120 nm | 米国特許 5,995,481 の背景の説明（約 0.12 µm、または 126 nm）、<https://patents.google.com/patent/US5995481A/en> |
| ピットの幅 0.5 µm | Wikipedia "Compact disc"、<https://en.wikipedia.org/wiki/Compact_disc> |

- 同じ Wikipedia の記事でも、ピットの深さは 100 nm と 150 nm の 2 通りに書かれている。ページの初めの値には特許の値を使う
- 規格の 11.1 は、ピットを「読み取りの光から見たくぼみ」と書いている。一方、印刷面から見るとくぼみで、読み取り側から見ると突起だとする説明が一般的なので、ページでは突起として描く

## ピント合わせ

円柱レンズと 4 つに分かれた受光部を使う方式は、米国特許 5,535,058 の従来技術の説明によります。<https://patents.google.com/patent/US5535058A/en>

## 見た目で決めた値

プレーヤーの部品の形・大きさ・配置は、特定の製品を写したものではありません。
