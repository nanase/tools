# TCP の出典

写真・音などの素材は使っていません。図はすべて [art.ts](art.ts)・[scene.ts](scene.ts)・[figure.ts](figure.ts) で描いています。パケットの動きは [sim.ts](sim.ts) と [cc.ts](cc.ts) で計算し、実際の通信は行いません。

## 値の出典

| 値 | 出典 |
| --- | --- |
| 初めに送れる数 3 個 | RFC 5681。1 個が 1,096〜2,190 バイトのときの上限 |
| スロースタートと輻輳回避の増やし方、半分への減らし方 | RFC 5681 |
| 損失と判断する重複 ACK の数 3 個 | RFC 5681 |
| 再送タイマの計算 | RFC 6298 |
| 再送タイマの下限 200 ms | Linux の `TCP_RTO_MIN`（`include/net/tcp.h`）。RFC 6298 の推奨値は 1 秒 |
| CUBIC の 0.4 と 0.7 | RFC 9438 |
| BBR の利得（2.89・1.25・0.75・2）、10 往復と 10 秒の区間、200 ms と 4 個 | draft-cardwell-iccrg-bbr-congestion-control-00 |

次の値には出典がなく、見やすさを基準に決めました。

- 待ち行列が空のときの往復時間 100 ms とその内訳
- 送り手の家の回線速度 40 Mbps と、ルータに着く時刻のばらつき（1 ms 以内）
- 回線速度と待ち行列の長さの範囲と初期値
- 乱数のシードと、開いたときに進めておく時間（12.6 秒）。待ち行列がほぼ空の状態から始まる値を選んだ

## 規格との違い

- 確認応答はパケットごとに 1 個返り、失われない。確認応答をまとめて返すしくみ（遅延 ACK）は省いた
- 重複 ACK を数える代わりに、後から送った 3 個の確認応答が先に届いたら失われたと判断する。1 往復の間に何個失っても減らすのは 1 回だけ
- CUBIC ではスロースタートを早めに終えるしくみ（HyStart++）を省いた
- BBR は最初のバージョン。後のバージョンはパケット損失率も見る

## 動きの確認方法

待ち行列の長さと BBR・CUBIC の帯域の配分の関係が、次の測定と同じ傾向になることを確認しました。値そのものは回線速度や送り手の数が違うので比べていません。

- M. Hock ほか、“Experimental Evaluation of BBR Congestion Control”（ICNP 2017）。短い待ち行列では BBR の帯域が CUBIC よりずっと多く、BBR 同士では大量の損失が起きる
- R. Ware ほか、“Modeling BBR's Interactions with Loss-Based Congestion Control”（IMC 2019）
- Y. Cao ほか、“When to use and when not to use BBR”（IMC 2019）

## 解説の出典

解説の文書は [Theory.astro](Theory.astro) の「出典」にあります。
