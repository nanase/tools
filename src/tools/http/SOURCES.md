# HTTP の出典

写真・音などの素材は使っていません。図はすべて [art.ts](art.ts)・[site.ts](site.ts)・[animals.ts](animals.ts)・[animal-art.ts](animal-art.ts)・[how.ts](how.ts) の SVG です。サーバの応答は [core.ts](core.ts)、バージョンの比較は [sim.ts](sim.ts) で計算し、実際の通信は行いません。

## 値の出典

| 値 | 出典 |
| --- | --- |
| ステータスコード・メソッド・ヘッダの意味 | RFC 9110 |
| キャッシュの使い方（max-age・no-cache・no-store・Vary） | RFC 9111 |
| 接続の準備の往復の回数 | TCP の 1 往復と TLS 1.3 の 1 往復（RFC 8446）、QUIC は 1 往復（RFC 9001） |
| HTTP/1.1 で同時に使う接続 6 本 | MDN「Connection management in HTTP/1.x」。規格（RFC 9112）は数を決めていない |
| 最初に送れるパケット 10 個 | RFC 6928 |
| 後から送った 3 個が先に届いたら損失とみなす、送れる数を半分に減らす | RFC 9002 |
| www.example.com | 例示用に予約された名前（RFC 2606） |

次の値には出典がなく、見やすさを基準に決めました。

- 水族館のサイトの内容と、ページや画像の大きさ
- やり取りの図の動きの速さ
- 画像のキャッシュの有効期間 1 時間と、Retry-After の 120 秒
- 比較に使うページのファイル。HTML 9 kB・CSS 14 kB・JS 22 kB・画像 24 枚（1 枚 10.5〜17.5 kB）
- パケット 1 個の本文 1,200 バイト、見出しの分 60 バイト、サーバの処理時間 10 ms
- 回線の例の往復時間・回線速度・損失率

## 実際との違い

### やり取りの図

- 画像を 1 枚ずつ受信する。実際のブラウザは並行して受信する
- ヘッダは説明に使うものだけを表示する
- 再読み込みでは、有効期間の残っている画像をキャッシュから使う。ブラウザの種類や再読み込みの方法によっては確認のリクエストを送る
- 503 と 500 のときは、画像を含むすべてのリクエストに同じステータスコードを返す

### バージョンの比較

- 損失は 1 個ずつ同じ確率で独立に起きる。実際の回線ではまとまって起きることが多い
- 送れる数の増減は 3 つのバージョンで同じ計算を使う。実際の TCP には CUBIC や BBR など別の方法もある
- リクエストと確認応答は失われない。次のものは省いた
  - DNS の問い合わせ
  - 0-RTT
  - ヘッダの圧縮
  - CPU の処理時間
- 損失が多いと HTTP/1.1 が最も速くなるのは、この計算の結果である。実測した値ではない

## 動物の絵

[animal-art.ts](animal-art.ts) の 12 枚は、このページのために Codex（OpenAI）が描いた SVG です。体の形・模様・色を確かめるため、Wikimedia Commons にある次の写真を参考にしました。写真そのものは使わず、輪郭もなぞっていません。ライセンスは 2026-12-29 に確認しました。

| 動物 | 参考にした写真 | 作者 | ライセンス |
| --- | --- | --- | --- |
| カクレクマノミ | [Amphiprion ocellaris (Clown anemonefish) Nemo.jpg](https://commons.wikimedia.org/wiki/File:Amphiprion_ocellaris_%28Clown_anemonefish%29_Nemo.jpg) | Nick Hobgood | CC BY-SA 3.0 |
| キングペンギン | [SGI-2016-South Georgia (Fortuna Bay)–King penguin (Aptenodytes patagonicus) 04.jpg](https://commons.wikimedia.org/wiki/File:SGI-2016-South_Georgia_%28Fortuna_Bay%29%E2%80%93King_penguin_%28Aptenodytes_patagonicus%29_04.jpg) | Godot13 | CC BY-SA 4.0 |
| キングペンギン | [King penguin Aptenodytes patagonicus-4932.jpg](https://commons.wikimedia.org/wiki/File:King_penguin_Aptenodytes_patagonicus-4932.jpg) | Isiwal | CC BY-SA 4.0 |
| ミズクラゲ | [Aurelia aurita (Cnidaria) Luc Viatour.jpg](https://commons.wikimedia.org/wiki/File:Aurelia_aurita_%28Cnidaria%29_Luc_Viatour.jpg) | Luc Viatour | CC BY-SA 3.0 |
| ミズクラゲ | [Aurelia aurita 001.JPG](https://commons.wikimedia.org/wiki/File:Aurelia_aurita_001.JPG) | Yosemite | CC BY-SA 3.0 |
| ミズクラゲ | [胃が6つのミズクラゲ.jpg](https://commons.wikimedia.org/wiki/File:%E8%83%83%E3%81%8C6%E3%81%A4%E3%81%AE%E3%83%9F%E3%82%BA%E3%82%AF%E3%83%A9%E3%82%B2.jpg) | ケケケノケ | CC BY 4.0 |
| ミズクラゲ | [Mizukurage.png](https://commons.wikimedia.org/wiki/File:Mizukurage.png) | Comacontrol | パブリックドメイン |
| ミズクラゲ | [Schleiden-meduse-2.jpg](https://commons.wikimedia.org/wiki/File:Schleiden-meduse-2.jpg) | Matthias Jacob Schleiden | パブリックドメイン |
| アオウミガメ | [Green sea turtle (Chelonia mydas) Moorea.jpg](https://commons.wikimedia.org/wiki/File:Green_sea_turtle_%28Chelonia_mydas%29_Moorea.jpg) | Charles J. Sharp | CC BY-SA 4.0 |
| アオウミガメ | [Tortuga verde (Chelonia mydas), San Pedro, Belice, 2025-12-17, DD 198.jpg](https://commons.wikimedia.org/wiki/File:Tortuga_verde_%28Chelonia_mydas%29%2C_San_Pedro%2C_Belice%2C_2025-12-17%2C_DD_198.jpg) | Diego Delso | CC BY-SA 4.0 |
| マダコ | [Octopus vulgaris 2.jpg](https://commons.wikimedia.org/wiki/File:Octopus_vulgaris_2.jpg) | Albert Kok | パブリックドメイン |
| マダコ | [Pulpo común (Octopus vulgaris), Parque natural de la Arrábida, Portugal, 2020-07-21, DD 42.jpg](https://commons.wikimedia.org/wiki/File:Pulpo_com%C3%BAn_%28Octopus_vulgaris%29%2C_Parque_natural_de_la_Arr%C3%A1bida%2C_Portugal%2C_2020-07-21%2C_DD_42.jpg) | Diego Delso | CC BY-SA 4.0 |
| ナンヨウマンタ | [Manta alfredi maldives.jpg](https://commons.wikimedia.org/wiki/File:Manta_alfredi_maldives.jpg) | TANAKA Juuyoh | CC BY 2.0 |
| ナンヨウマンタ | [Manta ray from Yap.jpg](https://commons.wikimedia.org/wiki/File:Manta_ray_from_Yap.jpg) | Bartek.cieslak | CC BY-SA 3.0 |
| クロウミウマ | [Hal - Hippocampus kuda - 4.jpg](https://commons.wikimedia.org/wiki/File:Hal_-_Hippocampus_kuda_-_4.jpg) | Emőke Dénes | CC BY-SA 4.0 |
| クロウミウマ | [Yellow seahorse in aquarium.jpg](https://commons.wikimedia.org/wiki/File:Yellow_seahorse_in_aquarium.jpg) | Lyn Gateley | CC BY 2.0 |
| トラフグ | [Fugu in Tank.jpg](https://commons.wikimedia.org/wiki/File:Fugu_in_Tank.jpg) | 記載なし | CC BY-SA 3.0 |
| トラフグ | [Takifugu rubripes Kamo aquarium2.jpg](https://commons.wikimedia.org/wiki/File:Takifugu_rubripes_Kamo_aquarium2.jpg) | Totti | CC BY-SA 4.0 |
| トラフグ | [Takifugu rubripes juvenile 2.jpg](https://commons.wikimedia.org/wiki/File:Takifugu_rubripes_juvenile_2.jpg) | Totti | CC BY-SA 4.0 |
| トラフグ | [Japanese pufferfish diving into the sand.jpg](https://commons.wikimedia.org/wiki/File:Japanese_pufferfish_diving_into_the_sand.jpg) | 要塞騎士 | CC BY-SA 4.0 |
| ハンドウイルカ | [Tursiops truncatus 01-cropped.jpg](https://commons.wikimedia.org/wiki/File:Tursiops_truncatus_01-cropped.jpg) | NASA | パブリックドメイン |
| ハンドウイルカ | [010 Atlantic bottlenose dolphin jumping at Pelican point Photo by Giles Laurent.jpg](https://commons.wikimedia.org/wiki/File:010_Atlantic_bottlenose_dolphin_jumping_at_Pelican_point_Photo_by_Giles_Laurent.jpg) | Giles Laurent | CC BY-SA 4.0 |
| ズワイガニ | [Chionoecetes opilio Kanikkokan.jpg](https://commons.wikimedia.org/wiki/File:Chionoecetes_opilio_Kanikkokan.jpg) | Totti | CC BY-SA 4.0 |
| ズワイガニ | [Chionoecetes opilio (FDA 250-2).jpg](https://commons.wikimedia.org/wiki/File:Chionoecetes_opilio_%28FDA_250-2%29.jpg) | U.S. Food and Drug Administration | パブリックドメイン |
| アオリイカ | [Calamar de arrecifes (Sepioteuthis lessoniana), Nosy Iranja, Madagascar, 2025-09-17, DD 134.jpg](https://commons.wikimedia.org/wiki/File:Calamar_de_arrecifes_%28Sepioteuthis_lessoniana%29%2C_Nosy_Iranja%2C_Madagascar%2C_2025-09-17%2C_DD_134.jpg) | Diego Delso | CC BY-SA 4.0 |
| アオリイカ | [Bigfin Reef Squid 2.jpg](https://commons.wikimedia.org/wiki/File:Bigfin_Reef_Squid_2.jpg) | Silke Baron | CC BY 2.0 |
| ゴマフアザラシ | [Phoca largha Bering Sea 1.jpg](https://commons.wikimedia.org/wiki/File:Phoca_largha_Bering_Sea_1.jpg) | jomilo75 | CC BY 2.0 |
| ゴマフアザラシ | [Spotted seal mother and pup in the Bering Sea.jpg](https://commons.wikimedia.org/wiki/File:Spotted_seal_mother_and_pup_in_the_Bering_Sea.jpg) | NOAA Fisheries | パブリックドメイン |
| ゴマフアザラシ | [PhocaLargha.jpg](https://commons.wikimedia.org/wiki/File:PhocaLargha.jpg) | Captain Budd Christman | パブリックドメイン |

## 解説の出典

解説の文書は [Theory.astro](Theory.astro) の「出典」にあります。
