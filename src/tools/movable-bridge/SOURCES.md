# 可動橋の出典

橋の形と動きは [bridges/](bridges/) に 1 橋ずつあります。場所などの短い情報は [catalog.ts](catalog.ts)、汽笛は [horn.ts](horn.ts) にあります。

資料は 2026-12-26 に確認しました。

## 素材

| 使用箇所 | 素材 | 出典 | 利用条件 |
| --- | --- | --- | --- |
| 地図の陸地（`land.ts`） | Natural Earth 1:50m Land | [Natural Earth](https://www.naturalearthdata.com/) | パブリックドメイン |

- 陸地の輪郭は、日食のページのデータ（`public/solar-eclipse/land50.json`）から [bake/land.ts](bake/land.ts) で作る
- 橋・船・車・人・街の形と汽笛の音は、外部の素材を使わず計算で作っている
- 一覧の画像（`public/movable-bridge/`）は、このページの映像を撮ったもの
- 写真は形を確認するために見ただけで、画像としては使っていない

## 橋の寸法と動き

「見積もり」は、資料に数値がなく写真から決めた値です。岸の建物・木・道・護岸の形はどの橋でも架空です。

### タワーブリッジ

- 資料の値
  - 塔の間 61 m・塔の高さ 65 m・歩廊の高さ 44 m・回転 82°・約 5 分・年に 500 回以上（[Wikipedia 英語版](https://en.wikipedia.org/wiki/Tower_Bridge)、[Tower Bridge](https://www.towerbridge.org.uk/)）
  - 桁が軸から後ろへ 15.1 m 延び、端におもりが付くこと（[towerbridge.me.uk の設計図](https://towerbridge.me.uk/design/)）
  - 桁 4 本の間隔、扇形の歯車が外側の桁に 2 つあること、その半径 12.8 m（[Routledge](https://www.gutenberg.org/files/54475/54475-h/54475-h.htm)）
- 見積もり: 歯の数、小さな歯車とモーターの位置・大きさ、おもりの厚み

### スラウエルホフ橋

- 資料の値
  - 路面 15 m 四方・2000 年（[Wikipedia オランダ語版](https://nl.wikipedia.org/wiki/Slauerhoffbrug)）。13 × 15 m とする資料もある
  - 油圧シリンダー 2 本、内径 360 mm・長さ 4,100 mm（[alexmiedema.nl](https://www.alexmiedema.nl/2024/06/06/het-wybertje-de-virale-brug-van-leeuwarden/)）
- 見積もり: 塔と腕の寸法、シリンダーを取り付ける高さ。後ろの丸い部分をおもりとみなした

### ペガサス橋

- 資料の値: 跳ね上がる桁の長さ 45.7 m・1994 年、初代は 1934 年（[ベヌーヴィル市](https://www.mairie-benouville.fr/tourisme/site-pegasus/)、[Wikipedia フランス語版](https://fr.wikipedia.org/wiki/Pegasus_Bridge)）
- 見積もり: 円弧の半径 8.4 m、開く角度 50°、おもりの箱の大きさ
- 油圧モーターは資料にあるが、設置場所を確認できないので「しくみ」に描いていない

### マヘレ橋

- 資料の値: 9 つの径間のうち中央が開くこと、1934 年に作り直したこと、おもりのつり合い（[Bruggenstichting 2023 年 12 月号](https://bruggenstichting.nl/images/bruggen2023/december_2023/MagereBrug.pdf)）、1 日に数回開くこと（[Wikipedia オランダ語版](https://nl.wikipedia.org/wiki/Magere_Brug)）
- 見積もり: すべての寸法、開く角度 80°
- 今は自動で開くが、動力の種類を確認できないので「しくみ」に描いていない

### 筑後川昇開橋

- 資料の値
  - 全長 507.2 m・動く桁 24.2 m・重さ 48 t・上がる高さ 23 m・塔の高さ 30 m・1935 年
  - おもり 20 t × 2 と 8 t、10 馬力のモーター 2 台、片側の塔だけで巻き上げること（[日本機械学会誌 2020 年 12 月号](https://www.jsme.or.jp/kaisi/1225-14/)）
  - 昇降の時刻と休業日（[筑後川昇開橋の公式サイト](https://www.shoukaikyou.com/outline/)）
- 見積もり: 路面の高さ 6 m、塔とトラスの骨組み、滑車とドラムの大きさ

### ポシドニアの沈む橋

- 資料の値
  - 長さ 33 m・幅 7 m・約 3.5 分・1988 年
  - 2026 年 11 月 3 日から運河が工事で通航止めになったこと（[corinthcanal.com](https://corinthcanal.com/)）
- 沈む深さは 8 m と 11 m の資料があり、11 m とした
- 四隅の巻き上げ機は、反対側の橋の記述（[cromwell-intl.com](https://cromwell-intl.com/travel/greece/isthmia/canal/)）に合わせた。油圧とする記事もあり、食い違う
- 見積もり: 桁の高さ、ドラムと滑車の大きさ、ワイヤロープの経路

### 天橋立の廻旋橋

- 資料の値: 全長 36.63 m・幅 3.5 m・中央の橋脚で 90° 回ること・電動であること・1960 年、初代は 1923 年（[天橋立観光協会](https://www.amanohashidate.jp/)、[ニッポン旅マガジン](https://tabi-mag.jp/ky0524/)）。今の橋を 1957 年とする資料もある
- 見積もり: 中央の盛り上がり、橋脚の形
- 駆動部の資料がないので、「しくみ」には軸と回る向きだけを描く

### バートン水路橋

- 資料の値: 回る部分 71 m・水路の幅 5.8 m・深さ 1.8 m・重さ約 1,450 t・ローラー 64 個・円形のレールの直径 8.2 m・両端の扉・1894 年（[Wikipedia 英語版](https://en.wikipedia.org/wiki/Barton_Swing_Aqueduct)）。長さを 100 m とする記述もある
- 見積もり: 水路の高さ、トラスの高さ、塔の大きさ、歯車の歯の数

### 夢舞大橋

- 資料の値
  - 浮いている部分 410 m・最大支間 280 m・幅 33.8 m・浮体 2 つ、開く手順、訓練だけで使ったこと（[Wikipedia 日本語版](https://ja.wikipedia.org/wiki/%E5%A4%A2%E8%88%9E%E5%A4%A7%E6%A9%8B)）
  - 完成の年は 1999〜2001 年で資料が食い違い、2001 年とした
- 見積もり: 浮体とアーチの大きさ、ピンの位置、回る角度 72°、押し船の数 4 隻

### ゲーツヘッド・ミレニアム・ブリッジ

- 資料の値
  - 支間 105 m・全長 126 m・傾き 40°・約 4 分・2001 年（[Wikipedia 英語版](https://en.wikipedia.org/wiki/Gateshead_Millennium_Bridge)）
  - 油圧シリンダーが左右に 3 本ずつあり、軸に付いた板を押すこと（[Structures and Spans](https://structuresandspans.wordpress.com/2011/11/26/the-tilt-bridge-gateshead-millennium-bridge/)）
- 見積もり: 弧の張り出し 28 m、アーチの高さ 47 m、シリンダーと板の大きさ

### ローリング・ブリッジ

- 資料の値
  - 長さ 12 m・8 区画・油圧シリンダー 14 本・2〜3 分・2004 年（[Heatherwick Studio](https://heatherwick.com/project/rolling-bridge/)、[Wikipedia 英語版](https://en.wikipedia.org/wiki/The_Rolling_Bridge)）
- 近年は動いていないとみられることは、[2014 年の記事](https://www.thisispaddington.com/article/heatherwicks-rolling-bridge)と Wikipedia 英語版（2026-12-08 時点）による
- 見積もり: 幅、手すりの高さ、水路の形

### ヘルン橋

- 資料の値
  - 折りたたむ部分 26 m・幅 5 m・床 3 枚・約 2 分・1997 年、門の上を通るワイヤロープと巻き上げ機（[schlaich bergermann partner](https://www.sbp.de/en/project/three-segment-folding-bridge-kieler-hoern/)）
  - 2026 年 11 月に取り外す予定（[キール市 2026-10-01](https://www.kiel.de/de/politik_verwaltung/meldung.php?id=144271)）。工事が済んだことを伝える市や報道の資料は確認できていない
- 見積もり: 門の高さと傾き、ワイヤロープを付ける位置

### インダーハウン橋

- 資料の値
  - 全長 180 m・開く幅 50 m・2 本に分かれた固定の桁・前の車輪の直径 1.8 m・後ろの車輪とレール・開くワイヤロープと閉じるワイヤロープ・先端の厚さ 0.3 m（[設計の論文 2012 年](https://heavymovablestructures.org/wp-content/uploads/2017/12/20HMS2012-CPH-Rev2.pdf)）
  - 大きな船が通るときに開くこと（[Wikipedia デンマーク語版](https://da.wikipedia.org/wiki/Inderhavnsbroen)）
- 全長を 250 m とする設計者のページもある
- 見積もり: 路面の高さ、曲がり方。道の曲がりは実物より単純にした

### ビスカヤ橋

- 資料の値: 塔の高さ 61 m・桁の長さ 160 m・満潮面から 45 m・つりケーブル 8 本・つり材 70 本・台車の長さ 25 m と車輪 36 個・車 6 台と 200 人・約 1 分半・8 分おき、夜は 1 時間おき（[Puente Colgante](https://puente-colgante.com/en/aspectos-tecnicos-e-innovacion/)）
- 見積もり: 桁の幅、ゴンドラの大きさ
- 船が来るとゴンドラが岸で待つ動きは資料がないので、このページで決めた

## 見やすさを基準に決めたこと

- 橋が動く時間、船・車・人の速さと数
- 船の種類と大きさ。その橋を実際に通る船とは限らない
- 汽笛の鳴らし方と回数。音の高さは[船の長さごとの範囲](https://www.law.cornell.edu/cfr/text/33/86.01)に合わせた

## 計算の検証

- 14 橋すべてで、動いている間に橋の上に人や車が残らず、船が橋に当たらないことを確認する（`test/movable-bridge.test.ts`）
- 船を呼んでから 15 秒以内に橋が動き出すことも、同じテストで確認する
