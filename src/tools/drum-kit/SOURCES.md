# ドラムセットの資料と録音の出典

「ドラムセット」のページの音の計算に使った資料と録音の出典です。図と音はすべて自作です。資料の図・文章と録音は、ページに含めていません。確認日は 2026-12-29 です。

## 録音

計算の値と音色の補正を決めるときに、次の録音を測定しました。

- 出典: [Virtuosity Drums](https://github.com/sfzinstruments/virtuosity_drums)（Versilian Studios ほか）
- ライセンス: CC0 1.0
- 使用した楽器: 18 インチのバスドラム、スネアドラム、タム、フロアタム、ハイハット、クラッシュ、ライド

ページに含めているのは、測定から求めた数値（`syn/params.json` と `syn/tone.json`）だけです。録音の波形は含めていません。

## 資料

どれも数値と考え方だけを参考にしました。

| 内容 | 出典 |
| --- | --- |
| スネアの 2 枚の膜のつながり、張りが増えて音が高くなる効果 | T. D. Rossing, [Acoustics of Drums](https://aip.brightspotcdn.com/PTO.v45.i3.40_1.online.pdf), Physics Today 45(3), 40（1992） |
| シンバルの板の厚さと、強く叩いたときの非線形な振動 | Q. B. Nguyen, C. Touzé, [Nonlinear vibrations of thin plates with variable thickness](https://perso.ensta.fr/~touze/PDF/2019_BaoCT_TaperedCymbals_JASA.pdf), JASA 145(2), 977（2019） |
| シンバルの高い音が後から強くなる順番 | Sound On Sound, [Analysing Metallic Percussion](https://www.soundonsound.com/techniques/analysing-metallic-percussion) |
| 2 枚の膜と響き線の説明 | HyperPhysics, [The Bass Drum](https://hyperphysics.gsu.edu/hbase/Music/bdrum.html)・[The Snare Drum](https://hyperphysics.gsu.edu/hbase/Music/snare.html) |
| 音の大きさの測り方 | ITU-R BS.1770 |

## ビートとフィルの譜面

譜面は、それぞれのジャンルで広く使われるリズムの型をもとに自作しました。特定の曲や教則本の譜面は写していません。

## 資料で確認できなかったこと

- 録音した楽器の寸法・張り・厚さ。一般的な大きさから決定
- 22 インチのバスドラムの録音。18 インチの録音に合わせた値から、直径と張りを変えて計算
- 楽器の並べ方。右利きの一般的な配置に合わせて決定
