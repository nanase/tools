# マイクロフォンの音源と資料の出典

## 音源

「朗読」「ビッグバンド」「電子音楽」はスピーカのページと同じ [public/speaker/](../../../public/speaker/) の `voice.m4a`・`jazz.m4a`・`techno.m4a` を使います。どれも CC0 かパブリックドメインです。切り出した範囲と加工は [../speaker/SOURCES.md](../speaker/SOURCES.md) にあります。

正弦波と部屋の響きは [sound.ts](sound.ts) で作ります。

## 周波数特性

[kinds.ts](kinds.ts) の値は次の資料のグラフから目で読み取りました。1 kHz を 0 dB とします。

| 種類 | 資料 | 読み取った範囲 |
| --- | --- | --- |
| ダイナミック型 | Shure「[SM58 User Guide](https://aadl.org/files/catalog_guides/SM58_guide_en-US.pdf)」 | 50 Hz〜15 kHz |
| コンデンサ型 | Neumann「[U 87 Ai](https://www.neumann.com/globalassets/digizuite/16474-en-opin0134_u87ai_06-10.pdf)」30〜31 ページの単一指向性 | 20 Hz〜20 kHz |
| リボン型 | AEA「[R44 Owner's Manual](https://aearibbonmics.com/wp-content/uploads/2022/11/AEA_R44_OwnersManual_2024V1-web.pdf)」13 ページ | 200 Hz〜20 kHz |
| 昔の電話機 | A. H. Inglis・W. L. Tuffnell「[An Improved Telephone Set](https://delibra.bg.polsl.pl/Content/78499/)」Bell System Technical Journal 30(2)、1951、Fig. 8 の 500 型・短い線 | 140 Hz〜4 kHz |

- リボン型の 200 Hz より下は測定した部屋の都合で資料に値がない。20 Hz で −3 dB とした
- 昔の電話機の特性は送話器だけの値ではない。口もとから線と交換機を通り、相手の受話器までの値である
  - 送話器だけの特性は同じ論文の Fig. 11 にあり、200 Hz〜1 kHz はほぼ平らで、2.5 kHz 付近が約 6 dB 大きい
  - 4 kHz より上と 140 Hz より下は傾きをそのまま延ばした
- スマートフォンは Infineon「[IM69D130](https://www.infineon.cn/content/dam/infineon/row/public/documents/24/49/infineon-im69d130-datasheet-en.pdf)」の公表された範囲（低域は 28 Hz、15 kHz で上限 +9 dB）に収まるように決めた。グラフの読み取りではない

## しくみと計算の式

| 使った部分 | 資料 |
| --- | --- |
| コンデンサ型の間隔（約 20 µm）と電圧の式 | Brüel & Kjær「[Microphone Handbook Vol. 1](https://www.bksv.com/media/doc/be1447.pdf)」 |
| カーボン型のひずみに 2 倍の周波数の成分が多いこと | 米国特許 [4,476,348](https://patents.google.com/patent/US4476348) |
| 点から広がる音に対する圧力差の式 | M. Williamsen「[Design and Measurement Of a Dipole Microphone](https://audioxpress.com/assets/upload/files/williamson3063.pdf)」audioXpress |
| 近接効果の原因 | Schoeps「[Proximity Effect](https://schoeps.de/en/knowledge/knowledge-base/technical-basics/proximity-effect.html)」 |
| 直接届く音と響きが等しくなる距離 | Arup「[Strutt Help: Critical Distance](https://strutt.arup.com/help/Electroacoustics/DCritical.htm)」 |

- カーボン型のひずみの強さは公表値が見つからず、仮定値を使った
- カーボン型の電圧と抵抗の式は、抵抗が押された分だけ下がるとした計算である

## 形と寸法

| 使った部分 | 資料 |
| --- | --- |
| 手持ちのマイク（全長 162 mm、先端の直径 51 mm） | Shure の SM58 の資料（上と同じ） |
| コンデンサ型（直径 56 mm、長さ 200 mm） | Neumann の U 87 Ai の資料（上と同じ） |
| リボン（厚さ 1.8 µm、4.7 × 59.7 mm） | AEA の R44 の資料（上と同じ） |
| スマートフォンの部品（4 × 3 × 1.2 mm） | Infineon の IM69D130 の資料（上と同じ） |
| カーボン型の内部 | Inglis・Tuffnell の Fig. 11 |

形は資料の寸法に合わせて単純にしたもので、特定の製品の形ではありません。
