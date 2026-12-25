# 空の色の出典

大気の値と柱の量は [air.ts](air.ts)、散乱の計算は [scatter.ts](scatter.ts)、波長から色への変換は [spectrum.ts](spectrum.ts) にあります。同じ式を [shader.ts](shader.ts) でも計算します。
ちりの散乱の表 [aerosol.json](aerosol.json) は、`bun run data:sky-color-aerosol`（[bake/aerosol.ts](bake/aerosol.ts)）で作ります。

## 素材

| 素材 | ファイル | 利用条件 |
| --- | --- | --- |
| 地球の陸の形 | [land110.json](../../../public/solar-eclipse/land110.json)（日食のページと共用） | Natural Earth。パブリックドメイン（[Terms of Use](https://www.naturalearthdata.com/about/terms-of-use/)） |
| 地球の色・雲・氷、火星の模様と極の氷 | [shader.ts](shader.ts) | このリポジトリで描いた架空の模様。外部の素材は使っていない |
| 地上の景色（海・山・火星の地面） | [land.ts](land.ts)・[shader.ts](shader.ts) | このリポジトリで描いた架空の地形。外部の素材は使っていない |
| 火星のちりの屈折率と粒の大きさ | [bake/aerosol.ts](bake/aerosol.ts) の `HEM` と `mars` | [CosmoScout VR](https://github.com/cosmoscout/cosmoscout-vr) の設定ファイル（`csp-atmospheres` の `mie-settings/mars_realistic.json`）の値。CC0 1.0（同じフォルダの `REUSE.toml` に書かれている） |
| 太陽の光の強さとオゾンの吸収の表 | [spectrum.ts](spectrum.ts) の `SUN`、[air.ts](air.ts) の `O3` | [Precomputed Atmospheric Scattering](https://github.com/ebruneton/precomputed_atmospheric_scattering) の `demo.cc` の値を丸めた。3 条項 BSD License（下に全文） |

## 値の出どころ

| 値 | 出どころ |
| --- | --- |
| 分子の光学的深さ（550 nm で 0.0971） | Bodhaine ほか 1999 の式 30。[doi:10.1175/1520-0426(1999)016<1854:ORODC>2.0.CO;2](https://doi.org/10.1175/1520-0426%281999%29016%3C1854%3AORODC%3E2.0.CO%3B2) |
| 大気の外の太陽の光 | ASTM G173 の ETR。Bruneton の `demo.cc` の 10 nm ごとの平均 |
| オゾンの吸収断面積 | ブレーメン大学の 233 K の値。Bruneton の `demo.cc` の 10 nm ごとの平均 |
| オゾンの高さの分布（10〜40 km、最大 25 km） | Bruneton の `demo.cc` |
| かすみの高さのスケール 1.2 km、地球の地面の反射率 10 % | Bruneton の `demo.cc` |
| 黄砂の高さのスケール 2 km | OPAC の砂漠型。Hess ほか 1998 の表 5。[PDF](https://www.cfa.harvard.edu/hitran/HITRAN2012/Aerosols/papers/hess_opac_1998.pdf) |
| 火星のちりの高さのスケール 11.9 km | Lemmon ほか 2015 の Spirit の観測地。[arXiv:1403.4234](https://arxiv.org/pdf/1403.4234) |
| かすみ・黄砂の粒の大きさと屈折率 | Dubovik ほか 2002 の表 1。かすみは GSFC（アメリカ東部）、黄砂は Solar Village（サウジアラビア） |
| 火星のちり（半径 0.04 µm と 1.4 µm、長石に赤鉄鉱 3 %） | Schneegans ほか 2024 と、同じ著者の CosmoScout VR の設定。[PDF](https://cgvr.cs.uni-bremen.de/papers/cgf24/v43i2_15_15010.pdf) |
| 2 回目より後の散乱を向きによらない光とみなす近似 | Hillaire 2020 の考え方。[PDF](https://sebh.github.io/publications/egsr2020.pdf) |

次の値には出典がなく、目安や見やすさから決めました。

- 分子の高さのスケール: 地球 8.45 km、火星 11.1 km。平均の気温と重力から求めた目安
- 火星の空気の量: 二酸化炭素 610 Pa とみなし、地球の分子の光学的深さの 0.0268 倍とした
- 火星の地面の反射率: 赤い光で 27 %、青い光で 7 % に近づく曲線
- 例に選んだちりの量: 澄んだ日 0.06、黄砂の日 1.2、火星 0.5〜0.6
- 露出: 絵に写る範囲の明るさの中央の値に合わせる。例ごとの補正は見やすさで決めた
- 雲・海の波・地面の色

## 省いたものと近似

- 2 回以上の散乱は近似で計算している。散らばる向きに差がないとみなし、高さ 16 段と地面の明るさを連立方程式で解く
  - 逆向きのモンテカルロ法で何度でも散乱させた計算と、太陽と直角の方位の高さ 90°・30°・10° の空の明るさを比べた
  - 明るさの比は、いまの地球 0.95〜1.01、空気が 3 倍・6 倍の地球 0.96〜1.02、黄砂 0.89〜0.99、火星 0.91〜1.03
- 計算に入れていないもの
  - 雲
  - 大気で光が曲がる効果（大気差）
  - 偏光
  - 山が空気に落とす影
- 波長は 400〜675 nm を 25 nm ごとに 12 本で計算する
- ちりの粒は球とみなす

## 解説の出典

解説の文書は [Theory.astro](Theory.astro) の「出典」にあります。

## Precomputed Atmospheric Scattering のライセンス

```text
Copyright (c) 2017 Eric Bruneton
All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions
are met:
1. Redistributions of source code must retain the above copyright
   notice, this list of conditions and the following disclaimer.
2. Redistributions in binary form must reproduce the above copyright
   notice, this list of conditions and the following disclaimer in the
   documentation and/or other materials provided with the distribution.
3. Neither the name of the copyright holders nor the names of its
   contributors may be used to endorse or promote products derived from
   this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"
AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE
ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT OWNER OR CONTRIBUTORS BE
LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR
CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF
SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS
INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN
CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE)
ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF
THE POSSIBILITY OF SUCH DAMAGE.
```
