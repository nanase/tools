# ホワイトバランスの写真の作り方

ホワイトバランスのページの場面のうち、次の 6 つは画像生成で作った写真から作ります。ほかの場面は、コードで形と材質を描いています。

| 場面 | ファイル | 手直し |
| --- | --- | --- |
| 食卓 | [table.jpg](../../../public/white-balance/table.jpg) | なし |
| 洗面所 | [washroom.jpg](../../../public/white-balance/washroom.jpg) | タイルと戸の青を強める |
| ケーキ | [cake.jpg](../../../public/white-balance/cake.jpg) | クリームや布に残る色を抜く |
| 夜の書斎 | [study.jpg](../../../public/white-balance/study.jpg) | なし |
| 部屋 | [room.jpg](../../../public/white-balance/room.jpg) | なし |
| カフェ | [cafe.jpg](../../../public/white-balance/cafe.jpg) | なし |

ページは写真の明暗と色差から、点ごとに材質・陰影・鏡面の光を決めます（[surface.ts](scenes/surface.ts)）。写真の色はそのまま出さず、選んだ光の分光から計算し直します。

## 作り直し

```sh
bun run data:white-balance-photos <置き場> [id ...]
```

置き場はリポジトリの外のディレクトリで、元の写真 `<id>.png` を置きます。元の写真はリポジトリに入れません。縮小に ffmpeg を使います。手直しの中身は [scripts/white-balance-photos.ts](../../../scripts/white-balance-photos.ts) にあります。

場面を足すときは、次の順に進めます。

1. 下の指示文にならって写真を生成し、置き場に `<id>.png` として置く
2. スクリプトの `PHOTOS` に id を足し、要るなら `TWEAKS` に手直しを書く
3. スクリプトを動かし、`public/white-balance/<id>.jpg` を作る
4. 場面のファイルで `surface('<id>', …)` を呼び、白い物や光る物の範囲を書く

## 元の写真

- 作り方: Codex の組み込みの画像生成（`image_gen`）
- 作った日: 2026-12-14
- 大きさ: 約 1,580×1,000。スクリプトが 800×500 に縮める

指示文は、どの場面も次の共通の前置きのあとに、半角スペースを挟んで場面ごとの文を続けたものです。

```text
Use case photorealistic-natural. Create a single 1600x1000 landscape full bleed REAL color photograph, a material reference for a white balance teaching tool. Genuine detail, editorial Japanese lifestyle magazine still life shot on a 50mm lens, natural dynamic range, subtle falloff, tactile textures, truly photographic, no CGI, no illustration. Everything is white-balanced to NEUTRAL, neutral white objects, true natural local colors, no cast, no tint or filters. No people, no letters, no writing, no logos, no labels, no graphics. Allow bottom 16% to be empty foreground tabletop or cabinet.
```

### 食卓（table）

```text
Slightly elevated view close on a warm light oak dining table. Center foreground a shallow round white porcelain plate with one red apple with stem, one orange and one bright yellow lemon. Just to the right a cobalt blue glazed pottery coffee mug, handle to right. To the LEFT laid flat on the table a clearly visible large blank white rectangular sheet of matte paper, tilted a little, completely separate from plate. In the background at far right a featureless plain uniform medium neutral gray photographic gray card propped up vertically on a tiny wooden stand. At far left a small terracotta plant pot with green leaves. Softly defocused warm gray plaster wall background. Beautiful raking diffused light from upper left, soft shadows.
```

### 洗面所（washroom）

```text
Straight on detail photograph of a washbasin in a small Japanese bathroom. Rich saturated azure blue glazed square tiles with fine grouting cover entire background wall, navy cabinet doors below white counter. Blue is overwhelmingly dominant. Centered white vessel sink, chrome faucet, lower edge of round mirror cropped above. On left on countertop a coral ceramic toothbrush tumbler containing two real toothbrushes green and yellow handles, bristles up, clearly standing inside cup. A small yellow rubber duck on right. On right wall a prominent pure bright white cotton hand towel folded neatly draped on chrome rail, small red stripe near hem. Soft daylight from the left.
```

### ケーキ（cake）

```text
Birthday still life at night, intimate close, dark charcoal background. Center a round white frosted strawberry shortcake on a simple white platter on a neutral linen tablecloth. A broad expanse of plain white whipped cream on front vertical side. Five small lit striped birthday candles, beautiful luminous flames, icing rosettes and fresh strawberries on top. Cake fills half photo width. On left a small navy gift box with gold ribbon. On right a realistic clear small glass of orange juice. Lit by candles with soft fill, dramatic but corrected white balance so the cake is white, no yellow cast.
```

### 夜の書斎（study）

```text
Straight on slightly elevated view of a real wooden desk in a dark study at night. LEFT a modern slim black computer monitor turned on showing a bright white screen with a softly blurred document, white keyboard and mouse in front. RIGHT an elegant illuminated dark green metal anglepoise task lamp shining down, stack of books and a burnt orange ceramic mug of coffee with curved handle on right, reflecting the lamp. IMPORTANT two separate large blank sheets of white paper laid flat side by side with a gap, one on the left foreground directly in front of keyboard lit by the screen, one in right foreground below lamp with a pencil along its right edge. Both sheets well visible centered at 72% image height. Only light from screen and lamp, BOTH white light, dark wall.
```

### 部屋（room）

```text
Home interior still life, slightly elevated view across a honey oak table in a cozy minimalist Japanese apartment. Large bright daylight window at left behind table, switched-on ivory linen table lamp at right, a small framed landscape on plaster wall. At center on table a beautiful deep blue glossy ceramic mug with handle facing right reflecting window, flanked by red apple and orange. Behind it a vase of eucalyptus and a few stacked books. IMPORTANT two large separate rectangular blank white sheets of matte paper laid flat on table in foreground, one far left under window, one far right lit by lamp, with wide empty gap between the sheets. Both sheets well visible centered at 72% image height. Balanced soft light, lamp also shines white.
```

### カフェ（cafe）

```text
Close appetizing food photograph in a cozy vintage Japanese kissaten cafe. LEFT a triangular slice of fluffy Japanese strawberry shortcake on a generous white china dessert plate with a shiny silver dessert fork beside it. RIGHT a tall clear soda fountain glass with bright emerald green melon cream soda, ice cubes, carbonation bubbles, a pale scoop of vanilla ice cream with one red cherry and a red straw. Glass sits on an OVERSIZED pure white round paper coaster with a wide exposed white area around bottom of glass. Both on a rich walnut cafe table with plate and coaster entirely in frame, centers at 70% image height. Softly blurred background with bright daylight window on left, glowing small green pendant lamp on upper right. Daylight left and lamp right both neutral white.
```
