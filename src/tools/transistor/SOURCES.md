# トランジスタの出典

図・音・カードはすべて自作のものです。写真や録音などの外部の素材は使っていません。確認日は 2026 年 12 月 29 日と 2027 年 1 月 1 日です。

## 値の出典

| 値 | 出典 |
| --- | --- |
| npn 型の計算に使う値（IS・BF・BR・VAF・ISE・NE・IKF・RC） | [Fairchild PN2222A](https://ee6131b.mit.edu/document/pn2222a.pdf) の Spice Model。[ngspice に付属のモデル](https://sources.debian.org/src/ngspice/26-1.1/examples/tclspice/tcl-testbench1/PN2222.mod) とも一致 |
| npn 型の直流電流増幅率と飽和電圧の範囲 | 同上 |
| 端子の並び（1 がエミッタ、2 がベース、3 がコレクタ） | [onsemi PN2222](https://www.onsemi.com/pdf/datasheet/pn2222t-d.pdf) |
| pnp 型の直流電流増幅率と飽和電圧の範囲 | [onsemi PN2907A](https://www.onsemi.com/download/data-sheet/pdf/pn2907a-d.pdf) |
| pnp 型の計算に使う値 | [xschem に付属の Q2N2907P](https://github.com/StefanSchippers/xschem/blob/3.4.4/xschem_library/pcb/pcb_voltage_protection_embed.sch) |
| ベースの厚さと電流の式。コレクタ電流は csch(W/L)、ベースを通り抜ける割合は sech(W/L) | [イリノイ大学 ECE 340 の講義資料](https://courses.physics.illinois.edu/ece340/sp2020/Dallesasse_Slides/ECE340_L43_S18_Review.pdf) |
| 薄いベースが必要な理由 | [キール大学の講義資料](https://www.tf.uni-kiel.de/matwis/amat/semi_en/kap_3/backbone/r3_4_2.html) |
| ベース電流の 4 つの成分 | [NPTEL の講義資料](https://archive.nptel.ac.in/content/storage2/courses/117102061/bjt/BJT_2.htm) |
| ベース電流が直接コレクタ電流を引き寄せるわけではないこと | [東芝デバイス＆ストレージの FAQ](https://toshiba.semicon-storage.com/jp/semiconductor/knowledge/faq/mosfet_bipoler-transistors/how-do-npn-and-pnp-transistors-operate.html) |
| バイポーラトランジスタと MOSFET の駆動の違い | [東芝デバイス＆ストレージの e ラーニング 3-6](https://toshiba.semicon-storage.com/jp/semiconductor/knowledge/e-learning/discrete/chap3/chap3-6.html) |
| 「負荷線」の用例 | [慶應義塾大学の資料](https://www.am.ics.keio.ac.jp/digital/transistor.pdf) |

## 出典がなく、仮定した値

- 標準の厚さのベースと拡散長の比 W/L = 0.03
  - 厚さを 20 倍にしたときの電流の比は、この仮定で大きく変わる（0.01 なら 7.7 倍、0.05 なら 1.5 倍）
  - 画面では「標準」と「20 倍」とだけ書き、実物の厚さとは書かない
- 光センサの抵抗（10 lx で 20 kΩ、明るさの −0.7 乗に比例、上限 2 MΩ）
- 指の抵抗 1 MΩ、クリスタルイヤホンの抵抗 10 kΩ、電球の抵抗 60 Ω
- 赤い LED の特性（IS = 3e-19 A、n·VT = 0.05 V、直列の抵抗 3 Ω）

## 確認できなかったこと

- PN2907A の計算に使う値と、メーカーが配布するモデルとの一致
- 実際の製品のベースの厚さ
