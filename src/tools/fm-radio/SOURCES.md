# FM ラジオの音源の出典とライセンス

FM ラジオのページで放送する番組の出典です。ファイルは [public/fm-radio/](../../../public/fm-radio/) にあります。AM ラジオのページも同じファイルを読みます（[../am-radio/SOURCES.md](../am-radio/SOURCES.md)）。

どれも CC0 かパブリックドメインです。ページの「音源の出典」にも表示しています。内容は [credits.ts](../../lib/radio/credits.ts) にあります。音源を追加するときは、この文書と credits.ts に加えて、一覧の [tracks.ts](../../lib/radio/tracks.ts) も直します。

## どの音源にも共通の加工

- 44.1 kHz の AAC（m4a）にした。音楽はステレオで 96 kbps、朗読はモノラルで 48 kbps
  - ffmpeg の `aac_at` を使い、`-ar 44100 -movflags +faststart -map_metadata -1` を付けた
  - `+faststart` は、届いた分から再生するために必要
- 停止中の図と測定に使う 0.6 秒の断片（`<id>-clip.mp3`）を別に作った
  - 断片は、下の加工を済ませた MP3 から、書いてある位置で切り出した

## さくら（Sakura）

- ファイル: `jazz.m4a`・`jazz-clip.mp3`（45.3714 秒から）
- 出典: <https://commons.wikimedia.org/wiki/File:Sakura_-_Airmen_of_Note_-_United_States_Air_Force_Band.mp3>
- 作者: 米国空軍バンド Airmen of Note
- ライセンス: パブリックドメイン（米国連邦政府の著作物。米国空軍バンドの Public Domain Music で公開）
- 加工: 音量を 5 dB 下げた

## High Technologic Beat Explosion

- ファイル: `techno.m4a`・`techno-clip.mp3`（31.66833 秒から）
- 出典: <https://commons.wikimedia.org/wiki/File:Loyalty_Freak_Music_-_02_-_High_Technologic_Beat_Explosion.ogg>
- 配布元: <https://freemusicarchive.org/music/Loyalty_Freak_Music/ROBOT_DANCE_/Loyalty_Freak_Music_-_ROBOT_DANCE__-_02_High_Technologic_Beat_Explosion/>（CC0 1.0 と明記。2026-12-20 に確認）
- 作者: Loyalty Freak Music
- ライセンス: CC0 1.0
- 加工: なし

## ゴルトベルク変奏曲 第 1 変奏

- ファイル: `piano.m4a`・`piano-clip.mp3`（18.06433 秒から）
- 出典: <https://commons.wikimedia.org/wiki/File:Kimiko_Ishizaka_-_02_-_Variatio_1_a_1_Clav.ogg>
- 公式の録音（CC0）: <https://opengoldbergvariations.org/>・<https://archive.org/details/The_Open_Goldberg_Variations-11823>
- 作者: J. S. バッハ（作曲）、Kimiko Ishizaka（演奏。Open Goldberg Variations）
- ライセンス: CC0 1.0
- 加工: なし

## ごん狐 第 1 章

- ファイル: `voice.m4a`・`voice-clip.mp3`（19.26902 秒から）
- 出典: <https://archive.org/details/gongitsune_um_librivox>（ファイルは <https://archive.org/download/gongitsune_um_librivox/gongitsune_01_niimi.mp3>）
- 作者: 新美南吉（作）、ekzemplaro（LibriVox の朗読）
- ライセンス: CC0 1.0
- 加工: 冒頭の 33.4 秒を省き、70 Hz のハイパスフィルタを掛けた
  - 元の録音の 33.1〜33.7 秒にある無音の中ほどから始める（2026-12-21、オーナーの要望。前は冒頭の前置き 14 秒だけを省いていた）
