# 関数電卓の資料の出典

「関数電卓」のページで使った値と、参考にした資料の出典です。

## 物理定数

[consts.ts](consts.ts) の値は、CODATA の 2022 年の推奨値を写しました。定義で決まっている値には `exact` を付けています。

- 出典: [NIST “Fundamental Physical Constants”](https://physics.nist.gov/cuu/Constants/Table/allascii.txt)
- 権利: 数値だけを使っている

## 単位

[units.ts](units.ts) の大きさは、国際単位系と各国の法令で決められた値から、割り切れる分数で書き起こしました。尺と貫は旧度量衡法の値です。cal は 4.184 J、BTU は国際蒸気表の値にしました。

## 計算の順番と機能

記号を省いた掛け算の順番と機能の範囲を決めるときに参考にしました。文や図は写していません。

- 出典: [カシオ計算機「fx-JP700・fx-JP900 取扱説明書」](https://support.casio.jp/pdf/004/fx-JP700_900_JA.pdf)

## 照合のデータ

[test/fixtures/scientific-calculator/values.tsv](../../../test/fixtures/scientific-calculator/values.tsv) は、乱数で作った式と、その答えの一覧です。答えは、このページの計算とは別に Python の mpmath で 320 桁の計算をして求めました。

## 絵

カードの図柄と、画面のアイコンは自作です。
