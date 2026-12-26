# 電卓の資料の出典

「電卓」のページで手本にした資料の出典です。

## 計算の手順

電卓用 IC の特許にある命令・プログラム・時間の値を読み、[machine.ts](machine.ts) と [time.ts](time.ts) を書き起こしました。プログラムの本文や図面は入れていません。

- 出典: [US Patent 3,934,233 “Read-only-memory for electronic calculator”](https://patents.google.com/patent/US3934233A/en)（Texas Instruments、1973 年出願、1976 年登録）
- 権利: 特許は期間が終わっている

表示の左下の演算の記号とエラーの「E」は、このページで足したものです。特許の IC が出すのは、8 けたの数字と小数点、符号などを示すもう 1 けたです。エラーは表示全体の点滅で示します。

各行の働きは、次の解説も参考にしました。

- 出典: [Ken Shirriff “Simulating a TI calculator with crazy 11-bit opcodes”](http://files.righto.com/calculator/TI_calculator_simulator.html)

## 照合のデータ

[test/fixtures/calculator/us-3934233.json](../../../test/fixtures/calculator/us-3934233.json) は、特許のプログラムをリポジトリの外で動かし、でたらめなキーの列に対する表示を書き出したものです。プログラムは入れていません。

## 絵

電卓の立体、カードの図柄、しくみの図は自作です。実在の製品の外観・商標・ロゴは使っていません。
