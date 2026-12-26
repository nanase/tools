# 経路探索のデータの出典とライセンス

経路探索のページで使う街のデータは、OpenStreetMap から作ったものです。リポジトリの MIT ライセンスではなく、ODbL 1.0 が付きます。プログラムと図は MIT ライセンスです。

| データ | ファイル | ライセンス |
| --- | --- | --- |
| 京都 | [kyoto.json](../../../public/route-finding/kyoto.json) | [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) |
| 広島 | [hiroshima.json](../../../public/route-finding/hiroshima.json) | 同上 |
| 金沢 | [kanazawa.json](../../../public/route-finding/kanazawa.json) | 同上 |

## 出典

- 出典表記: © OpenStreetMap contributors（<https://www.openstreetmap.org/copyright>）
  - 地図の右下にいつも出し、上のページへリンクする
  - 各ファイルの中にも、出典・ライセンスとその URL・加工の内容を書いてある
- 取得日: 2026-12-25
- 取得元: Overpass API（`https://maps.vk.com/osm/tools/overpass/api/interpreter`）

| 街 | 範囲（南・西・北・東） | データの時刻（UTC） |
| --- | --- | --- |
| 京都 | 34.9830, 135.7360, 35.0210, 135.7910 | 2026-12-25 05:03:49 |
| 広島 | 34.3745, 132.4320, 34.4125, 132.4866 | 2026-12-25 05:03:49 |
| 金沢 | 36.5475, 136.6290, 36.5855, 136.6850 | 2026-12-25 05:08:54 |

## 加工

- 範囲の縁で切り、自動車が通れる道だけを残す。`motor_vehicle`・`vehicle`・`access` が `no` か `private` の道は除く
- 交差点の間を 1 本にまとめる。長さは元の点で測り、描く点だけを間引く（ずれは 2 m まで）
- 座標と長さを 1 m 単位に丸める
- 川・公園・線路・駅の名前・通りの名前を抜き出す
- ページでは、行き来できない道を探索から除き、地図に描くだけにする

データは次のコマンドで作り直せます。その時点の OpenStreetMap から作るので、中身は変わります。

```sh
bun run data:route-map [置き場]
```

## 所要時間の速さ

3 つの街で登録されている最高速度（`maxspeed`）を、道の長さで重み付けして中央値を取りました。数値は上のコマンドが出します。

| 道 | `highway` の値 | 全長 | 登録のある割合 | 中央値 |
| --- | --- | --- | --- | --- |
| 細い道 | `residential`・`unclassified`・`living_street`・`road` | 899 km | 1 % | 30 km/h |
| 主な道 | `secondary`・`tertiary` | 328 km | 33 % | 40 km/h |
| 幹線道路 | `trunk`・`primary` | 135 km | 73 % | 50 km/h |
| 自動車専用道路 | `motorway` | 13 km | 13 % | 60 km/h |

- 細い道は登録が少ない。中央線などのない生活道路の法定速度が 2026-09-01 に 30 km/h になったこと（[警視庁](https://www.keishicho.metro.tokyo.lg.jp/kotsu/doro/Residential_roads.html)）と合うので、この値を使う
- 自動車専用道路は、どの街でも見える範囲では探索に使われない。ページの説明と所要時間には出てこない
- 金沢だけで見ると、幹線道路の中央値は 40 km/h になる

## 扱わないこと

- 信号の待ち時間・渋滞・右左折にかかる時間
- 右左折の禁止と、時間帯で変わる規制
- 実際のカーナビのように広い地図で速く答えるための、前もって計算しておく方法

## 計算の確かめ方

- 小さな道路網で、ダイクストラ法・A* 探索・双方向探索の長さを、ベルマン–フォード法で求めた値と比べる（`test/route-finding.test.ts`）
- 3 つの街で、3 つの探し方の長さが同じになることを確かめる（同上）
- 2026-12-25 に、間引く前の点を使う別のプログラム（Python）でも 3 つの街の 2 地点を各 130 組あまり計算した。長さの差は最大 0.6 %（18.9 m）だった

## 解説の出典

解説の文書は [Theory.astro](Theory.astro) の「出典」にあります。
