# TCP の出典

写真・音などの素材は使っていません。図はすべて [art.ts](art.ts)・[scene.ts](scene.ts)・[figure.ts](figure.ts) で描いています。パケットの動きは [sim.ts](sim.ts) と [cc.ts](cc.ts) で計算し、実際の通信は行いません。

## 値の出どころ

| 値 | 出どころ |
| --- | --- |
| 初めに送れる数 3 個 | RFC 5681。1 個が 1,096〜2,190 バイトのときの上限 |
| スロースタートと輻輳回避の増やし方、半分への減らし方 | RFC 5681 |
| 消えたとみなす重複した確認の数 3 個 | RFC 5681 |
| 再送タイマの計算 | RFC 6298 |
| 再送タイマの下限 200 ms | Linux の `TCP_RTO_MIN`（`include/net/tcp.h`）。RFC 6298 の勧める値は 1 秒 |
| CUBIC の 0.4 と 0.7 | RFC 9438 |
| BBR の利得（2.89・1.25・0.75・2）、10 往復と 10 秒の区間、200 ms と 4 個 | draft-cardwell-iccrg-bbr-congestion-control-00 |

次の値には出典がなく、見やすさで決めました。

- 待ち行列が空のときの往復の時間 100 ms と、その内訳
- 送り手の家の回線の速さ 40 Mbps と、ルータに着く時刻の揺れ（1 ms 以内）
- 回線の速さと待ち行列の長さの範囲と初めの値
- 乱数の種と、開いたときに進めておく時間（12.6 秒）。待ち行列がほぼ空の所から始まる値を選んだ

## 規格との違い

- 確認はパケットごとに 1 個返り、消えない。確認をまとめて返すしくみは省いた
- 重複した確認を数える代わりに、後から送った 3 個の確認が先に届いたら消えたとみなす。1 往復の間に何個消えても、減らすのは 1 回だけ
- CUBIC では、スロースタートを早めに終えるしくみ（HyStart++）を省いた
- BBR は初版。後の版は消えたパケットの割合も見る

## 動きの確かめ方

待ち行列の長さと BBR・CUBIC の取り分の関係は、次の測定と向きがそろうことを確かめました。値そのものは、回線の速さや送り手の数が違うので比べていません。

- M. Hock ほか、“Experimental Evaluation of BBR Congestion Control”（ICNP 2017）。短い待ち行列では BBR が CUBIC よりずっと多く取り、BBR 同士では大量に消える
- R. Ware ほか、“Modeling BBR's Interactions with Loss-Based Congestion Control”（IMC 2019）
- Y. Cao ほか、“When to use and when not to use BBR”（IMC 2019）

## 解説の出典

解説の文書は [Theory.astro](Theory.astro) の「出典」にあります。
