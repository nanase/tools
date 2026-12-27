# ABS の値と図の出典

ABS のページの計算と図に使う値の出典です。立体図・断面図・樽はすべて自作で、写真や音などの素材は使っていません。

## 滑りと摩擦

摩擦係数は `μ = c1(1 − exp(−c2·s)) − c3·s`（Burckhardt の式）で表します。係数は [road.ts](road.ts) にあります。

| 路面 | c1 | c2 | c3 | 資料 |
| --- | --- | --- | --- | --- |
| 乾いた舗装 | 1.2801 | 23.99 | 0.52 | Crocetti ら |
| 濡れた舗装 | 0.857 | 33.822 | 0.347 | Crocetti ら |
| 圧雪 | 0.1946 | 94.129 | 0.0646 | Crocetti らの Snow の値 |
| 氷 | 0.05 | 306.39 | 0.001 | Mechanics & Industry の論文の表 2 |
| 砂利 | 0.525 | 16 | −0.095 | 下の試験に合わせた値 |

- 氷の値は、論文の表の要約だけで確認した。本文は確認していない
  - 元の c3 は 0。ピークの位置が決まるように 0.001 とした
- 砂利は、滑りが大きいほど摩擦が増える形にした
  - 形は Choi の図 1
  - 大きさは、ABS を働かせた距離が平均で 27.2 % 長いという Forkenbrock らの試験に合わせた
  - 減速度は Macnabb らの試験の値（ABS なし 0.59〜0.66 G、あり 0.37〜0.52 G）の範囲に入る。この値は、論文を紹介した文章で確認した
- 滑りが増えると横の摩擦が減ることは Petersen の学位論文による。このモデルでは、滑る向きと逆に摩擦が働くとして計算する

## ブレーキの中

| 図の部分 | 資料 |
| --- | --- |
| ABS ユニットの弁・リザーバー・ポンプのつなぎ方、車輪速センサー | MVW Autotechniek の ABS の解説、米国特許 7,630,815 |
| 圧力を上げる・保つ・下げるときの弁の開閉 | 乗用車の整備書、MVW Autotechniek |
| ピストン・パッド・ディスク・キャリパー | MVW Autotechniek のディスクブレーキの解説、Brembo |
| 圧力を上げ下げする制御の種類 | Pretagostini ら |

## 仮の値

資料に数字がなく、このページで決めた値です。

- 弁が動く速さ（[record.ts](record.ts) の `SNAP`）
- リザーバーにたまる量と、ポンプが抜く速さ（`FILL`・`DRAIN`）
  - ABS が働き始めてから止まる間際まで、ポンプが回り続けるとした。裏付ける資料は確認していない
- 液の矢印の速さ（`FLOW`）
- 圧力の上げ下げの速さと、緩め始める滑り（[wheel.ts](wheel.ts)）
  - 1 秒に緩める回数は 5〜6 回ほどになる
- 樽の重さ・跳ね返り・摩擦（[pile.ts](pile.ts)）
  - 車の上の面は、左右へ傾いた滑りやすい面とした。平らにすると、氷や雪の上で樽が車に載ったまま運ばれる

## 図が実物と違うところ

- 「ブレーキの中」の圧力の色とグラフは、選んだ路面で車輪が滑り出す圧力を基準にした割合
  - 違う路面の圧力の大きさは比べられない
- 部品の大きさと配置は、見やすいように変えている
  - 前輪 1 つ分の経路だけを描き、ほかの車輪へ行く管は省く

## 資料

- F. Crocetti et al., “Tire-road friction estimation and uncertainty assessment to improve electric aircraft braking system,” MED, 2021、<https://arxiv.org/abs/2211.10336>
- Mechanics & Industry, 2024, mi230053 の表 2、<https://www.mechanics-industry.org/articles/meca/full_html/2024/01/mi230053/T2.html>
- S. B. Choi, “Antilock Brake System With a Continuous Wheel Slip Control to Maximize the Braking Performance and the Ride Quality,” IEEE Trans. Control Systems Technology 16(5), 2008
- G. Forkenbrock, M. Flick, and W. R. Garrott, “A Test Track Performance Evaluation of Current Production Light Vehicle Antilock Brake Systems,” ESV, 98-S2-P-18, 1998、<https://www-nrd.nhtsa.dot.gov/pdf/esv/esv16/98s2p18.pdf>
- M. J. Macnabb et al., “ABS Performance on Gravel Roads,” ESV, 98-S2-W-36, 1998
- I. Petersen, “Wheel Slip Control in ABS Brakes using Gain Scheduled Optimal Control with Constraints,” NTNU, 2003、<https://torarnj.folk.ntnu.no/thesisIdarPetersen.pdf>
- F. Pretagostini et al., IEEE Access 8, 10951–10970, 2020、<https://doi.org/10.1109/ACCESS.2020.2965644>
- MVW Autotechniek、ABS、<https://www.mvwautotechniek.nl/en/abs>
- MVW Autotechniek、ディスクブレーキ、<https://www.mvwautomotive.com/disc-brake/>
- Brembo、キャリパーのしくみ、<https://www.bremboparts.com/europe/en/support/insights/brake-caliper-technology-and-operation-324333>
- 米国特許 7,630,815、<https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/7630815>
