# 電池の値の出典

電池のページの計算に使う値の出典です。値は [cells.ts](cells.ts) と [run.ts](run.ts) にあります。写真や音などの素材は使っていません。

## 電池ごとの値

起電力・内部抵抗・容量は、資料の図と表を目で読み取り、間を直線でつないだ値です。起電力の曲線は、弱い電流の放電曲線に、内部抵抗で下がる分を足して求めました。

| 電池 | 資料 |
| --- | --- |
| アルカリ乾電池（単 3 形） | Energizer E91 のデータシート、アルカリ乾電池の手引き |
| マンガン乾電池（単 3 形） | Energizer 1215 のデータシート、マンガン乾電池の手引き |
| リチウムイオン電池（18650 形） | Panasonic NCR18650B のデータシート |
| ニッケル水素電池（単 3 形） | Energizer のニッケル水素電池の手引き |
| 鉛蓄電池（1 セル） | Yuasa NP シリーズの手引き |
| ダニエル電池 | 標準電極電位、Carhart の実測値 |
| ボルタ電池 | 標準電極電位、松江南高等学校の教材研究 |

- 鉛蓄電池の −20 ℃ の内部抵抗は、+30 ℃ から −18 ℃ で約 50 % 増えるという記述から決めた
- リチウムイオン電池の低温の内部抵抗は、温度別の放電曲線を 500 mAh の位置で比べて求めた（25 ℃ で 3.82 V、0 ℃ で 3.67 V、−20 ℃ で 3.38 V）
- ニッケル水素電池は、低温の内部抵抗の数字が見つからないので −20 ℃ を選べない
- 充電の条件
  - リチウムイオン電池: 1.6 A・上限 4.2 V（データシートの標準の充電）
  - ニッケル水素電池: 0.8 A（手引きが勧める 2〜3 時間の充電）
  - 鉛蓄電池: 1.6 A・上限 2.45 V（手引きの上限は容量の 0.25 倍の電流と 2.47 V）

## 時間とともに変わる値

| 変化 | 決め方 | 資料 |
| --- | --- | --- |
| リチウムイオン電池の分極 | 内部抵抗の 27 % が 33 秒、29 % が 223 秒の時定数で遅れて現れる | Chen・Rincón-Mora の表 |
| ニッケル水素電池の分極 | 17 % が 35 秒、23 % が 225 秒 | 同じ論文の図の読み取り |
| 突入電流 | 冷えたフィラメントの抵抗を点灯中の 1/10 とし、30〜40 ミリ秒で落ち着くように時定数を 80 ミリ秒にした | 東芝ライテック、JKL Components |
| 電球の電流と明るさ | 電圧は電流の 1.9 乗、光の量は電流の 6.5 乗に比例する | SPIE |
| ボルタ電池の使い始め | 約 1 V から 0.76 V へ下がる。銅板の表面の酸化物が使われるため | 松江南高等学校 |

## 仮の値と補った値

資料に数字がなく、このページで決めた値です。

- 乾電池と鉛蓄電池の分極
  - 時定数の 75 秒は、充電できる硫酸亜鉛の Zn/MnO₂ 電池で測定された値を使った
  - 内部抵抗に占める割合の 4 割は仮の値
- ダニエル電池の内部抵抗 1.6 Ω は、0 ℃ の 2.12 Ω と 100 ℃ の 0.66 Ω の間を補った値
- ダニエル電池とボルタ電池の容量 300 mAh は、亜鉛が約 0.37 g 溶けるとした仮の値
- ボルタ電池の内部抵抗 3.6 Ω と分極の時定数 60 秒は、3.3 Ω の電球をつないで数分で約 0.3 V に下がるように合わせた値
- 使い切ったあとの内部抵抗の増え方は、電流が止まるように決めた値
- 電球の定格電圧は、電池ごとの公称の電圧に合わせた値

## 資料

- P. Flowers et al., “Chemistry 2e,” 17.2・17.5・付録 L、OpenStax、<https://openstax.org/books/chemistry-2e/pages/17-5-batteries-and-fuel-cells>
- Energizer E91、<https://courses.egr.uh.edu/ECE/ECE2100/Archive/Spring%202024%20Honors/E91.pdf>
- Energizer 1215、<https://data.energizer.com/pdfs/1215.pdf>
- Energizer、アルカリ乾電池の手引き、<https://data.energizer.com/pdfs/alkaline_appman.pdf>
- Energizer、マンガン乾電池の手引き、<https://data.energizer.com/pdfs/carbonzinc_appman.pdf>
- Energizer、ニッケル水素電池の手引き、<https://data.energizer.com/wp-content/uploads/2020/11/nimhhandbook_ver2-2.pdf>
- Panasonic NCR18650B、<https://files.batteryjunction.com/frontend/files/Panasonic-NCR18650B.pdf>
- Yuasa NP シリーズの手引き、<https://cdn.adiglobaldistribution.co.uk/pim/Original/10000/Upload_UZ-NP3812_UserManual.pdf>
- Battery University、内部抵抗と温度、<https://www.batteryuniversity.com/article/how-does-internal-resistance-affect-performance/>
- M. Chen and G. A. Rincón-Mora, IEEE Trans. Energy Conversion 21(2), 504–511, 2006、<https://rincon-mora.gatech.edu/publicat/jrnls/tec05_batt_mdl.pdf>
- Zn/MnO₂ 電池の緩和、J. Electrochem. Soc.、<https://iopscience.iop.org/article/10.1149/1945-7111/adbc25>
- 東芝ライテック、小形電球の技術資料、<https://www.tlt.co.jp/tlt/english/products/industrial_light/miniature_lamp/catalog/info.htm>
- JKL Components、よくある質問、<https://www.jkllamps.com/home/faqs/>
- SPIE Field Guide to Illumination、タングステン電球、<https://spie.org/publications/fg11_p21_tungsten_lamps>
- H. S. Carhart, “Primary Batteries,” 1891、37〜38 ページ、<https://archive.org/details/bub_gb_6aA3AAAAMAAJ>
- 松江南高等学校、ボルタの電池の教材研究、<http://satchem.cocolog-nifty.com/blog/files/Volta.doc>
