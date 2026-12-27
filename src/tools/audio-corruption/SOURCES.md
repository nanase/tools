# 音声の破損の音源と資料の出典

## 音源

ファイルは [public/audio-corruption/](../../../public/audio-corruption/) にあります。FM ラジオのページの番組から 4 秒ずつ切り出しました。

どれも CC0 かパブリックドメインです。作者・配布元・元の加工は [../fm-radio/SOURCES.md](../fm-radio/SOURCES.md) に、ページの「音源の出典」に表示する文は [credits.ts](../../lib/radio/credits.ts) にあります。

| ファイル | 元のファイル | 切り出した位置 |
| --- | --- | --- |
| `jazz.m4a` | `fm-radio/jazz.m4a` | 45.37 秒から |
| `techno.m4a` | `fm-radio/techno.m4a` | 31.67 秒から |
| `piano.m4a` | `fm-radio/piano.m4a` | 18.06 秒から |
| `voice.m4a` | `fm-radio/voice.m4a` | 19.27 秒から |

- モノラルにして、44.1 kHz・96 kbps の AAC にした
- 打楽器と弦の音は [sample-music.ts](../../lib/audio/sample-music.ts)、正弦波は [sound.ts](sound.ts) で作る
- 選んだ音声ファイルはブラウザの中だけで処理し、外へ送らない

## 復号の規則

| 規則 | 資料 |
| --- | --- |
| IMA ADPCM のブロックの形。ブロックの先頭に値と段階の番号があり、ブロックごとに独立して復号できる | Microsoft「[Multimedia Data Standards Update](https://www.mmsp.ece.mcgill.ca/Documents/AudioFormats/WAVE/Docs/RIFFNEW.pdf)」（1994-04-15）の DVI ADPCM の章 |
| MP3 のフレームが、前のフレームに置いたデータを読む | [RFC 5219](https://www.rfc-editor.org/rfc/rfc5219) の 3 章 |
| MP3 の目印の探し直しと、借りたデータが足りないフレームの扱い | [minimp3](https://github.com/lieff/minimp3)（CC0 1.0）の `mp3d_find_frame` と `L3_restore_reservoir` |

- MP3 の表と符号化は [src/lib/mp3/](../../lib/mp3/) のものを使う
- 復号の [mp3dec.ts](mp3dec.ts) はこのページのために書いた。minimp3 のコードは複製していない
- minimp3 と違い、目印が見つかっても内容を読めないフレームは詰めずに無音にする。詰めると、後ろの音の時刻が読めないフレームの数だけ動くためである
  - 目印を見失ったフレームは minimp3 と同じく出力から抜ける

## 音の大きさ

[safe.ts](safe.ts) の重みは ITU-R BS.1770 の K 特性です。係数の式は音の大きさを測る [loudness-meter.ts](../../../scripts/loudness-meter.ts) と同じです。

資料に基づかない値は [Theory.astro](Theory.astro) の「このツールで決めたこと」にあります。
