# タッチパネルの出典

図・指の形・カードはすべて計算で作った自作のものです。写真やほかの素材は使っていません。確認日は 2026 年 12 月 31 日と 2027 年 1 月 1 日です。

## 値の出典

| 値 | 出典 |
| --- | --- |
| 電極の間隔 5 mm、触れる面の直径 5 mm、相互容量が 0.56 pF から 0.19 pF 減ること、指との距離と横の位置による変化 | Kyoung & Hattori, [J. Inf. Disp. 15(3), 145–155 (2014)](https://doi.org/10.1080/15980316.2014.947389) の図 8〜11 からの読み取り |
| 送信電極を 1 本ずつ駆動すること、測定値から重心を求めること | [米国特許 7663607](https://patents.google.com/patent/US7663607B2/en) |
| 制御用の IC の電極の本数（送信 26・受信 14）、同時に 5 点、毎秒 100 回 | [GT911 のデータシート](https://files.waveshare.com/wiki/common/GT911_Datasheet.pdf) |
| 縦と横の電極を使う自己容量方式で、2 本の指が 4 点に見えること | Barrett & Omote, [Information Display 3/2010](https://archive.informationdisplay.org/id-archive/2010/march) の図 2 |
| ひし形の電極の大きさ 4〜8 mm。5 mm 間隔の製品があること | 同上 |
| 指先の接触の直径 5〜10 mm、電極の間隔は約 5 mm がよいこと | [Microchip AN2934](https://ww1.microchip.com/downloads/en/AppNotes/Capacitive-Touch-Sensor-Design-Guide-DS00002934-B.pdf) |
| 4 線式の抵抗膜で、触れた位置の電圧から座標を求めること | [TI SBAA036](https://www.ti.com/lit/an/sbaa036/sbaa036.pdf) |
| 薄い手袋は両方の静電容量方式で使え、厚い手袋には自己容量方式を勧めること | [Interelectronix の解説](https://www.interelectronix.com/pcap-touchscreen-gloves.html) |
| 水で相互容量が増え、自己容量への影響は小さいこと | [米国特許 8773146](https://patents.google.com/patent/US8773146B1/en) |
| 雑音を避けて測定の周波数を切り替えること | [米国特許 9444452](https://patents.google.com/patent/US9444452B2/en) |
| 広い範囲に触れた手のひらを無視すること | [米国特許 9342184](https://patents.google.com/patent/US9342184B2/en) の背景の節 |
| 自己容量と相互容量の両方で水と指を区別すること | [米国特許 10365764](https://patents.google.com/patent/US10365764B2/en) |
| 指先の幅 18.0 mm・高さ 15.0 mm・爪の幅 12.3 mm | Serhat & Kuchenbecker, [Applied Sciences 11(12), 5709 (2021)](https://www.mdpi.com/2076-3417/11/12/5709) の寸法の表 |
| 人さし指の第 1 関節の幅（男性 15.4 mm、女性 13.8 mm） | Shirato ほか, [Journal of Physical Therapy Science (2017)](https://pmc.ncbi.nlm.nih.gov/articles/PMC5702813/) の表 1 |
| 指が画面に浅い角度で触れること | [Mayer ほか (2017)](https://www.medien.ifi.lmu.de/pubdb/publications/pub/mayer2017understandingthe/mayer2017understandingthe.pdf) |

指の寸法は、指先のモデルの値を約 0.89 倍し、幅 16 mm・厚さ約 13 mm・爪の幅約 10.6 mm としました。第 1 関節の幅の測定値に近づけるためです。

## 出典がなく、見やすさや計算から決めた値

- 検出のしきい値（相互容量 0.03 pF、自己容量 0.05 pF）
- 手袋の厚さ（0.2 mm と 2.5 mm）
- 水滴の半径 3.2 mm・高さ 1.4 mm と、相互容量が増える量 0.195 pF
  - 増える量は断面の電界の計算に合わせた
- 抵抗膜を 2 か所で押したときに、もう片方の膜を通る経路の抵抗の比 0.6
- 指とガラスの角度 22°、場所ごとの厚さ、しわの位置、肌と爪の色
- 断面の爪の厚さ約 0.55 mm
- 断面の計算に使う比誘電率（ガラス 7、基板 3、水滴 80、手袋 2.5、ペン 2.8）

## 確認できなかったこと

- Kyoung & Hattori の本文
  - 確認したのは書誌だけ。数値は図から読み取ったもので、本文との再照合はしていない
- 指の接触の直径と静電容量の関係を、実際の端末で測った値
- 厚い手袋で相互容量方式がどこまで使えるか
  - メーカーや設定で異なるため、解説では「自己容量方式が向いている」とだけ記載
