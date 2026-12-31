# マウスの出典

図・面の模様・マウスの形はすべて計算で作った自作のものです。実在の製品の名前・形・ロゴは使っていません。確認日は 2027 年 1 月 1 日です。

## 値の出典

| 値 | 出典 |
| --- | --- |
| 照明の角度（水平から 5〜20°）、画素の間隔 60 µm、滑らかなガラスは指紋があれば別であること | [米国特許 6281882](https://patents.google.com/patent/US6281882B1/en) |
| 2 枚の画像を画素ごとに比べ、差の 2 乗の和から似ている度合いを求めること。1 画素より細かい補間 | [米国特許 6057540](https://patents.google.com/patent/US6057540A/en) |
| 「一般用」の 324 画素（18×18）・毎秒 1500 枚・12 インチ毎秒 | [ADNS-2610 のデータシート](https://fab.cba.mit.edu/classes/863.09/people/labrune/files/camera/ADNS2610.pdf) |
| 「ゲーミング用」の 30×30 画素・最大毎秒 12000 枚・400 インチ毎秒、赤外線 LED | [PAW3335DB-TZDU のデータシート](https://www.impulsegamer.com/articles/wp-content/uploads/2021/10/PMS0233-PAW3335DB-TZDU-DS-R1.11-101218.-2.pdf) |
| 画像の中の特徴の数を、面の質を表す値にすること | [ADNS-2030 のデータシート](https://www.ic-components.pt/files/39/ADNS-2030.pdf) の SQUAL |
| きれいなガラスでは正確に動かないか、動きを追えないことがあること | [米国特許 7525082](https://patents.google.com/patent/US7525082B2/en) |
| ガラスの面が滑らかすぎて、ずれを求める模様が足りないこと | [米国特許 7760186](https://patents.google.com/patent/US7760186B2/en) |
| ガラスの上の汚れで散らばった光を使う検出 | [米国特許 7872639](https://patents.google.com/patent/US7872639B2/en) |
| ガラスの上の細かい傷や粒子で動きを検出する機種 | [MIT Technology Review の記事](https://www.technologyreview.com/s/414935/building-a-better-mouse/) |
| 鏡やガラスで正しく動作しない場合があること、用語「陰影」 | [富士通の製品ガイド](https://www.fmworld.net/biz/fmv/support/fmvmanual/0904-0909/1621d/02_toriatsukai4.html)、[サンワサプライの Q&A](https://www.sanwa.co.jp/support/faq/kaito?qa_id=2272)、[HP の取扱説明書](https://h10032.www1.hp.com/ctg/Manual/bpb12730.pdf) |
| 筋のある面では、動かす向きによって検出の良さが変わること | [Bell 2011](https://www.chiefdelphi.com/uploads/default/original/3X/5/c/5c88a2cda05443b19726c570adc061066f52d0bd.pdf) |
| ボール式のしくみ、2 組の LED と受光素子の信号 | [米国特許 5680157](https://patents.google.com/patent/US5680157A/en) |
| 90° ずれた 2 つの信号の順序が、回転の向きで逆になること | [DigiKey の解説](https://forum.digikey.com/t/topic/40731) |
| 用語「回転ディスク」「受光素子」 | [ニデックコンポーネンツの資料](https://www.nidec-components.com/j/catalog/rotary-encoder/outline_rotary-encoder.pdf) |

## 出典がなく、見やすさや計算から決めた値

- 面の模様・画像のノイズと、ほこり・拭き跡・映り込みの強さ
- 「ゲーミング用」の撮影枚数の変え方。速さ [µm/s] を 110 で割り、1500〜12000 に収める
- 動かせる範囲 240×135 mm。ディスプレイと同じ 16:9 にした
- ボールの半径 11 mm・ローラーの半径 1.8 mm・すき間 36 個
- マウスの形と、部品の大きさ・配置
- 光の道すじの角度。水平から約 15° で、特許の範囲に入る

## 確認できなかったこと

- ガラスや鏡の上で、動かした向きと違う向きへ動く量の測定値。上の資料のしくみから計算を組んだ
- マウスの部品としての「押さえローラー」の用例。画面では「ボールを押さえるローラー」と書いた
