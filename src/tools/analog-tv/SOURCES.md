# アナログテレビの出典

信号は [ntsc.ts](ntsc.ts)、受像機は [receiver.ts](receiver.ts)、画面は [tv.ts](tv.ts) と [screen-gl.ts](screen-gl.ts) で計算しています。

## 映像

| 名前 | 元の素材 | 作者 | ライセンス | 使った範囲 |
| --- | --- | --- | --- | --- |
| 車窓の景色 | [Scottish plains and forests - train from Edinburgh to Inverness.webm](https://commons.wikimedia.org/wiki/File:Scottish_plains_and_forests_-_train_from_Edinburgh_to_Inverness.webm)（Wikimedia Commons） | Rose Abrams | CC0 1.0 | 30〜34 秒の中央の 4:3 |
| 泳ぐマス | [Video Library - Cutthroat Trout](https://www.nps.gov/yell/learn/photosmultimedia/vl_cutthroattrout.htm)（イエローストーン国立公園） | 米国国立公園局 | パブリックドメイン（配布元のページに記載） | 5〜9 秒の中央の 4:3 |
| 間欠泉 | [Video Library - Castle Geyser](https://www.nps.gov/yell/learn/photosmultimedia/vl_castlegeyser.htm)（イエローストーン国立公園） | 米国国立公園局 | パブリックドメイン（配布元のページに記載） | 13 秒の 1 コマの左寄りの 4:3 |
| 回る風車・港・文字と線 | [pictures.ts](pictures.ts) で描いた画像 | このリポジトリ | リポジトリと同じ | |

2026-12-24 に取得した。人の顔・ロゴ・音楽は入っていない。

### 変換

動く映像は、1 フィールド（480 × 242 画素）を横 5・縦 6 に並べた画像 8 枚にした。4 秒で 240 フィールドになる。

- 車窓の景色は 1 秒 60 コマなので、フィールドごとに別のコマを使う
- 泳ぐマスは 1 秒 30 コマなので、2 つのフィールドで同じコマを分け合う

```sh
ffmpeg -ss 30 -t 4 -i train.webm -vf "crop=1440:1080,scale=480:484:flags=lanczos,interlace=scan=tff:lowpass=off,separatefields,tile=5x6" train-%d.png
ffmpeg -ss 5 -t 4 -i trout.mp4 -vf "crop=960:720,scale=480:484:flags=lanczos,separatefields,tile=5x6" trout-%d.png
ffmpeg -ss 13 -i castle.mp4 -vf "crop=960:720:40:0" -frames:v 1 geyser.png
```

PNG は sharp で AVIF にして `public/analog-tv/` に置いた。

- 動く映像: `{ quality: 36, effort: 6, chromaSubsampling: '4:2:0' }`
- 間欠泉: 800 × 600 に縮めて `{ quality: 55, effort: 6 }`

## 値の出典

| 値 | 出典 |
| --- | --- |
| 走査線 525 本・映像の始まり・同期と等化パルスの長さ | ITU-R BT.470-6 |
| 電波の強さの割り当て（同期の先端 100 %・黒 75 %・白 12.5 %） | ITU-R BT.470-6 |
| 明るさと色の式、明るさの帯域 4.2 MHz、I と Q の帯域 | ITU-R BT.470-6 |
| 同期の前の休止期間（フロントポーチ）1.5 µs、バーストの始まり 19 周期・長さ 9 周期 | SMPTE 170M-2004 |
| 副搬送波 315/88 MHz、1 本に 227.5 周期 | SMPTE 170M-2004 |

次の値には出典がなく、見やすさと一般的な受像機の動作を基準に決めました。

- 水平の発振の引き込みの速さ、垂直の発振の自走の周期（正しい周期の 1.06 倍）
- 自動利得制御の速さ、色を消すしきい値
- よく映る強さ 66 dBµV、受像機の雑音指数 7 dB
- 反射波の搬送波の位相のずれ 40°
- 砂嵐の強さと、前のフィールドを残す明るさ

## 解説の出典

解説の文書は [Theory.astro](Theory.astro) の「出典」にあります。
