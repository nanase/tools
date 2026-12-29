# 宇宙速度の出典

地球・太陽・銀河系の値と座標の変換は [space.ts](space.ts)、銀河系の重力は [galaxy.ts](galaxy.ts)、月・惑星・近い恒星の値は [bodies.ts](bodies.ts) にあります。値と資料は 2026-12-29 に確認しました。

## 素材

地球の画像は GPS のページのファイルをそのまま使います。どちらも表記は必須ではありませんが、出典を記録します。

| ファイル | 使用箇所 | 素材 | 出典 | 利用条件 |
| --- | --- | --- | --- | --- |
| `public/gps/earth.webp` | 地球 | [Blue Marble: Land Surface, Shallow Water, and Shaded Topography](https://visibleearth.nasa.gov/view.php?id=57752) | NASA | パブリックドメイン |
| `public/gps/lights.webp` | 夜の街の明かり | [Earth's City Lights](https://visibleearth.nasa.gov/view.php?id=55167) | NASA・NOAA | パブリックドメイン |

大砲・塔・地面・空・銀河系の形は、外部の素材を使わず計算で描いています。

## 近い恒星

位置と年周視差は Hipparcos 新整約の値で、位置の元期は 1991.25 年です。距離は年周視差から求めました。

- 星表: F. van Leeuwen, "Validation of the new Hipparcos reduction", A&A 474, 653 (2007), [DOI 10.1051/0004-6361:20078357](https://doi.org/10.1051/0004-6361:20078357)
- 取得元: ESA の [Gaia アーカイブ](https://gea.esac.esa.int/archive/)の表 `public.hipparcos_newreduction`。VizieR の I/311/hip2 の値とも一致した

| 恒星 | HIP | 赤経 [°] | 赤緯 [°] | 年周視差 [ミリ秒角] | 距離 [光年] |
| --- | --- | --- | --- | --- | --- |
| アルファ・ケンタウリ（A） | 71683 | 219.92040813 | −60.83514522 | 754.81 ± 4.11 | 4.32 |
| シリウス | 32349 | 101.28854105 | −16.71314306 | 379.21 ± 1.58 | 8.60 |
| ベガ | 91262 | 279.23410825 | +38.78299326 | 130.23 ± 0.36 | 25.04 |
| アルタイル | 97649 | 297.69450819 | +8.86738473 | 194.95 ± 0.57 | 16.73 |
| フォーマルハウト | 113368 | 344.41177299 | −29.62183680 | 129.81 ± 0.47 | 25.13 |

- 使うのは 5 つの恒星の測定値だけで、星表のファイルは置いていない
- Hipparcos の表の利用条件は確認できていない。同じアーカイブの Gaia のデータは [CC BY-NC 3.0 IGO](https://www.cosmos.esa.int/web/gaia-users/license) で公開されている
- 恒星の固有運動は計算に入れていない
- 名前のない恒星の点は飾りで、実際の位置ではない

## 計算の値

| 値 | 出典 |
| --- | --- |
| 地球・太陽・月・惑星の大きさと距離と周期 | NASA NSSDCA [Planetary Fact Sheets](https://nssdc.gsfc.nasa.gov/planetary/planetfact.html) |
| 太陽の位置での円軌道の速さ 232.8 km/s、中心までの距離 8.2 kpc | P. J. McMillan, MNRAS 465, 76 (2017) |
| 太陽の位置での銀河系の脱出速度 | G. Monari ほか, A&A 616, L9 (2018)、H. H. Koppelman・A. Helmi, A&A 649, A136 (2021)、L. Necib・T. Lin, ApJ 926, 189 (2022) |
| 高い所から水平に打つ考え方 | I. Newton, *A Treatise of the System of the World* (1728) |

次の値は、定まった値か出典がないためこのツールで決めました。

- 銀河系の脱出速度 550 km/s。3 つの論文の推定は 480〜580 km/s に分かれている。第四宇宙速度の約 290 km/s は、この値から計算した
- バルジと円盤の重さと大きさ。円軌道の速さと脱出速度が上の値になるように、残りをダークマターハローで合わせた
- 太陽の重力から銀河系の重力へ替える距離 0.8 pc
- 打ち出したときの月と惑星の並び
- 銀河系の腕の形と、恒星の点の数
