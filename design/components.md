# 部品の組み立て

このサイトは UI フレームワークを入れていない。ページの部品は、マークアップを持つ `.astro` と、その要素を受け取って動かす TypeScript（クラスか関数）の組で作る。この文書は、すでにある部品から読み取った組の作り方である。見た目の決まりは [page.md](page.md)、入力の行の形は [input.md](input.md) にある。

## 組の例

| 部品（.astro） | 制御（TypeScript） | 制御の形 |
| --- | --- | --- |
| `components/ChoiceRow.astro` | `lib/ui/choice.ts` の `Choice` | 要素を渡して作るクラス |
| `components/Seg.astro` | `lib/ui/choice.ts` の `Choice` | 同上。`ChoiceRow` と同じクラスで、群の要素を渡す |
| `components/LedToggle.astro` | `lib/ui/toggle.ts` の `Toggle` | 同上 |
| `components/ParamRow.astro` | `lib/ui/param.ts` の `ParamGroup` | 同上。行をまとめて受ける |
| `components/StepTransport.astro` | `lib/ui/step-player.ts` の `StepClock` と `bindStepTransport` | 時計のクラスと、配線の関数 |
| データ構造の 4 ページの `.astro` | `lib/algo/ds-page.ts` の `DsPage` | ページの違いを hooks で受けるクラス |
| `components/Toast.astro` | `lib/ui/toast.ts` の `toast()` | 状態を持たない関数 |
| `components/FsButton.astro` | `lib/ui/fullscreen.ts` の `initFullscreen` | 要素と設定（`FsOptions`）を渡す関数 |
| `components/FloatPanel.astro`・`FloatButton.astro` | `lib/ui/float-panel.ts` の `bindFloatPanel` | パネルの `id` と設定（`FloatPanelOptions`）を渡す関数。運転の操作盤（`DriveFloat.astro`）はこのパネルに中身を入れる |
| `components/Transport.astro`・`TransportState.astro` | `lib/music/transport.ts` | 楽器のページの演奏の枠 |
| `components/InputPanel.astro`・`MonitorPanel.astro` | `lib/audio-input/input.ts` | 音声の入力の枠 |
| `components/RoomPanel.astro` | `lib/audio/room-panel.ts` の `bindRoom` | 楽器のページの残響の枠。音を AudioWorklet で作らないページは、`lib/audio/room-tail.ts` の応答を畳み込む。聴く位置の値と無効の切り替えは、ページの `ParamGroup` がコールバックで受ける |
| `components/WavePanel.astro` | `lib/acoustics/wave-view.ts` の `WaveView`、`lib/acoustics/wave-job.ts` の `WaveJobs`・`serveRender` | 楽器のページの音の波形の枠。描く `WaveView` と、Worker で音を作る `WaveJobs` に分ける。直前の音を受け取るページ（ヴァイオリン・トランペット）は `WaveView` だけを使う |
| `tools/timer555/Schematic.astro` | `tools/timer555/board/rig.ts` の `Rig` | ページ専用。`.astro` はキャンバス・操作する所・視点のボタンの置き場だけを出し、図はブラウザで描く |

## .astro が持つもの

- マークアップ、`id`、`data-*`、`aria-*` を持つ
- 初めの状態は、属性に書いて出す
  - 押した状態は `aria-pressed`、隠した状態は `data-off` など
  - `LedToggle` は `on` の Props で初めの `aria-pressed` を決め、LED の点灯は CSS が `aria-pressed` から決める
- 部品が使う CSS は、部品の側で決める
  - 共通の見た目は `styles/site.css` に置く（`.tg`・`.toast`・`.refs`）
  - その部品だけの CSS は `styles/` に置き、部品が import する（`FsButton.astro` の `fullscreen.css`、`HowSteps.astro` の `how.css`）
  - ページだけの見た目は `tools/<id>/style.css` に置き、ページが import する
    - ビルドでそのページの main（`data-tool="<id>"`）の中だけに効く。詳細度は変わらないので、main の中の共通の部品には当たる
    - 新しいクラス名にはページの接頭辞を付ける（DEVELOPMENT.md の「名前の衝突の検査」）
- `Props` の型を書き、Props で変えられる所と、変えられない所（固定の `id` など）を分ける
- ファイルの先頭のコメントに、制御側のパスを書く。制御側のコメントにも、この `.astro` の名前を書く
  - 例: `StepTransport.astro` の先頭に `lib/ui/step-player.ts` の `bindStepTransport`
- `.astro` の中に `<script>` を書かない。動かすスクリプトはページが読み込む（「置き場所」）
- 状態を持たない部品（`Cite.astro`・`Refs.astro`・`Busy.astro`・`ReadBar.astro`・`Row.astro`・`FilePick.astro`）は、組む制御側を持たなくてよい

## 制御側が持つもの

- 状態・イベント・保存を持つ。マークアップは作らず、`.astro` が出した要素を取って動かす
  - 要素は `$()`（`lib/ui/dom.ts`）で取る。ないときは例外にする。ビルド時に出した HTML には必ずあるはずだからである
- 形は、持つ状態で選ぶ
  - 状態を持つ: クラス。要素を受け取って作る（`new Choice(root, onChange)`）
  - 状態を要素の属性にしか持たない、つなぐだけ: `bind…` の関数（`bindStepTransport`）
  - 状態を持たない: 関数（`toast()`）
- ページごとに違う所は、コールバックで受ける
  - `StepClockHooks`・`StepTransportOpts`・`BusPlayerHooks`・`DsPageHooks`・`ClockOptions`・`FsOptions` のように、`…Hooks`・`…Opts`・`…Options` の型にまとめて渡す
  - `lib/` の部品は特定のページを知らない。ページの違いは、ページの `client.ts` が渡す
- DOM に触れない所は分けておく
  - `StepClock` は時計だけを持ち、再生ボタンの表示は `bindStepTransport` が持つ。時計は DOM なしでテストできる
- 保存はブラウザのストレージに `lib/ui/store.ts` で書く。キーは要素の `id` から作る（`Choice` は `c:<id>`）
  - 保存しない要素には `data-nosave` を付ける
- 押した状態は、要素の属性に書き戻す（`Toggle` は `aria-pressed` を切り替えるだけで、LED は CSS が点ける）。状態を 2 か所に持たない

## つなぎ方

制御側が `.astro` の要素を見つける方法は 3 つある。

| 方法 | 使う場面 | 例 |
| --- | --- | --- |
| `id` | 1 ページに 1 つだけ置く部品。`id` を部品の中で固定する | `StepTransport` の `#tp-pp`・`#tp-trk`、`Toast` の `#toast`、`DatePicker` の `#dp` |
| `id` を組み立てる | 1 ページに何本も置く行。`k` から `id` を作る | `ChoiceRow` の `p-<k>`・`n-<k>`・`t-<k>`。制御は `$('#p-<k>')` で行の根を取る |
| ルート要素を渡す | 部品の中の要素を、根からの相対で取る | `new Choice(root)`、`bindStepTransport(clock, opts, root)`、`BusPlayer` の `hooks.root` |

- 部品の中の要素は、`id` ではなく根からの相対のセレクタで取る
  - 例: `Choice` が行のメッセージを `:scope > .c-sub > .msg` で取る
- `data-*` は、要素ごとの値と目印に使う
  - 値: `data-v`（選択肢の値）、`data-k`
  - 動作の目印: `data-nosave`（保存しない）、`data-noreset`（既定値に戻す対象から外す）、`data-fold`（開閉の保存）
  - 揺れの検査の目印: `data-ph`・`data-shift`（[page.md](page.md)）
- 固定の `id` を持つ部品は、1 ページに 1 本だけ置ける。Props かコメントに「1 ページに 1 本」と書く
  - `StepTransport` と `Transport` は、どちらも `#tp-*` を使う。同じページには置かない

## 置き場所

| 場所 | 置くもの |
| --- | --- |
| `src/components/` | 複数のページが使う `.astro` の部品 |
| `src/lib/ui/` | 画面の部品の制御で、分野を持たないもの（`choice.ts`・`toggle.ts`・`step-player.ts`・`toast.ts`・`fullscreen.ts`・`param.ts`・`store.ts`） |
| `src/lib/<分野>/` | 分野だけで使う部品の制御（`lib/bus/player.ts`・`lib/music/transport.ts`・`lib/audio-input/input.ts`・`lib/algo/ds-page.ts`・`lib/geo/site.ts`） |
| `src/lib/page/` | ページ全体に効くもの（`tool-page.ts`・`cite.ts`・`credits.ts`・`chapter-page.ts`） |
| `src/lib/planet/page/` | 天体のページが共有する日時・描画の部品（`clock.ts` の `PageClock` など） |
| `src/lib/street/` | ラウンドアバウトと信号つき交差点の立体図。WebGL2 の描画（`scene-gl.ts`）・視点の操作（`view.ts`）・図の上の表示の位置（`overlay.ts`）・色（`colors.css`） |
| `src/tools/<id>/` | そのページだけの部品。入口の `client.ts`、`params.ts`、`style.css`、`Theory.astro`、`Schematic.astro` など |
| `src/pages/<id>.astro` | `ToolLayout` の中に部品を並べ、`<script>` で `tools/<id>/client` を読む |
| `src/gallery/` | 部品の見本のページ。公開するサイトには出ない（[DEVELOPMENT.md](../DEVELOPMENT.md#部品の見本)） |

- 読む向きは、ページ → 部品 → `lib/` の一方向にする。`lib/` は `.astro` を読まない
  - `.astro` は `lib/` の型と関数を読んでよい（`ParamDef`・`HowStep`・`gridSvg`・`cite()`）
- 1 つの部品を 1 つのクラスと組にできるなら、`lib/ui/` か分野の `lib/<分野>/` に置く。ページ 1 枚でしか使わないなら、`tools/<id>/` に置く
- 2 枚以上のページが同じ形を手で書き始めたら、`components/` と `lib/` へ上げる
- `lib/` と `components/` の import は別名（`@lib/…`・`@components/…`）で書く（[DEVELOPMENT.md](../DEVELOPMENT.md#import-の書き方)）

## 名前

- `.astro` は、パスカルケースの名詞で付ける（`ChoiceRow`・`StepTransport`）
- TypeScript のファイルはケバブケースにし、クラスはパスカルケースにする（`step-player.ts` の `StepClock`、`ds-page.ts` の `DsPage`）
- `.astro` とファイル名は一致しなくてよいが、先頭のコメントで必ず相手を指す
  - `ChoiceRow.astro` の相手は `choice.ts`、`ParamRow.astro` の相手は `param.ts`、`StepTransport.astro` の相手は `step-player.ts`、`PickMenu.astro` の相手は `pick-menu.ts`
- 配線の関数は `bind` に部品の名前を続ける（`bindStepTransport`・`bindEq`）
- ページの違いを受ける型は `<クラス名>Hooks`、`<名前>Opts`、`<名前>Options` のどれかにする。揺れているので、足すときは近い部品に合わせる
- 固定の `id` と CSS のクラスは、部品の短い接頭辞をそろえる（再生バーは `tp-`、日時の選択は `dp`・`dp-`、図の上のメニューは `pk`・`pk-`、観測地は `loc-`）
- ページだけのクラスは、ページの接頭辞で始める（adpcm は `adp-`）。接頭辞の表は `test/pages/class-prefix.ts`
- 行の `id` は `p-`（行）・`n-`（項目名）・`t-`（吹き出し）・`in-`（入力欄）・`u-`（単位）に `<k>` を続ける

## テスト

- 制御側のテストは `test/lib/<ファイル名>.test.ts` に置く（`step-player.test.ts`・`toggle.test.ts`・`toast.test.ts`）
  - テストは DOM のない環境で動く。要素の代わりに、使う属性とメソッドだけを持つ偽物を渡す（`toast.test.ts` の `#toast`）
  - `requestAnimationFrame` などは `vi.stubGlobal` で手回しにする（`step-player.test.ts`）
  - 時計のように DOM に触れない所は、偽物なしで試せる形に分けておく
- `.astro` の約束は、2 通りで確かめる
  - ソースを読んで検査する: 部品を使わず手書きしていないか（`test/lib/led-toggle.test.ts`）
  - Astro の container API で描いて検査する: `test/pages/` に置く（`test/pages/cite.test.ts` は全ページを描き、`Cite` の番号と `Refs` の `id` の対応を見る）
- 部品を足したときは、制御側のテストと、手書きに戻さないための検査を足す
- 部品と `site.css` のクラスは、部品の見本（`src/gallery/`）にも並べる。並べないなら `test/pages/gallery.test.ts` の表に理由を書く

## 組に当てはまらない部品

次の部品は、1 対 1 の組にならないが、意図した形である。

- `Collapsible.astro`・`Panel.astro`・`More.astro`・`PageTitle.astro`・`RelatedTools.astro`
  - 動作は `lib/page/tool-page.ts` の `initToolPage()` が、ページに 1 度だけまとめて受け持つ
  - 部品は `data-fold` などの目印だけを持つ
- `ShareButton.astro`・`ShareMenu.astro`
  - ツールのページは `PageTitle`、トップは `pages/index.astro` が 2 つを並べて置く。相手の `lib/page/share.ts` は、ビルド時に共有先のリンクと写す本文も作る
  - 位置と閉じ方は、リセットの確認（`PageTitle` の `#rstq`）と同じ `lib/page/title-pop.ts`
- `ToolLayout.astro`
  - ツールのページの枠で、`SiteLayout` に `PageTitle`・`RelatedTools`・`Toast` を足す
  - ページは `id` を渡し、ページ名は `data/tools.ts` の `t` から引く
  - 見出しの説明文は `slot="desc"`、入口のスクリプトは `<Fragment slot="script">` の中に書く
  - `initToolPage()` は呼ばない。呼ぶ時機がページごとに違い、`client.ts` の途中で呼ぶページがあるからである
  - 動作原理の枠（`Collapsible` と `Theory`）はページに残す。ページごとに違う並び（多くは `.tgrid`）の中に置くからである
- `Cite.astro`・`Refs.astro`・`Sources.astro`・`License.astro`
  - 動きを持たず、ビルド時に HTML を出すだけである。相手の `lib/page/cite.ts`・`lib/page/credits.ts` は、リンクの形と表の値だけを持つ
- `ReadBar.astro`・`Row.astro`・`FilePick.astro`
  - 枠と `id` だけを出す。読み値・行の中身・ファイルの読み込みは、ページの `client.ts` が `id` で引いて動かす
  - `Row` は、`ChoiceRow`（選択肢だけの行）にも `ParamRow`（数値の行）にも当たらない行の枠である。中身（`.c-val`・`.c-sub`・↺）は slot に書く
  - `FilePick` は `Row` の上に作り、`#p-file` を固定で持つので、1 ページに 1 本だけ置ける
- `layouts/SiteLayout.astro` の `<script is:inline>`
  - テーマと開閉を、描く前に戻すために、読み込みを待たずに動かす。描いたあとでは、ちらつきが出る

## 合わないもの

この規約に合わない既存の部品である。直すかどうかは、この文書とは別に決める。

| 部品 | 合わない所 |
| --- | --- |
| 再生バーの手書き（`pages/clustering.astro`・`convolution.astro`・`fft.astro`・`i2c.astro`・`image-resize.astro`・`piano-action.astro`・`spi.astro`・`transmission.astro`・`wire-heating.astro`） | `StepTransport` も `Transport` も使わず、`#tp-pp` などをページが手で書く。`i2c.astro`・`spi.astro` の再生バーは、`lib/bus/player.ts` の先頭のコメントが「`id` を合わせてページが持つ」と書く形である。同じ `#tp-*` の再生バーに、制御が 3 種類（`step-player.ts`・`music/transport.ts`・`bus/player.ts`）ある |
| しくみの工程の再生バーの手書き（`pages/pcm.astro`・`adpcm.astro`・`mp3.astro`・`vvvf.astro`） | `HowSteps` を使わず、工程のカードと `#how-pp`・`#how-prev`・`#how-trk` などをページが手で書く。制御は `lib/ui/how-player.ts` の `HowPlayer` がまとめ、`id` はページが合わせる。`#tp-*` の再生バーとは別のもの |
| 聴き比べの枠の手書き（`pages/pcm.astro`・`adpcm.astro`・`mp3.astro`） | 入力の枠（`#ls-src`・`#p-src`・`#ls-tab`・`#ls-file`・`#ls-rec`）・再生の枠（`#ls-pp`・`#ls-keys`・`#ls-wv`・`#ls-wc`）・計算中の表示（`#ls-busy`）の要素をページが手で書く。制御は `lib/audio-input/listen-source.ts` の `ListenSource`・`lib/audio/deck-panel.ts` の `DeckPanel`・`lib/audio/calc-loop.ts` の `CalcLoop` がまとめ、`id` はページが合わせる。`mp3.astro` は `DeckPanel` を使い、`ListenSource` と `CalcLoop` は使わない。マイクと周波数の行がなく、Worker へ渡す音の形と計算の順が違うので、入力の選択と計算の頼み方は `client.ts` が持つ。ファイルの入力（`lib/audio-input/listen-file.ts`）は pcm・adpcm と、鳴らし始めの予約（`lib/audio/play-on-pick.ts`）は pcm と共有する。予約はノイズ除去のページも使う |
| 日時の操作（`pages/moon.astro`・`jupiter.astro`・`saturn.astro`・`sunrise.astro`） | `lib/planet/page/clock.ts` の `PageClock` が使う `#nowbtn`・`#play`・`#tstep` を、ページが手で書く。「現在」のボタンのクラスも `.nowbtn`（月）と `.pn-nowbtn`（ほか）に分かれている。`DatePicker.astro` だけが部品になっている。日の出と日の入りは `PageClock` を使わず、`[data-now]`・`[data-play]`・`[data-sec]` のボタンを `client.ts` が動かす |
| `components/ToolCard.astro` | 部品の中に `<script>`（`scripts/card-motion.ts` の読み込み）を持つ。ほかの部品は持たない |
| `components/DatePicker.astro` | CSS を `@lib/ui/date-picker.css` から読む。ほかの部品の CSS は `styles/` にある |
| `components/InputPanel.astro`・`MonitorPanel.astro` | 先頭のコメントが相手を「`input.ts`」とだけ書き、パスを書かない |
