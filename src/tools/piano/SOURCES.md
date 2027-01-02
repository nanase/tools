# ピアノの出典

- [響板の表](#響板の表)
- [曲の出典とライセンス](#曲の出典とライセンス)

## 響板の表

`public/piano/` の表は、[scripts/piano-board/](../../../scripts/piano-board/) の計算で作ったものです。録音の音は入っていません。作り直し方は [design/pages/piano.md](../../../design/pages/piano.md) の「響板の表」にあります。

### 寸法と材料

| 項目 | このツールの値 | 出典 |
| --- | --- | --- |
| コンサートグランドの外形・駒の位置・響棒の間隔・木目の角度 | 図と表から読み取った値 | [Plath (2019)](https://ediss.sub.uni-hamburg.de/bitstream/ediss/6308/1/Dissertation.pdf) の図 3.3・図 4.1・表 4.2 |
| コンサートグランドの板の厚さ | 中央 9.8 mm、縁 8.2 mm | 仮の値 |
| グランドの板の厚さ | 中央 9 mm、縁 6 mm | [Steinway Model B の仕様](https://daynesmusic.com/steinway-model-b-detailed-specifications/)（販売店の資料） |
| アップライトの響棒の配分と駒の位置 | 図と表から読み取った値 | [Ege・Boutillon (2012)](https://arxiv.org/abs/1212.3068) の図 12 と表 C.1・C.2（Atlas） |
| アップライトの響板の大きさ・厚さ・硬さ・駒の寸法 | 1.41 × 1.01 m、9 mm、15.9 GPa | [Chaigne・Cotté・Viggiano (2013)](https://perso.ensta.fr/~cotte/files/Chaigne_Cotte_al_jasa133_2013%20piano%20soundboard.pdf)（Pleyel P131） |
| アップライトの巻弦の張力 | 約 900 N | Fletcher「Normal Vibration Frequencies of a Stiff Piano String」JASA 36 (1964) と、上の Pleyel の資料 |
| 響板の損失の目安 | 周波数ごとに 2〜4.5 %。1.5 kHz より下は、音として出ていく分を計算して加減した | [Ege・Boutillon・Rébillat (2013)](https://arxiv.org/abs/1212.2323) |

### 実物の音に合わせた値

次の値は、実物の単音の録音を分析して決めました。

- 表に入っている値
  - 駒の力に掛ける補正（8 鍵・9 つの周波数、最大 2.5 dB）
  - 打鍵の音の大きさと長さ
- [src/lib/acoustics/piano/](../../lib/acoustics/piano/) のコードにある値
  - 弦の減り方
  - 同じ鍵の弦どうしの調律のずれ
  - フェルトの硬さ
  - ダンパーのない鍵の共鳴の大きさ

次の録音を、値を決めるときと、できた音を確かめるときに使いました。音も波形もこのツールには入れていません。MAESTRO は確かめるときだけに使いました。

| 録音 | 楽器 | ライセンス |
| --- | --- | --- |
| [University of Iowa Musical Instrument Samples](https://theremin.music.uiowa.edu/MISpiano.html) | Steinway B | 制限なし |
| [Salamander Grand Piano V3](https://github.com/sfzinstruments/SalamanderGrandPiano)（Alexander Holm） | Yamaha C5 | [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) |
| [VCSL](https://github.com/sgossner/VCSL) | Steinway B、Yamaha と Knight のアップライト | [CC0](https://creativecommons.org/publicdomain/zero/1.0/) |
| [MAESTRO v3.0.0](https://magenta.tensorflow.org/datasets/maestro)（Hawthorne ほか） | 演奏会の録音 | [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/) |

「ピアノの音の改良記録」のページの「低音の作り直し」の図では、Iowa 大学の録音（C2、ff）から求めた 1.18〜1.58 kHz の強さを、比較の線に使っています。図の値は `src/tools/piano/history/figs.json` にあります。

### 出典のない仮の値

- グランドの響板の形。コンサートグランドの形を、奥行き 211 cm・幅 148 cm に合わせて縮めた
- グランドの響棒の高さ
- アップライトの木の損失（1.6 %）と、高音の駒が始まる鍵
- まわりの形。グランドは側板・開いた蓋・鍵盤の箱・床だけにし、アップライトは上の蓋を開けて前の板を外した
- 直接音を計算した位置。響板からグランドは約 2.8 m、アップライトは約 3 m
- 部屋の響きの割合を決める「聴く位置」の初期値（2.5 m）。直接音を計算した位置とは別に決めた
- MIDI のベロシティとハンマーの速さの対応。ppp〜fff の 8 段階の速さを聴いて決めた

### ダンパーの値

| 値 | 出典 | このツールでの仮定 |
| --- | --- | --- |
| 止まる時間（第 1 部分音の T60） | Lehtonen・Askenfelt・Välimäki 2009 の G2・G3 の測定 | G2 を 0.75 秒、G3 を 0.45 秒とした。論文の図から正確な値を読み取れていない。G2 より下は、この 2 点から延ばした（A0 で 1.5 秒）。G3 より上は測定がなく、短い音の聴き比べをもとに決めた（B3 で約 0.42 秒、C5 から上で 0.55 秒） |
| 部分音の番号による傾きがないこと | Bank 2000 | フェルトが弦を押さえる区間を、弦長の 0.12〜0.18 とした |
| 打ってからダンパーが弦に触れるまでの最短の時間（80 ms） | Askenfelt・Jansson の C4 の測定 1 例 | すべての鍵に同じ値を使う |

## 曲の出典とライセンス

ピアノのページで演奏する曲の出典とライセンスです。曲の一覧は [SCORES.md](../../../SCORES.md) にあります。

「PDMX に収録」は、MuseScore の楽譜を集めたデータセット [PDMX](https://zenodo.org/records/15571083)（Long ほか 2024）に入っていることを示します。

データは [scores/](scores/) にあり、`bun run data:piano-scores` で作ります。

### 前奏曲 ハ長調 BWV 846

J. S. バッハ「平均律クラヴィーア曲集 第 1 巻」より。

- ファイル: [bwv846.mid](scores/bwv846.mid)、[bwv846.ts](scores/bwv846.ts)
- 出典: [Mutopia Project の楽譜](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=5)（Mutopia-2011/09/12-5）
- 入力: Shay Rojansky
- 編集: Han-Wen Nienhuys、Tobias Erbsland
- ライセンス: パブリックドメイン

### ジムノペディ 第 1 番

E. サティ「3 つのジムノペディ」より。

- ファイル: [gymnopedie1.mid](scores/gymnopedie1.mid)、[gymnopedie1.ts](scores/gymnopedie1.ts)
- 出典: [Mutopia Project の楽譜](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=37)（Mutopia-2014/12/14-37）
- 入力: Evin Robertson
- ライセンス: パブリックドメイン

### ジムノペディ 第 2 番

E. サティ「3 つのジムノペディ」より。

- ファイル: [gymnopedie2.mid](scores/gymnopedie2.mid)、[gymnopedie2.ts](scores/gymnopedie2.ts)
- 出典: [Mutopia Project の楽譜](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=38)（Mutopia-2012/12/23-38）
- 入力: Evin Robertson
- ライセンス: パブリックドメイン

### ジムノペディ 第 3 番

E. サティ「3 つのジムノペディ」より。

- ファイル: [gymnopedie3.mid](scores/gymnopedie3.mid)、[gymnopedie3.ts](scores/gymnopedie3.ts)
- 出典: [Mutopia Project の楽譜](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=39)（Mutopia-2012/12/23-39）
- 入力: Evin Robertson
- ライセンス: パブリックドメイン

### グノシエンヌ 第 1 番

E. サティ作曲。

- ファイル: [gnossienne1.mid](scores/gnossienne1.mid)、[gnossienne1.ts](scores/gnossienne1.ts)
- 出典: [Mutopia Project の楽譜](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=2035)（Mutopia-2015/07/23-2035）
- 入力: Knute Snortum
- ライセンス: [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)

### グノシエンヌ 第 2 番

E. サティ作曲。

- ファイル: [gnossienne2.mid](scores/gnossienne2.mid)、[gnossienne2.ts](scores/gnossienne2.ts)
- 出典: [Mutopia Project の楽譜](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=2130)（Mutopia-2016/08/17-2130）
- 入力: Frédéric Duperray
- ライセンス: [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)

### グノシエンヌ 第 3 番

E. サティ作曲。

- ファイル: [gnossienne3.mid](scores/gnossienne3.mid)、[gnossienne3.ts](scores/gnossienne3.ts)
- 出典: [Mutopia Project の楽譜](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=2131)（Mutopia-2016/08/17-2131）
- 入力: Frédéric Duperray
- ライセンス: [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)

### 月光 第 1〜3 楽章

L. v. ベートーヴェン「ピアノ・ソナタ 第 14 番 嬰ハ短調 作品 27-2」。

- ファイル: [scores/](scores/) の moonlight1〜3 の `.mid` と `.ts`
- 出典: [Mutopia Project の楽譜](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=276)（Mutopia-2007/02/11-276）
- 入力: Stewart Holmes。第 3 楽章は Chris Sawer と Stewart Holmes
- ライセンス: [CC BY-SA 2.5](https://creativecommons.org/licenses/by-sa/2.5/)
- 加工: 第 3 楽章の `.mid` は、反復を演奏順に展開し、元の MIDI で崩れていたカデンツァを組み直したもの。ベロシティとテンポの変化は楽譜の強弱記号から付けた値を基に MIDI を編集して付けた

### 幻想即興曲 嬰ハ短調 作品 66

F. ショパン作曲。

- ファイル: [fantaisie.mid](scores/fantaisie.mid)、[fantaisie.ts](scores/fantaisie.ts)
- 出典: [MuseScore の楽譜](https://musescore.com/user/33306646/scores/6219891)の MIDI（PDMX に収録）
- 作成: venson72150
- ライセンス: [CC0](https://creativecommons.org/publicdomain/zero/1.0/)

### ラ・カンパネラ

F. リスト「パガニーニによる大練習曲」S. 141 より 第 3 番 嬰ト短調。

- ファイル: [campanella.mid](scores/campanella.mid)、[campanella.ts](scores/campanella.ts)
- 出典: [MuseScore の楽譜](https://musescore.com/user/33306646/scores/6225893)の MIDI（PDMX に収録）
- 作成: venson72150
- ライセンス: [CC0](https://creativecommons.org/publicdomain/zero/1.0/)

### 水の戯れ

M. ラヴェル作曲。

- ファイル: [jeuxdeau.mid](scores/jeuxdeau.mid)、[jeuxdeau.ts](scores/jeuxdeau.ts)
- 出典: [MuseScore の楽譜](https://musescore.com/user/33306646/scores/6323707)の MIDI（PDMX に収録）
- 作成: venson72150
- ライセンス: [CC0](https://creativecommons.org/publicdomain/zero/1.0/)

### アラベスク 第 1 番

C. ドビュッシー「2 つのアラベスク」より 第 1 番 ホ長調。

- ファイル: [arabesque1.mid](scores/arabesque1.mid)、[arabesque1.ts](scores/arabesque1.ts)
- 出典: [MuseScore の楽譜](https://musescore.com/user/7789771/scores/5976460)の MIDI（PDMX に収録）
- 作成: The Transcriber
- ライセンス: [CC0](https://creativecommons.org/publicdomain/zero/1.0/)
- 加工: 小節 38 から 39 へのタイ（E5）を、楽譜（Durand 1904）のとおり 1 音にした

### シャコンヌ（ブゾーニ編）

J. S. バッハ「無伴奏ヴァイオリンのためのパルティータ 第 2 番 ニ短調」BWV 1004 より、F. ブゾーニのピアノ編曲。

- ファイル: [busoni-chaconne.mid](scores/busoni-chaconne.mid)、[busoni-chaconne.ts](scores/busoni-chaconne.ts)
- 出典: [IMSLP の MIDI](https://imslp.org/wiki/Violin_Partita_No.2_in_D_minor,_BWV_1004_(Bach,_Johann_Sebastian))（ファイル #173118）。ブゾーニ自身が演奏した Duo-Art のピアノロールから起こしたもの
- 作成: Hammondmania（2012）
- ライセンス: [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/)
