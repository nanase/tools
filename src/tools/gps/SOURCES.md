# GPS の出典

衛星の位置は [orbit.ts](orbit.ts)、PRN コードは [prn.ts](prn.ts)、場所と時計のずれの計算は [fix.ts](fix.ts)、受信のシーンの候補の広がりは [spread.ts](spread.ts) にあります。

## 素材

画像は `public/gps/` に置いています。どれも表記は必須ではありませんが、出どころを記録します。

| ファイル | 使う所 | 素材 | 出どころ | 利用条件 |
| --- | --- | --- | --- | --- |
| `earth.webp` | 昼の地球 | [Blue Marble: Land Surface, Shallow Water, and Shaded Topography](https://visibleearth.nasa.gov/view.php?id=57752) | NASA | パブリックドメイン |
| `lights.webp` | 夜の街の明かり | [Earth's City Lights](https://visibleearth.nasa.gov/view.php?id=55167) | NASA・NOAA | パブリックドメイン |
| `asphalt.webp` | 車道 | [Asphalt 02](https://polyhaven.com/a/asphalt_02) | Poly Haven・Rob Tuytel | CC0 |
| `pave.webp` | 歩道と広場 | [Concrete Pavement 02](https://polyhaven.com/a/concrete_pavement_02) | Poly Haven・Charlotte Baglioni | CC0 |
| `grass.webp` | 芝 | [Leafy Grass](https://polyhaven.com/a/leafy_grass) | Poly Haven・Charlotte Baglioni | CC0 |
| `bark.webp` | 木の幹と枝 | [Japanese Zelkova Bark](https://polyhaven.com/a/japanese_zelkova_bark) | Poly Haven・Charlotte Baglioni | CC0 |
| `conc.webp` | 縁石 | [White Plaster 02](https://polyhaven.com/a/white_plaster_02) | Poly Haven・Rob Tuytel | CC0 |

- 街の素材は、シャドウマップのページの画像を 512 × 512 に縮めたもの
- 街・人・車・木・衛星の形と雲は、外部の素材を使わず計算で作っている
- 陸と海の区別は、日食のページの地図（`public/solar-eclipse/` の JSON）を使う

## 計算の出どころ

| 内容 | 出どころ |
| --- | --- |
| 24 機の昇交点赤経と緯度引数、軌道の半径と傾き | SPS PS 第 5 版の表 3.2-1 と A.2-3 |
| 光の速さ・地球の自転の速さ | IS-GPS-200N |
| PRN コードの作り方と、番号ごとの組み合わせ | IS-GPS-200N の 3.3.2.3 と表 3-Ia |
| 送った時刻が 6 秒ごとに載ること | IS-GPS-200N の 3.3.4 と 20.3.3 |
| コードを重ねて擬似距離を測る手順 | Navipedia「GNSS Basic Observables」 |
| 4 つの値を 4 機以上から解く手順 | Navipedia「Code Based Positioning (SPS)」 |

文書の一覧は [Theory.astro](Theory.astro) の「出典」にあります。gps.gov の PDF は、2026-12-24 の時点で www.gps.gov の URL から取れず、archive.gps.gov から取りました。

次の値には出典がなく、見やすさと目安から決めました。

- PRN 番号の割り当て。標準の配置の表には番号がないため、仮に付けた
- 擬似距離の誤差 1.9 m（標準偏差）と、受信する前の候補の広がり
- 見えるとみなす高さの下限 8°
- 街の形、衛星の大きさ、動きの速さ

## 計算の確かめ方

- 誤差のない擬似距離から解くと、時計が 1 時間ずれていても元の場所に戻ることを確かめる（`test/gps.test.ts`）
- PRN コードの初めの 10 チップを、IS-GPS-200N の表 3-Ia の値と比べる（同上）
- 受信のシーンの水平の誤差を、別に計算した HDOP と比べる（同上）
- 2026-12-25 に、24 機の配置で出した HDOP の分布が SPS PS の図 B.3-1 と合うことを確かめた。中央値は 0.94、95 % の値は 1.25
