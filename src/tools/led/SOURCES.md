# LED の値の出典

LED のページの計算に使う値の出どころです。値は [kinds.ts](kinds.ts) にあります。写真や音などの素材は使っていません。

## 種類ごとの値

順電圧・波長・電流の上限は、データシートの表の標準値（typ）です。`slope` と `rs` は表にないので、データシートの電圧と電流のグラフを読み取って合わせました。

| 種類 | 製品 | 順電圧 | 波長 | 連続で流せる電流 |
| --- | --- | --- | --- | --- |
| 赤外 | Vishay TSAL6200 | 1.35 V（100 mA） | 940 nm | 100 mA |
| 赤 | Cree C503B-R | 2.1 V（20 mA） | 624 nm | 50 mA |
| 黄 | Cree C503B-A | 2.1 V（20 mA） | 591 nm | 50 mA |
| 緑 | Cree C503B-G | 3.2 V（20 mA） | 527 nm | 30 mA |
| 青 | Cree C503B-B | 3.2 V（20 mA） | 470 nm | 30 mA |
| 紫外 | 日亜化学 NSPU510CS | 3.3 V（15 mA） | 375 nm | 20 mA |

- 赤外と紫外はピーク波長、ほかはドミナント波長
- 黄は、データシートでは琥珀色（amber）
- 逆方向の上限の 5 V は、Vishay と Cree のデータシートに共通の値

## グラフから読み取った点

目で読み取った値なので、0.05 V ほどの誤差があります。[test/led.test.ts](../../../test/led.test.ts) で、計算の曲線がこの点の近くを通ることを確かめます。

| 種類 | 読み取った点 |
| --- | --- |
| 赤外 | 1 mA で 1.12 V、20 mA で 1.2 V |
| 赤 | 8 mA で 1.96 V、70 mA で 2.5 V |
| 黄 | 70 mA で 2.39 V |
| 緑・青 | 14 mA で 3.08 V、40 mA で 3.5 V、72 mA で 3.9 V（2 色はほぼ同じ曲線） |
| 紫外 | 1 mA で 2.98 V、80 mA で 3.95 V |

- 赤外の `slope` は、室温の熱電圧（25.85 mV）と同じ値
- 黄の `slope` は、読み取れた点が少ないので赤と同じ値

## データシート

- TSAL6200: Vishay Semiconductors、文書番号 81010、Rev. 2.4、2014-03-13、<https://www.vishay.com/docs/81010/tsal6200.pdf>
- C503B-Rxx・C503B-Axx: Cree LED、CLD-CT1079、Rev. 13、<https://downloads.cree-led.com/files/ds/h/HB-C503B-RAS-RAN-AAS-AAN-RBS-RBN-ABS-ABN-RCS-RCN-ACS-ACN.pdf>
- C503B-BCS/BCN/GCS/GCN: Cree、CLD-CT1094.005、2014、<https://asset.conrad.com/media10/add/160267/c1/-/en/001125335DS01/karta-katalogowa-1125335-cree-c503b-bcn-cv0z0461-dioda-led-tht-niebieski-okragly-5-mm-48-cd-30-30-ma-32-v.pdf>
- NSPU510CS: 日亜化学工業、STS-DA1-2745A、Cat. No. 130520、<https://asset.conrad.com/media10/add/160267/c1/-/en/000405648DS00/datasheet-405648-nichia-nspu-510-cs-uv-led-375-nm-5-mm-radial-lead.pdf>

後ろの 2 つは、メーカーではなく販売店 Conrad が置いている写しです。

## 解説の出典

解説の文書は [Theory.astro](Theory.astro) の「出典」にあります。
