# 木琴と鉄琴の曲と資料の出典

「木琴と鉄琴」のページで鳴らす曲と、楽器の資料の出典です。曲の一覧は [SCORES.md](../../../SCORES.md) にあります。

## 曲

7 曲は [Mutopia Project](https://www.mutopiaproject.org/) の楽譜の MIDI（`scores/*.mid`）から、[scripts/xylophone-scores.ts](../../../scripts/xylophone-scores.ts) で音符（`scores/*.ts`）に変換しました。天国と地獄だけは、楽譜の画像から [galop.ts](galop.ts) へ手で写しました。

- どの曲も、楽器の音域に入るようにオクターブ単位で移して鳴らす。移す幅は [songs.ts](songs.ts) で決める
- すべての曲の原作と楽譜はパブリックドメイン。音符のデータと `.mid` にも著作権を主張しない

### 無伴奏チェロ組曲 第 1 番 前奏曲

J. S. バッハ、BWV 1007。

- 出典: [Mutopia Project の楽譜](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=517)（Mutopia-2018/01/19-517）
- 入力: Andreas Scherer
- 底本: Schirmer、1916 年
- ライセンス: パブリックドメイン

### 前奏曲 ハ長調 BWV 846

J. S. バッハ「平均律クラヴィーア曲集 第 1 巻」から。

- 出典: [Mutopia Project の楽譜](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=5)（Mutopia-2011/09/12-5）
- 入力: Shay Rojansky（編集: Han-Wen Nienhuys・Tobias Erbsland）
- 底本: 不明
- ライセンス: パブリックドメイン

### 天国と地獄

J. オッフェンバック「地獄のオルフェ」（1858 年）のギャロップの旋律。右手の上の音だけを写し、反復を展開した。

- 出典: [Bote & Bock 版のピアノ伴奏譜](https://archive.org/details/imslp-aux-enfers-offenbach-jacques)（1880 年ごろ、IMSLP 26815、123 ページ）
- ライセンス: パブリックドメイン

### ジ・エンターテイナー

S. ジョプリン、1902 年。右手だけを使い、前奏から 2 つ目の主題の反復まで（小節 1〜68）にした。

- 出典: [Mutopia Project の楽譜](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=263)（Mutopia-2016/11/25-263）
- 入力: Chris Sawer
- 底本: 1902 年の初版の複製
- ライセンス: パブリックドメイン

### ジムノペディ 第 1 番

E. サティ。反復を省いて第 2 括弧へ進み、B1 以下の低い音 3 つを 1 オクターブ上げた。

- 出典: [Mutopia Project の楽譜](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=37)（Mutopia-2014/12/14-37）
- 入力: Evin Robertson
- 底本: Dover Edition
- ライセンス: パブリックドメイン

### 古いフランスの歌

P. I. チャイコフスキー「子供のアルバム」作品 39 から。

- 出典: [Mutopia Project の楽譜](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=2080)（Mutopia-2015/11/27-2080）
- 入力: David McNamara
- 底本: Schirmer、1904 年
- ライセンス: パブリックドメイン

### メヌエット ト長調

C. ペツォールト、BWV Anh. 114。右手だけを使った。

- 出典: [Mutopia Project の楽譜](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=75)（Mutopia-2017/01/19-75）
- 入力: Allen Garvin
- 底本: Bach-Gesellschaft
- ライセンス: パブリックドメイン

### 木の兵隊の行進

P. I. チャイコフスキー「子供のアルバム」作品 39 から。

- 出典: [Mutopia Project の楽譜](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1806)（Mutopia-2015/01/17-1806）
- 入力: 匿名
- 底本: Schirmer、1904 年
- ライセンス: パブリックドメイン

## 楽器の資料

どれも数値だけを参考にし、図や文章は写していません。音や振動の論文と特許の一覧は [Theory.astro](Theory.astro) にあります。

### 音域

| 楽器 | 音域 | 出典 |
| --- | --- | --- |
| マリンバ | C2〜C7 | [Adams MAHA50](https://thomannmusic.com/adams_maha50ha_alpha_443hz_e_mb.htm)。5 オクターブ |
| シロフォン | C4〜C8 | [Adams Concert Series](https://www.adams-music.com/en/percussion/xylophone/concert-series)、[Majestic MJX8540H](https://www.majestic-percussion.com/mallet-instruments/xylophones/professional-series/majestic-xylophone-professional-series-mjx8540h)。4 オクターブ |
| ビブラフォン | C3〜C7 | [Adams Alpha](https://www.adams-music.com/en/percussion/vibraphone/alpha-vibraphone)。4 オクターブ |
| グロッケン | G5〜C8 | 2 オクターブ半の楽器を想定した |

### 板の寸法

- マリンバの長さ・幅・厚さ: [La Favre の表](https://lafavre.us/marimba-bars.htm)のうち、5 オクターブのローズウッドの楽器を測ったもの
- シロフォンの長さと厚さ: 同じページの、4 オクターブの Deagan のシロフォンの表
  - 音名が実音か記譜音かの記載はない。同じ音名のマリンバの板と長さが近いので実音とみなした
  - 表の範囲より高い C7〜C8 は、C8 を 120 mm として延長した
- シロフォンとビブラフォンの幅: 上の Adams の仕様（48〜40 mm と 57〜38 mm）
- ビブラフォンの長さは資料が見つからず、このツールで決めた
- 中央の厚さと裏の削り方は、[scripts/xylophone-bars.ts](../../../scripts/xylophone-bars.ts) で調律の比に合わせて求めた
