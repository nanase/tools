# ACアダプタの値の出典

ACアダプタのページの計算と図に使う値の出典です。値は [model.ts](model.ts)、回路は [circuit.ts](circuit.ts) にあります。写真や音などの素材は使っていません。

## 部品の値と設計例

このページは、次の設計例と同じくらいの大きさのアダプタ（5 V・2.4 A、12 W）を想定しています。

| 例 | 周波数 | 100 V 側のコイル | 巻数の比 | 平滑コンデンサ | 出力コンデンサ | 効率 |
| --- | --- | --- | --- | --- | --- | --- |
| このページ | 65 kHz | 600 µH | 14 | 33 µF | 1000 µF | 80 % |
| ST AN2950（5 V・2 A） | 60 kHz | 1.5 mH | 12.85 | 47 µF | 1000 µF × 2 | 79〜82 %（全負荷） |
| onsemi DN05012（5 V・4 A） | 100 kHz | 750 µH | 20 | 47 µF | 3300 µF × 2 | 78 % 以上 |
| Power Integrations DER-610（5 V・2 A） | 最大 98 kHz | 1230 µH | 10.8 | 8.2 µF × 2 | 560 µF | 82 %（平均の仕様値） |

- 100 V 側のコイルが例より小さいのは、次のオンまでにトランスのエネルギーがなくなる動作（不連続モード）にするため
  - 90 V・2.4 A でもエネルギーがなくなることを [test/ac-adapter.test.ts](../../../test/ac-adapter.test.ts) で確認する
  - AN2950 と DER-610 は、エネルギーがなくなる前に次のオンが来る動作（連続モード）を使う
- 平滑コンデンサは、出力 1 W あたり 2〜3 µF という目安（Power Integrations AN-86）に入る
- 効率は、トランスに入れた電力のうち機器に届く割合。例の効率はコンセントから機器までの割合で、整流の損失も含む
- 出力の揺れは、スイッチの 1 回ごとの揺れを平均し、コンデンサに含まれる抵抗も計算に入れていないので、実物より小さい

## 回路の参考資料

- 制御 IC の端子は、65 kHz で動く onsemi NCP1236 の並び（FB・CS・GND・DRV・VCC・HV）を参考にした
  - LATCH 端子は省き、FB 端子を端に寄せて描いている
- 定電圧ダイオードとフォトカプラの LED を直列にする形は、onsemi NCP1200 のデータシートの図 24 と同じ
- USB 端子の D+ と D− をつなぐのは、USB Battery Charging Specification 1.2 の充電専用の端子（DCP）の規定

## 設計例の資料

- AN2950: STMicroelectronics、Rev. 1、2010、<https://www.st.com/resource/en/application_note/an2950-5-v-2-a-flyback-converter-stmicroelectronics.pdf>
- DN05012: onsemi、Rev. 3、2012、<https://www.onsemi.com/pub/Collateral/DN05012-D.PDF>
- DER-610: Power Integrations、Rev. 1.2、2021、<https://www.power.com/sites/default/files/documents/der-610.pdf>

## 解説の出典

解説の文書は [Theory.astro](Theory.astro) の「出典」にあります。
