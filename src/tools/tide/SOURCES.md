# 潮の満ち引きのデータの出典とライセンス

潮の満ち引きのページで使う画像の出典です。これらにはリポジトリの MIT ライセンスではなく、画像ごとに次のライセンスが付きます。

| データ | ファイル | ライセンス |
| --- | --- | --- |
| 地球の写真 | [earth.jpg](../../../public/tide/earth.jpg) | パブリックドメイン |
| 月の模様 | [color8.jpg](../../../public/moon/color8.jpg) | パブリックドメイン（月のページと共用） |
| しくみの図の地球 | [earth-tilt.webp](../../../public/tide/earth-tilt.webp) | パブリックドメイン（earth.jpg から作成） |
| しくみの図の月 | [moon-tilt.webp](../../../public/tide/moon-tilt.webp) | パブリックドメイン（color8.jpg から作成） |

ページのフッタには次の出典表記を表示します。

- "NASA Visible Earth"（地球の写真）
- "NASA's Scientific Visualization Studio"（月の模様）

## 地球の写真（NASA の Blue Marble）

NASA Visible Earth の [The Blue Marble: Land Surface, Shallow Water, and Shaded Topography](https://visibleearth.nasa.gov/view.php?id=57752)（2002 年）です。

- 作者: Reto Stöckli（NASA GSFC）・Robert Simmon ほか
- 元の画像は 21600×10800 の正距円筒図法
- Wikimedia Commons の [File:Land_shallow_topo_2048.jpg](https://commons.wikimedia.org/wiki/File:Land_shallow_topo_2048.jpg) の幅 1024 の縮小版を取得した
  - NASA の画像サーバにつながらなかったため
  - 取得のコマンドは次のとおり

```sh
curl -L -o public/tide/earth.jpg "https://commons.wikimedia.org/wiki/Special:FilePath/Land_shallow_topo_2048.jpg?width=1024"
```

- 取得日: 2026-11-22
- ライセンス: パブリックドメイン（NASA の作品）

## 月の模様

月のページの [SOURCES.md](../moon/SOURCES.md) の「標高と月面の色」にある color8.jpg をそのまま使います。写っているのは表側の経度 ±100° だけなので、裏側は縁の近くの模様を折り返して埋めます。

## しくみの図の地球と月

上の 2 枚の写真を、ページの引力の図と同じ計算（`globe.ts` の `drawBall`）で球に貼って書き出した画像です。どちらも赤道面から 60° の高さで見下ろし、太陽のない図の明るさで描いています。

- 地球: 直径 200 px、経度 0 の向きは 130°
- 月: 直径 96 px、表側の中心を左（地球の側）へ向ける
- WebP の品質は 86
- 作成日: 2026-12-23
