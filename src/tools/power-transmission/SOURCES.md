# 送電の値の出典

送電のページの計算に使う値の出典である。計算は [grid.ts](grid.ts)、条件の範囲と例は [params.ts](params.ts) にある。写真・音・3D モデルなどの素材は使っていない。画面の 3D モデルは [things.ts](things.ts) と [land.ts](land.ts) で形を作っている。

## 電線の値

| 値 | 標準 | 区別 | 決め方 |
| --- | --- | --- | --- |
| 1 本 1 km の抵抗 | 0.5 Ω | 出典の値 | 断面積 58 mm² の鋼心アルミより線の 0.497 Ω/km（北日本電線） |
| 往復 1 km のインダクタンス | 2.0 mH | 見積もり | 半径 5 mm の電線 2 本を 60 cm 離して張ったとして式から計算 |
| 往復 1 km の静電容量 | 5.8 nF | 見積もり | 同じ条件で式から計算 |

- 電線の半径と間隔はこのページで決めた値で、特定の送電線の寸法ではない
- インダクタンスの式は (μ0/π)(ln(D/a) + 1/4)
  - EEN320 の講義資料の単相 2 線の式 4 × 10⁻⁷ ln(D/r′)（r′ = 0.778r）と同じ
- 静電容量の式は πε0 / ln(D/a)
  - Wikipedia の平行な 2 本の電線の式 πε0 / arcosh(D/2a) と、この寸法では 0.01 % も違わない
- 講義資料にある架空線の静電容量の目安は中性点に対して約 10 nF/km である。2 本の間では半分の約 5 nF/km になり、計算した値と近い
- 条件の行で選べる抵抗 0.05〜5 Ω は差を見せるために広げた範囲

## 家の電圧の境界値

「電圧が低い」は 95 V 未満、「電圧が高い」は 107 V を超えたときに示す。電気事業法施行規則の第 38 条は、標準電圧 100 V で電気を供給する場所の電圧を 101 V の上下 6 V を超えない値に保つと定めている。その範囲をこのページの 100 V の家に当てはめた。

装置を外して発電機の電圧をそのまま送るときは、同じ割合の範囲を発電機の電圧に当てはめる。これはこのページで決めた扱いで、規則にはない。

## 計算の方法

- 長い電線は抵抗・インダクタンス・静電容量が長さに沿って分布する線（分布定数回路）として解く。式は EEN320 の講義資料による
- 電線 2 本の間の空気を通って漏れる電流（漏れコンダクタンス）は 0 とする
- 変圧器と変換器の損失は 0 とする。実際には損失がある
- 充電電流を打ち消す設備は計算に入れない。実際の送電線にある設備で、画面の注記・解説・「動作原理と式」に書いた

## 仮に決めた値

- 家で使う電力の例（照明 100 W、炊飯器 1,000 W、炊飯器とエアコン 2,000 W）は電気製品の大まかな目安
- 東京から鹿児島までの約 1,000 km は直線の距離に合わせた目安

## 資料

- P. Aristidou、EEN320 Power Systems I, Part 8、キプロス工科大学、<https://sps.cut.ac.cy/courses/een320/slides/lecture_part8_presentation.pdf>
- Wikipedia、Capacitance、<https://en.wikipedia.org/wiki/Capacitance>
- Wikipedia、Inductance、<https://en.wikipedia.org/wiki/Inductance>
- 北日本電線、鋼心アルミより線、<https://www.kitaniti-td.co.jp/technical/01/01_02/index01_01_02.html>
- Wikipedia、High-voltage direct current、<https://en.wikipedia.org/wiki/High-voltage_direct_current>
- Wikipedia、Switchyard reactor、<https://en.wikipedia.org/wiki/Switchyard_reactor>
- Wikipedia、Ferranti effect、<https://en.wikipedia.org/wiki/Ferranti_effect>
- 電気事業連合会、電気が伝わる経路、<https://www.fepc.or.jp/supply/network/keiro/>
- Wikipedia、Wind turbine design、<https://en.wikipedia.org/wiki/Wind_turbine_design>
- Hitachi Energy、WindSTAR 変圧器、<https://www.hitachienergy.com/jp/ja/products-and-solutions/transformers/special-application-transformers/windstar-transformers>
- e-Gov 法令検索、電気事業法施行規則 第 38 条、<https://laws.e-gov.go.jp/law/407M50000400077>（2026-12-26 に法令データの本文で確認）
