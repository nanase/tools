# スピーカの音源と資料の出典

## 音源

ファイルは [public/speaker/](../../../public/speaker/) にあります。FM ラジオのページの番組から切り出しました。

どれも CC0 かパブリックドメインです。作者・配布元・元の加工は [../fm-radio/SOURCES.md](../fm-radio/SOURCES.md) に、ページの「音源の出典」に表示する文は [credits.ts](../../lib/radio/credits.ts) にあります。

| ファイル | 元のファイル | 切り出した範囲 |
| --- | --- | --- |
| `jazz.m4a` | `fm-radio/jazz.m4a` | 62 秒から 26 秒間 |
| `techno.m4a` | `fm-radio/techno.m4a` | 74 秒から 28 秒間 |
| `voice.m4a` | `fm-radio/voice.m4a` | 14 秒から 24 秒間 |

- モノラルにして、44.1 kHz・96 kbps の AAC にした
- 最初の 0.05 秒と最後の 0.3 秒をなめらかに変え、大きさを −18 LUFS にそろえた
- ベースと太鼓は [tones.ts](tones.ts) で作る
- 選んだ音声ファイルはブラウザの中だけで処理し、外へ送らない

## 計算の式

| 使った部分 | 資料 |
| --- | --- |
| 等価回路と、密閉型・バスレフ型の式 | J. Meggitt「[Microphone and Loudspeaker Design](https://meggitt-vibro.github.io/teaching/mlsd/Week%209.pdf)」Week 9–11（University of Salford の講義資料） |
| 密閉型の 2 次の特性 | R. H. Small「[Closed-Box Loudspeaker Systems, Part I](https://www.aes.org/e-lib/browse.cfm?elib=2022)」1972 |
| バスレフ型の 4 次の特性 | R. H. Small「[Vented-Box Loudspeaker Systems, Part I](https://www.aes.org/e-lib/browse.cfm?elib=1967)」1973 |
| 箱のないユニットの打ち消し | S. Linkwitz「[Models for a dipole loudspeaker design](https://linkwitzlab.com/models.htm)」 |

- Small の 2 本は有料で、読んだのは抄録だけである。式は Meggitt の資料で確認した

## ユニットの値と寸法

| 使った部分 | 資料 |
| --- | --- |
| ウーファの値（共振 36 Hz・等価容積 38 L・有効面積 129 cm² など）と、外径・深さ・磁石の寸法 | Visaton「[W 170 S – 8 Ω](https://www.visaton.de/en/products/drivers/woofers/w-170-s-8-ohm)」の製品ページと[図面](https://www.visaton.de/sites/default/files/dd_product/W%20170%20S_9024_9025.pdf) |
| スマートフォンの小型スピーカの、1 cm³ の箱に入れたときの共振（800 Hz） | Knowles「[2403-260-00107](https://mm.digikey.com/Volume0/opasdata/d220001/medias/docus/533/2403-260-00107.pdf)」のデータシート |
| 小型スピーカの寸法（15 × 11 mm ほど） | Raltron「[RSP-1050.000-1511-NS2](https://www.raltron.com/webproducts/specs/SPEAKERS/RSP-1050.000-1511-NS2.pdf)」のデータシート |

- 図面では共振が 40 Hz になっている。このページは製品ページの 36 Hz を使う
- 小型スピーカの共振の鋭さ・等価容積・有効面積・直流抵抗は、公表値がないので仮定値を決めた。1 cm³ の箱に入れると 800 Hz で共振する
- ツイータ・ネットワーク回路・箱の中の配置は一般的な例で、特定の製品の形ではない

資料に基づかない値は、[Theory.astro](Theory.astro) の「このツールで決めたこと」にもあります。
