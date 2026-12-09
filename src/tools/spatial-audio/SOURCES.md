# 立体音響の録音の出典とライセンス

立体音響のページで鳴らす録音の出どころです。ファイルは [public/spatial-audio/](../../../public/spatial-audio/) にあります。

どれも CC0 かパブリックドメインです。ページの「録音の出典」の枠にも出しています。中身は [sound-credits.ts](../../lib/audio/sound-credits.ts) にあります。録音を足すときは、この文書と sound-credits.ts に加えて、一覧の [sounds.ts](../../lib/audio/sounds.ts) も直します。

## どの録音にも共通の加工

- 区間を抜き出し、モノラル・48 kHz にした
- 低い音の雑音を高域通過で落とした（周波数は録音ごと）
- ピークを −1 dBFS にそろえ、MP3（96 kbps）にした
- Freesound の録音は、ログインせずに取れる試聴用の MP3（128 kbps）から作った。元の WAV に替える見込み
- 朗読は LibriVox の 128 kbps の MP3 から、文の切れ目で 20 秒ほどを抜き出した

## 小川

- ファイル: `brook.mp3`
- 出典: <https://freesound.org/people/straget/sounds/415053/>
- 作者: straget
- ライセンス: CC0 1.0
- 加工: 50 Hz の高域通過

## 小雨

- ファイル: `rain.mp3`
- 出典: <https://freesound.org/people/jmbphilmes/sounds/200273/>
- 作者: jmbphilmes
- ライセンス: CC0 1.0
- 加工: 60 Hz の高域通過

## 波打ち際

- ファイル: `waves.mp3`
- 出典: <https://freesound.org/people/Alex_hears_things/sounds/352356/>
- 作者: Alex_hears_things
- ライセンス: CC0 1.0
- 加工: 40 Hz の高域通過

## 木の葉

- ファイル: `leaves.mp3`
- 出典: <https://freesound.org/people/Sandermotions/sounds/276294/>
- 作者: Sandermotions
- ライセンス: CC0 1.0
- 加工: 100 Hz の高域通過

## たき火

- ファイル: `fire.mp3`
- 出典: <https://freesound.org/people/Duophonic/sounds/248303/>
- 作者: Duophonic
- ライセンス: CC0 1.0
- 加工: 120 Hz の高域通過

## ミツバチ

- ファイル: `bees.mp3`
- 出典: <https://freesound.org/people/tom_woysky/sounds/243011/>
- 作者: tom_woysky
- ライセンス: CC0 1.0
- 加工: 60 Hz の高域通過

## クロウタドリ

- ファイル: `blackbird.mp3`
- 出典: <https://freesound.org/people/Kinoton/sounds/346853/>
- 作者: Kinoton
- ライセンス: CC0 1.0
- 加工: 150 Hz の高域通過

## ウグイス

- ファイル: `uguisu.mp3`
- 出典: <https://freesound.org/people/warukunai/sounds/524526/>
- 作者: warukunai
- ライセンス: CC0 1.0
- 加工: 200 Hz の高域通過

## カエル

- ファイル: `frogs.mp3`
- 出典: <https://www.nps.gov/yell/learn/photosmultimedia/sounds-chorusfrogs.htm>
- 作者: NPS/Neal Herbert
- ライセンス: パブリックドメイン（米国国立公園局。クレジットは NPS を希望）
- 加工: 80 Hz の高域通過

## コオロギ

- ファイル: `crickets.mp3`
- 出典: <https://freesound.org/people/sengjinn/sounds/175020/>
- 作者: sengjinn
- ライセンス: CC0 1.0
- 加工: 200 Hz の高域通過

## ウィンドチャイム

- ファイル: `chime.mp3`
- 出典: <https://commons.wikimedia.org/wiki/File:Windglockenspiel.Koshi.ogg>
- 作者: Membeth
- ライセンス: CC0 1.0
- 加工: 80 Hz の高域通過

## 寺の鐘

- ファイル: `bell.mp3`
- 出典: <https://freesound.org/people/nahmandub/sounds/131348/>
- 作者: nahmandub
- ライセンス: CC0 1.0
- 加工: 40 Hz の高域通過

## 朗読（女性）

- ファイル: `voice-ja-f.mp3`
- 出典: <https://archive.org/details/mshortworks_001_1202_librivox>
- 朗読: piezke
- 作品: 芥川龍之介「蜜柑」
- ライセンス: CC0 1.0
- 加工: 70 Hz の高域通過

## 朗読（男性）

- ファイル: `voice-ja-m.mp3`
- 出典: <https://archive.org/details/gongitsune_um_librivox>
- 朗読: ekzemplaro
- 作品: 新美南吉「ごん狐」
- ライセンス: CC0 1.0
- 加工: 70 Hz の高域通過

## 朗読（英語）

- ファイル: `voice-en-m.mp3`
- 出典: <https://archive.org/details/wind_in_the_willows_solo>
- 朗読: Mark F. Smith
- 作品: K. Grahame, The Wind in the Willows 第 1 章
- ライセンス: パブリックドメイン
- 加工: 70 Hz の高域通過
