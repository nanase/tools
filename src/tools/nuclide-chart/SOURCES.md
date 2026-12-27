# 核図表のデータの出典とライセンス

核図表のページで使う核種のデータは、すべて [nuclides.json](nuclides.json) にあります。作り方は [scripts/nuclide-chart.ts](../../../scripts/nuclide-chart.ts) で、`bun run data:nuclide-chart` で作り直せます。

| データ | 出典 | ライセンス |
| --- | --- | --- |
| 半減期・崩壊の種類と割合・質量超過・スピンとパリティ・天然存在比・発見年・核異性体 | NUBASE2020 | CC BY 3.0 |
| 白金 182 とホルミウム 164 の崩壊の割合 | IAEA Live Chart of Nuclides | 確認できていない（下の「IAEA の値」） |
| アクチニウム 227 の発見年 | FRIB Discovery of Nuclides Project | 事実の値 1 つだけを使う（下の「発見年の補正」） |

ページのフッタには、NUBASE2020 とそのライセンス、IAEA の値を使ったことを表示します。

## NUBASE2020

- F. G. Kondev, M. Wang, W. J. Huang, S. Naimi, G. Audi, The NUBASE2020 evaluation of nuclear physics properties, Chinese Physics C 45, 030001 (2021)。DOI: 10.1088/1674-1137/abddae
- 論文は Creative Commons Attribution 3.0 で公開されている
  - 論文のページ（<https://iopscience.iop.org/article/10.1088/1674-1137/abddae>）に「Content from this work may be used under the terms of the Creative Commons Attribution 3.0 licence.」とある（2026-12-21 に確認）
- 表は AMDC が配布する `nubase_4.mas20.txt`（<https://www-nds.iaea.org/amdc/ame2020/nubase_4.mas20.txt>）。論文の表と同じ内容のテキストである
  - AMDC のページ（<https://www-nds.iaea.org/amdc/>）は 2026-12-21 には読めず、ファイルの利用条件は確認できなかった

## IAEA の値

NUBASE2020 の表の 2 件は誤記と見られるので、IAEA の Live Chart of Nuclides（ENSDF）の値に替えています。

| 核種 | 表の値 | 替えた値 |
| --- | --- | --- |
| 白金 182 | β⁺ 0.962 %・α 0.038 % | β⁺ 99.962 %・α 0.038 % |
| ホルミウム 164 | 電子捕獲 61 %・β⁺ 39 % | β⁺（電子捕獲を含む）60 %・β⁻ 40 % |

- Live Chart of Nuclides（<https://www-nds.iaea.org/relnsd/vcharthtml/VChartHTML.html>）と API の説明のページは、2026-12-21 には読めず、利用条件と引用の規則は確認できなかった
- 使ったのは 2 つの核種の分岐比の値だけで、表は取り込んでいない

## 発見年の補正

NUBASE2020 の表では、アクチニウム 227 の発見年が 1851 年になっている（`nubase_4.mas20.txt` の `227 0890` の行）。放射能の発見（1896 年）より前で、元素のアクチニウムの発見（1899 年）よりも前なので、誤記と見られる。

- FRIB Nuclear Data Group, Discovery of Nuclides Project, Isotope Database の ²²⁷Ac のページ（<https://www.nndc.bnl.gov/discovery/abstracts/89/227.pdf>、doi:10.11578/frib/2279152）を 2026-12-21 に読んだ
  - 「M. Curie measured the half-life of an activity later assigned to 227Ac for the first time in 1911」とあり、発見を M. Curie, Radium (Paris) 8, 353 (1911) としている
  - 以前の集計（C. Fry and M. Thoennessen, At. Data Nucl. Data Tables 99, 345 (2013)）は 1902 年の F. Giesel の論文としていた。2016 年に M. Thoennessen が 1911 年に改めた
- NUBASE2020 の発見年はこの Discovery of Nuclides Project の値に基づくので、1911 年に替える
- 使ったのは年の値 1 つだけで、文や表は取り込んでいない

## 作り方

1. `nubase_4.mas20.txt` を取る。OS の一時ディレクトリの `nanase-tools-nuclide-chart` に残し、次からはそれを使う
2. 基底状態の行（3558 核種）を読む。半減期 1 ミリ秒以上の核異性体（状態の記号が m・n・p・q・r・x の行）は、詳細に表示する一覧として親の行に付ける
3. 上の 2 件の割合と、アクチニウム 227 の発見年を替える
4. 崩壊の割合を、互いに重ならない分岐に直す
   - 上限だけが分かる種類（「<」の値）は除く
   - β⁻ と β⁺ の合計から内訳（β⁻n・β⁻α・β⁺SF など）を引き、内訳を別の分岐にする
   - 下限だけが分かる種類（「>」の値）は下限の値を使い、仮定のフラグを付ける。下限の内訳を引いた合計にも仮定のフラグを付ける
   - 割合の合計が 100 % に届かない分は、上限だけの種類・観測済みで割合不明の種類・未観測の種類の順に割り当て、仮定のフラグを付ける
   - 割り当てる種類がなければ、不足分を「割合の不足分」（型 `?`。行き先を追わない）の分岐にする
   - 合計が 100 % を超えれば同じ比率で減らし、すべての分岐に仮定のフラグを付ける
   - 割合が 1 つも分からなければ、観測済みの種類を 100 % と仮定する
   - β⁺ の分岐が電子捕獲だけから来たときは、型を `EC` のまま残す
5. biome で整形して書き出す

- 試作の Python のスクリプト（チャットの一時フォルダ）を TypeScript に移したもの。移した時点では、出力が試作の `data.js` と全行で一致することを確認した。その後、レビューを受けて上の 4 の規則（遅発核分裂・下限・不足分・超過分・電子捕獲）と核異性体の範囲を改めた
- 値の検証は [test/nuclide-chart.test.ts](../../../test/nuclide-chart.test.ts)（核種と安定核種の数・割合の和・2 件の補正・ビスマス 212 とフェルミウム 256 の分岐比など）
