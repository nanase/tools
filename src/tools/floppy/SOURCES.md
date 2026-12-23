# フロッピーディスクの値の出典

フロッピーディスクのページの計算と図に使う値の出どころです。3.5 インチの 2HD（1.44 MB）を対象にしています。写真や録音などの素材は使っていません。

## ディスク

値は [disk-format.ts](disk-format.ts) にあります。

| 値 | 出どころ |
| --- | --- |
| 片面 80 トラック、間隔 0.1875 mm、幅 0.115 mm | ECMA-125 8.2.1・8.2.2 |
| トラックの半径: 下の面 39.5 − 0.1875n mm、上の面 38 − 0.1875n mm | ECMA-125 8.2.3.1 |
| 1 トラックに 18 セクタ、1 セクタに 512 バイト | ECMA-125 9.8 |
| MFM の反転の位置、A1 の印で抜く反転 | ECMA-125 9.1・9.12 |
| 誤り検出符号の生成多項式と初期値 | ECMA-125 9.13・付録 F |
| 300 rpm、500 kbit/s（1 周 12,500 バイト） | TEAC FD-235HF |
| 1 周の並び（先頭の隙間 146、セクタ 682 × 18、終わりの隙間 78） | Intel 82077AA 図 5-1 |
| 起動 1・FAT 9 × 2・ファイルの一覧 14・中身 2,847 セクタ | Microsoft の文書 75131 |
| 下の面、上の面の順に読んでから次のトラックへ移る | ECMA-107 6.1、MS-DOS 4.0 の `MSDISK.ASM` |

- セクタの後ろの隙間は、PC で使われる 108 バイトにした。ECMA-125 では 101 バイト
- ECMA-147 は 2.88 MB のディスクの規格なので、使わない

## ドライブ

時間は [plan.ts](plan.ts)、形は [parts.ts](parts.ts) にあります。

| 値 | 出どころ |
| --- | --- |
| 1 トラックの移動 3 ms、揺れが収まるまで 15 ms、回転の立ち上がり 480 ms | TEAC FD-235HF |
| 送りねじ: 1 回転で 1.875 mm | TEAC FD-235HF 表 4.7-1、三菱 MF355B 2.4 節から計算 |
| 上下のヘッド、薄いモータ、シャッターを開くレバー | TEAC・三菱の仕様書、米国特許 5,469,421・5,880,569 |

- 送りねじのモータは 1 ステップで 18° 回り、2 ステップで 1 トラック進む。1 回転で 10 トラックになる
- 部品の細かな形と寸法は、目で見て決めた近似

## 見積もった値

### 信号の山の幅

信号の山の半値幅を直接書いた資料は見つかりませんでした。[track.ts](track.ts) の `PULSE` は、半値幅を 1 ビットの長さの 0.95 倍とする値です。

- 最も内側のトラックで約 1.4 µm にあたる
- Panasonic JU-257 のサービスマニュアル（表 8.1）では、トラック 79 の解像度は 63 % 以上。ローレンツ型の山を仮定して計算すると、半値幅の上限は約 1.9 µm になる

### ドライブの音

[sound.ts](sound.ts) の音は合成です。TEAC の仕様書にあるのは、50 cm 離れて 50 dBA 以下という大きさだけで、音の高さの資料は見つかりませんでした。

## 大きさの比較

拡大の図に描く髪の毛の太さ（約 0.08 mm）は、花王のページ「髪の太さと断面の形」にある、日本人女性の平均です。

## 資料

- ECMA-125（1987）: <https://ecma-international.org/wp-content/uploads/ECMA-125_1st_edition_december_1987.pdf>
- ECMA-107（1985）: <https://ecma-international.org/wp-content/uploads/ECMA-107_1st_edition_december_1985.pdf>
- TEAC FD-235HF 仕様書 Rev. B: <https://ftp.mirrorservice.org/sites/www.bitsavers.org/pdf/teac/floppy/FD235/FD-235HF-A529_A540_A591_Specification_Rev_B.pdf>
- 三菱 MF355B 仕様書: <https://ftp.mirrorservice.org/sites/www.bitsavers.org/pdf/mitsubishi/floppy/MF355/UGD-0489A_MF355B_Specifications_Sep86.pdf>
- Intel 82077AA データシート: <https://mirror.cs.msu.ru/oldlinux.org/Linux.old/study/hardware/Floppy/82077AA_FloppyControllerDatasheet.pdf>
- Microsoft の文書 75131: <https://www.minuszerodegrees.net/ms_kb_articles/Q75131%20revision%202.pdf>
- MS-DOS 4.0 のソース: <https://github.com/microsoft/MS-DOS>
- 花王「髪の太さと断面の形」: <https://www.kao.com/jp/haircare/hair/1-7/>

## 解説の出典

解説の文書は [Theory.astro](Theory.astro) の「出典」にあります。
