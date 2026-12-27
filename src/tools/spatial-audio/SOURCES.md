# 立体音響の録音の出典とライセンス

立体音響のページで鳴らす録音の出典です。ファイルは [public/spatial-audio/](../../../public/spatial-audio/) にあります。

どれも CC0 かパブリックドメインです。ページの「録音の出典」にも表示しています。内容は [sound-credits.ts](../../lib/audio/sound-credits.ts) にあります。録音を追加するときは、この文書と sound-credits.ts に加えて一覧の [sounds.ts](../../lib/audio/sounds.ts) も更新します。

## どの録音にも共通の加工

- 区間を抜き出し、モノラル・48 kHz にした
- 低い周波数の雑音をハイパスフィルタで除去した（カットオフ周波数は録音ごと）
- ピークを −1 dBFS にそろえ、MP3（96 kbps）にした
- Freesound の録音は、ログインせずに取得できる試聴用の MP3（128 kbps）から作った。元の WAV に差し替える予定
- 朗読は LibriVox の 128 kbps の MP3 から文の切れ目で 20 秒ほどを抜き出した

## 小川

- ファイル: `brook.mp3`
- 出典: <https://freesound.org/people/straget/sounds/415053/>
- 作者: straget
- ライセンス: CC0 1.0
- 加工: 50 Hz のハイパスフィルタ

## 小雨

- ファイル: `rain.mp3`
- 出典: <https://freesound.org/people/jmbphilmes/sounds/200273/>
- 作者: jmbphilmes
- ライセンス: CC0 1.0
- 加工: 60 Hz のハイパスフィルタ

## 波打ち際

- ファイル: `waves.mp3`
- 出典: <https://freesound.org/people/Alex_hears_things/sounds/352356/>
- 作者: Alex_hears_things
- ライセンス: CC0 1.0
- 加工: 40 Hz のハイパスフィルタ

## 木の葉

- ファイル: `leaves.mp3`
- 出典: <https://freesound.org/people/Sandermotions/sounds/276294/>
- 作者: Sandermotions
- ライセンス: CC0 1.0
- 加工: 100 Hz のハイパスフィルタ

## たき火

- ファイル: `fire.mp3`
- 出典: <https://freesound.org/people/Duophonic/sounds/248303/>
- 作者: Duophonic
- ライセンス: CC0 1.0
- 加工: 120 Hz のハイパスフィルタ

## ミツバチ

- ファイル: `bees.mp3`
- 出典: <https://freesound.org/people/tom_woysky/sounds/243011/>
- 作者: tom_woysky
- ライセンス: CC0 1.0
- 加工: 60 Hz のハイパスフィルタ

## クロウタドリ

- ファイル: `blackbird.mp3`
- 出典: <https://freesound.org/people/Kinoton/sounds/346853/>
- 作者: Kinoton
- ライセンス: CC0 1.0
- 加工: 150 Hz のハイパスフィルタ

## ウグイス

- ファイル: `uguisu.mp3`
- 出典: <https://freesound.org/people/warukunai/sounds/524526/>
- 作者: warukunai
- ライセンス: CC0 1.0
- 加工: 200 Hz のハイパスフィルタ

## カエル

- ファイル: `frogs.mp3`
- 出典: <https://www.nps.gov/yell/learn/photosmultimedia/sounds-chorusfrogs.htm>
- 作者: NPS/Neal Herbert
- ライセンス: パブリックドメイン（米国国立公園局。クレジットは NPS を希望）
- 加工: 80 Hz のハイパスフィルタ

## コオロギ

- ファイル: `crickets.mp3`
- 出典: <https://freesound.org/people/sengjinn/sounds/175020/>
- 作者: sengjinn
- ライセンス: CC0 1.0
- 加工: 200 Hz のハイパスフィルタ

## ウィンドチャイム

- ファイル: `chime.mp3`
- 出典: <https://commons.wikimedia.org/wiki/File:Windglockenspiel.Koshi.ogg>
- 作者: Membeth
- ライセンス: CC0 1.0
- 加工: 80 Hz のハイパスフィルタ

## 寺の鐘

- ファイル: `bell.mp3`
- 出典: <https://freesound.org/people/nahmandub/sounds/131348/>
- 作者: nahmandub
- ライセンス: CC0 1.0
- 加工: 40 Hz のハイパスフィルタ

## 朗読（女性）

- ファイル: `voice-ja-f.mp3`
- 出典: <https://archive.org/details/mshortworks_001_1202_librivox>
- 朗読: piezke
- 作品: 芥川龍之介「蜜柑」
- ライセンス: CC0 1.0
- 加工: 70 Hz のハイパスフィルタ

## 朗読（男性）

- ファイル: `voice-ja-m.mp3`
- 出典: <https://archive.org/details/gongitsune_um_librivox>
- 朗読: ekzemplaro
- 作品: 新美南吉「ごん狐」
- ライセンス: CC0 1.0
- 加工: 70 Hz のハイパスフィルタ

## 朗読（英語）

- ファイル: `voice-en-m.mp3`
- 出典: <https://archive.org/details/wind_in_the_willows_solo>
- 朗読: Mark F. Smith
- 作品: K. Grahame, The Wind in the Willows 第 1 章
- ライセンス: パブリックドメイン
- 加工: 70 Hz のハイパスフィルタ
