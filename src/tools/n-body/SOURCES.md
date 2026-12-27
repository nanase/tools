# N 体問題の値の出典

N 体問題のページの場面で使う値のうち、文献から取ったものを挙げます。画像や表のファイルは取り込んでいません。値はすべて [scenes.ts](scenes.ts) に書いてあります。場面はどれも質量のある天体の重心が止まって見える座標に変換します。

| 場面 | 値 | 出典 |
| --- | --- | --- |
| ラグランジュの解 | 正三角形の解と、質量の組の安定の条件 | Murray and Dermott 1999、Routh 1875 |
| 8 の字 | 3 体の初めの位置と速度、周期 6.32591398 | Chenciner and Montgomery 2000 |
| 蝶の三体 | 初めの速度 0.30689・0.12551、周期 6.2356 | Šuvakov and Dmitrašinović 2013 |
| ピタゴラスの三体 | 質量 3・4・5 と、辺 3・4・5 の直角三角形の頂点の位置 | Burrau 1913、Szebehely and Peters 1967 |
| 太陽系 | 8 惑星の軌道長半径・離心率・近日点黄経・平均黄経（J2000） | Standish, Approximate Positions of the Planets |
| 太陽系 | 8 惑星の質量（太陽質量に対する比） | IAU 2009 の天文定数 |
| ガリレオ衛星 | 木星と 4 つの衛星の GM、衛星の平均の軌道長半径 | JPL Solar System Dynamics |
| 馬蹄形軌道 | 2 つの天体が軌道を入れ替える動き、ヤヌスとエピメテウスの質量の比 | Dermott and Murray 1981 |
| 周連星惑星 | ケプラー 16 の恒星の質量、連星と惑星の軌道、惑星の質量 | Doyle et al. 2011 |
| スイングバイ | 木星の質量比と軌道長半径（太陽系と同じ値） | IAU 2009 の天文定数、Standish |
| 恒星の接近 | 乱される円盤の大きさの目安 | Breslau et al. 2014 |
| 星団 | Plummer の球の位置と速度の作り方 | Aarseth, Hénon and Wielen 1974 |
| 冷たい崩壊 | 止めた一様な球がつぶれて落ち着く動き | Lynden-Bell 1967、van Albada 1982 |
| 銀河の衝突 | 中心の重い天体と試験粒子の円盤で、銀河の潮汐の尾を再現する考え | Toomre and Toomre 1972 |

恒星と惑星・連星・トロヤ群の値は、このツールで決めた値です。

## ラグランジュの解

正三角形の頂点に置いた 3 体が、形を保って回る解です。

- C. D. Murray and S. F. Dermott, *Solar System Dynamics*, Cambridge University Press, 1999
- E. J. Routh, “On Laplace’s three particles, with a supplement on the stability of steady motion,” *Proc. London Math. Soc.*, vol. 6, pp. 86–97, 1875
- 安定の条件 27(m₁m₂ + m₂m₃ + m₃m₁) < (m₁ + m₂ + m₃)² を満たすよう、質量 1・0.02・0.01 と辺 1 au はこのツールで決めた値です

## 8 の字

Chenciner と Montgomery が存在を示した周期解です。初めの値は論文に載っている Simó の数値解です。

- A. Chenciner and R. Montgomery, “A remarkable periodic solution of the three-body problem in the case of equal masses,” *Ann. Math.*, vol. 152, pp. 881–901, 2000
- 位置: (±0.97000436, ∓0.24308753)、(0, 0)
- 速度: 中央の天体が (−0.93240737, −0.86473146)、両端の天体がその −1/2
- 質量 1・万有引力定数 1 の単位。ページでは天文単位・年・太陽質量へ尺度を合わせる
- 有効数字が 8〜9 桁なので、1 周期で戻る位置の差は 10⁻⁴ ほど残ります（test/n-body.test.ts）

## 蝶の三体

Šuvakov と Dmitrašinović が数値で探した周期解のうち「蝶 I」です。

- M. Šuvakov and V. Dmitrašinović, “Three classes of Newtonian three-body planar periodic orbits,” *Phys. Rev. Lett.*, vol. 110, 114301, 2013
- 位置: (−1, 0)、(1, 0)、(0, 0)。速度: 両端の天体が (p₁, p₂)、中央の天体が (−2p₁, −2p₂)。p₁ = 0.30689、p₂ = 0.12551、周期 6.2356
- 質量 1・万有引力定数 1 の単位。ページでは速度を 2π 倍して天文単位・年・太陽質量に合わせる
- 値が 5 桁なので、1 周期ごとにおよそ 10⁻³ ずつ形がずれます。3 周期で 10⁻² に収まることを test/n-body.test.ts で確認しています

## ピタゴラスの三体

止めて置いた 3 体が近い接近を何度も繰り返し、最後に 2 体の連星と 1 体に分かれます。

- C. Burrau, “Numerische Berechnung eines Spezialfalles des Dreikörperproblems,” *Astron. Nachr.*, vol. 195, pp. 113–118, 1913
- V. Szebehely and C. F. Peters, “Complete solution of a general problem of three bodies,” *Astron. J.*, vol. 72, pp. 876–883, 1967

## 太陽系

- 軌道: E. M. Standish, [Approximate Positions of the Planets](https://ssd.jpl.nasa.gov/planets/approx_pos.html)（JPL Solar System Dynamics）の表 1（1800〜2050 年）の J2000 の値。傾きは 0 にし、黄道面に置く
- 質量: B. Luzum et al., “The IAU 2009 system of astronomical constants,” *Celest. Mech. Dyn. Astron.*, vol. 110, pp. 293–304, 2011 の太陽と惑星の質量比。木星は 1047.3486、地球は月を除いた 332946.0487（太陽質量 ÷ 惑星の質量）

## ガリレオ衛星

- GM: JPL Solar System Dynamics の [Planetary Satellite Physical Parameters](https://ssd.jpl.nasa.gov/sats/phys_par/) と [Planetary Physical Parameters](https://ssd.jpl.nasa.gov/planets/phys_par.html)。太陽 132712440018、木星 126686534、イオ 5959.9、エウロパ 3202.7、ガニメデ 9887.8、カリスト 7179.3（km³/s²）
- 軌道長半径: [Planetary Satellite Mean Elements](https://ssd.jpl.nasa.gov/sats/elem/)。イオ 421,800 km、エウロパ 671,100 km、ガニメデ 1,070,400 km、カリスト 1,882,700 km
- 軌道は円にし、傾きは 0 にした。初めの角度（0°・180°・0°・120°）は、このツールで決めた値です。円にしたので、周期の比 1:2:4 は近似です

## 馬蹄形軌道

- S. F. Dermott and C. D. Murray, “The dynamics of tadpole and horseshoe orbits. I. Theory,” *Icarus*, vol. 48, pp. 1–11, 1981
- 質量の比 3.6:1 はヤヌスとエピメテウスに合わせた。質量（太陽質量の 3×10⁻⁴ と 8.3×10⁻⁵）と軌道長半径の差 0.04 au は、形が見えるようにこのツールで大きくした値です。入れ替わりはおよそ 14 年ごと

## 周連星惑星

- L. R. Doyle et al., “Kepler-16: A transiting circumbinary planet,” *Science*, vol. 333, pp. 1602–1606, 2011
- 恒星 A 0.6897、恒星 B 0.20255 太陽質量。連星の軌道長半径 0.22431 au、離心率 0.15944。惑星 0.333 木星質量、軌道長半径 0.7048 au
- 軌道の傾きは 0、惑星の軌道は円にした。連星は近点から始める

## スイングバイ

- 木星の質量比と軌道長半径は、太陽系の場面と同じ IAU 2009 の値と Standish の値
- 探査機は 1 au から遠日点 5.6 au の楕円で出発させる。木星の初めの角度 103.1° は、木星の後ろ側を近く（およそ 0.003 au）通って太陽系の外へ出るように、このツールで決めた値です

## 恒星の接近

- T. Breslau, M. Steinhausen, K. Vincke and S. Pfalzner, “Sizes of protoplanetary discs after star-disc encounters,” *Astron. Astrophys.*, vol. 565, A130, 2014
- 乱されずに残る円盤の大きさの目安は r ≈ 0.28 q (M₂/M₁)^−0.32。この場面（q = 100 au、M₂/M₁ = 0.5）ではおよそ 35 au
- 恒星 1・巨大惑星 10⁻³（5 au）・近づく恒星 0.5 太陽質量・放物線の軌道・円盤 10〜60 au は、このツールで決めた値です

## 星団

- S. J. Aarseth, M. Hénon and R. Wielen, “A comparison of numerical methods for the study of star cluster dynamics,” *Astron. Astrophys.*, vol. 37, pp. 183–187, 1974
- 半径は累積の質量から逆に解き、速さは棄却法で選ぶ。8 a より外の星は選び直す
- 星の質量の分布・総質量 2,000 太陽質量・半径 a = 0.5 pc・軟化 0.02 pc は、このツールで決めた値です

## 冷たい崩壊

- D. Lynden-Bell, “Statistical mechanics of violent relaxation in stellar systems,” *Mon. Not. R. Astron. Soc.*, vol. 136, pp. 101–121, 1967
- T. S. van Albada, “Dissipationless galaxy formation and the R to the 1/4-power law,” *Mon. Not. R. Astron. Soc.*, vol. 201, pp. 939–955, 1982
- 球の半径 1 pc・総質量 2,000 太陽質量・軟化 0.03 pc は、このツールで決めた値です。自由落下の時間 √(3π / 32Gρ) はおよそ 37 万年

## 銀河の衝突

- A. Toomre and J. Toomre, “Galactic bridges and tails,” *Astrophys. J.*, vol. 178, pp. 623–666, 1972
- 2 つの銀河の質量（各 10¹¹ 太陽質量）・軌道（離心率 0.7、近点 9 kpc）・円盤の傾き（15° と 60°）・軟化 1.2 kpc は、このツールで決めた値です
