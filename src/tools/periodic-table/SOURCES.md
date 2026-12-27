# 元素の周期表のデータの出典とライセンス

元素の周期表のページで使うデータのうち、外から取り込んだものを挙げます。

| データ | ファイル | 出典 |
| --- | --- | --- |
| [発見済みの 118 元素](#発見済みの-118-元素) | [elements.json](elements.json) | CRC Handbook・NIST・CoolProp・NUBASE2020 ほか。一部の値は英語版 Wikipedia の表から（CC BY-SA 4.0） |
| [未発見の 50 元素](#未発見の-50-元素119168-番) | [undiscovered.json](undiscovered.json) | IUPAC の系統名、日本語版・英語版 Wikipedia（CC BY-SA 4.0） |

ページのフッタには、英語版・日本語版 Wikipedia から値と名前を引用したことを表示します。数値そのものは事実の値ですが、表の選び方と並べ方に配慮して出所を示します。

## 作り方

試作（2026-12 の 4 回目、H 案）で資料をダウンロードして Python のスクリプトで組み立てた JSON を、そのまま取り込みました。組み立てのスクリプトはリポジトリに入れていません。値を作り直すことはまれで、作り直すときは下の資料から同じ手順で組み立てます。

- 試作の JSON から、ページで使わない項目（形ごとの位置・判定の途中の値など）を除いた
- 1 atm の融点・沸点は、ページを開いたときに状態の判定と同じ曲線の値へそろえる（[elements.ts](elements.ts) の `alignMeltBoil`）。0.005 K より離れていれば置き換え、元の値は詳細の注記に表示する
- 値の検証は [test/periodic-table.test.ts](../../../test/periodic-table.test.ts)（状態の判定・融点と沸点・同位体の代表の値・電子殻の合計）

## 発見済みの 118 元素

### 状態の判定（`ph`）

元素ごとに、蒸気圧（昇華圧）の曲線の点 `knots`（温度 K と log₁₀ 圧力 atm）、融解曲線 `melt`（圧力 atm と温度 K）、三重点・臨界点を持ちます。各元素の `ph.src` と `ph.notes` は、詳細の「出典と注記」に表示します。

- 融点・沸点・臨界点・元素の蒸気圧の表
  - CRC Handbook of Chemistry and Physics。英語版 Wikipedia の元素の情報欄と「Critical points of the elements (data page)」「Vapor pressures of the elements (data page)」から引用
  - 沸点の一部は Zhang, Evans, Yang, J. Chem. Eng. Data 56, 328 (2011) の補正値
- 気体の元素の三重点・臨界点・蒸気圧・融解曲線
  - NIST REFPROP と同じ状態式。CoolProp の流体の定義（JSON）から補助式と融解曲線を読んだ
  - 水素 Leachman ら 2009、窒素 Span ら 2000、酸素 Schmidt・Wagner 1985（融解は Younglove 1982）、フッ素 de Reuck 1990、ネオン Thol ら 2019、塩素 Thol ら 2021、アルゴン Tegeler ら 1999、クリプトン・キセノン Lemmon・Span 2006（クリプトンの融解は Michels・Prins 1962）、ヘリウム Ortiz-Vega ら 2023
- ヘリウム 4
  - 蒸気圧: ITS-90（Preston-Thomas, Metrologia 27, 3 (1990)）の式
  - λ 線と 2 K より上の融解曲線: McCarty, J. Phys. Chem. Ref. Data 2, 923 (1973) の表 15・表 17
  - 1〜2 K の融解曲線: Hoffer, Gardner, Waterfield, Phillips, LBL-4116 (1975) の表 VII
  - 1 K 未満の融解曲線: Cheng, Beamish, Phys. Rev. Research 3, 023136 (2021) の P(0) − AT⁴（A = 0.032424 bar/K⁴）と約 0.78 K の極小
  - λ 点（2.1768 K・5041.8 Pa）と 1 atm の沸点（4.2221 K）: Arp, McCarty, Friend, NIST Technical Note 1334 (1998)
- キセノンの融解曲線: Ferreira, Lobo, J. Chem. Thermodyn. 40, 618 (2008) の Simon 式
- 水銀・ガリウム・インジウム・スズ・亜鉛・アルミニウム・銀・金・銅の融点の圧力による変化: NIST Technical Note 1265 の表 2 の dT/dp（`meltLin`）
- 水素の融解曲線: McCarty, Hord, Roder, NBS Monograph 168 (1981) の表 5（パラ水素）
- 炭素の三重点: Haaland, Carbon 14, 357 (1976)。ヒ素の三重点: Gokcen, Bull. Alloy Phase Diagrams 10, 11 (1989)

### 性質

| 項目 | キー | 出典 |
| --- | --- | --- |
| 原子量 | `w` | CIAAW 2024 の簡約値。角括弧は代表の同位体の質量数 |
| 電子配置 | `c` | 英語版 Wikipedia の元素の情報欄。103 番以降は計算による予測（`cfge`） |
| 第一イオン化エネルギー | `ie` | NIST Atomic Spectra Database。角括弧の値は推定、100 番以降の丸括弧の値は予測（`iee`） |
| 電子親和力 | `ea` | 英語版 Wikipedia「Electron affinity (data page)」 |
| 原子半径（計算値） | `ra` | Clementi, Raimondi, Reinhardt, J. Chem. Phys. 47, 1300 (1967) ほか（英語版 Wikipedia「Atomic radii of the elements (data page)」） |
| 共有結合半径 | `rc` | Cordero ら, Dalton Trans. 2008, 2832 の表 2 |
| 融解熱・蒸発熱 | `hf`・`hv` | 英語版 Wikipedia「Heats of fusion of the elements」「Heats of vaporization of the elements」。原子 1 mol あたり。2 原子分子は分子 1 mol の値（`hfM`・`hvM`）を 2 で割った |
| 比熱・熱伝導率・電気抵抗率 | `cp`・`k`・`rho` | 英語版 Wikipedia「Heat capacities of the elements」「Thermal conductivities of the elements」「Electrical resistivities of the elements」 |
| 地殻中の存在量 | `ab` | 英語版 Wikipedia「Abundances of the elements (data page)」の地殻の列（CRC Handbook） |
| 密度・電気陰性度 | `d`・`x` | 英語版 Wikipedia の一覧 |
| 結晶構造・磁性 | `xs`・`mag` | 英語版 Wikipedia の元素の情報欄。カルシウムの磁性は Serway の表 30.2 |
| 分類 | `cat` | PubChem Periodic Table の Group Block |
| 発見年 | `dy`・`dj` | 101 番までは英国王立化学会（RSC）の Discovery date。102 番以降は合成を報告した最初の有効な論文の年 |
| 同位体 | `ns`・`hl`・`hlA`・`hle`・`dm` | NUBASE2020（Kondev ら, Chinese Phys. C 45, 030001 (2021)）の基底状態の核種。IAEA Live Chart of Nuclides と突き合わせ |

- 同位体の数え方
  - 安定同位体は NUBASE2020 で `stbl` と記載された核種
  - 最も半減期の長い同位体は測定値の中で最も長いもの。系統からの推定値は、測定値が 1 つもない元素だけで使う
  - 不確かさが 2 割を超える値・推定値・下限だけの値は `hle` のフラグを立て、画面では「≈」を付ける
- 推定・予測のフラグ（`…e`）は、資料が推定・予測と示した値

## 未発見の 50 元素（119〜168 番）

- 仮の名前と記号: IUPAC の系統名。日本語の表記は日本語版 Wikipedia（「拡張周期表」と各元素の記事）
- 予測の電子配置: 英語版 Wikipedia「Extended periodic table」の表の最初の値
- 119・120 番の予測の性質（`pred`）: 英語版 Wikipedia の情報欄
- リンク先（`wiki`・`wl`）: 日本語版 Wikipedia に元素の記事があればその記事、なければ「拡張周期表」の記事
