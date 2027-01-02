# 部品の組み立て

このサイトは UI フレームワークを入れていない。ページの部品は、マークアップを書いた `.astro` と、その要素を受け取って動かす TypeScript（クラスか関数）の組で作る。この文書はすでにある部品から読み取った組の作り方である。見た目の決まりは [page.md](page.md)、入力の行の形は [input.md](input.md) にある。

## 組の例

| 部品（.astro） | 制御（TypeScript） | 制御の形 |
| --- | --- | --- |
| `components/ChoiceRow.astro` | `lib/ui/choice.ts` の `Choice` | 要素を渡して作るクラス |
| `components/Seg.astro` | `lib/ui/choice.ts` の `Choice` | 同上。`ChoiceRow` と同じクラスで、グループの要素を渡す |
| `components/LedToggle.astro` | `lib/ui/toggle.ts` の `Toggle` | 同上 |
| `components/ParamRow.astro` | `lib/ui/param.ts` の `ParamGroup` | 同上。行をまとめて受け取る |
| `components/StepTransport.astro` | `lib/ui/step-player.ts` の `StepClock` と `bindStepTransport` | 時計のクラスと、配線の関数 |
| データ構造の 4 ページの `.astro` | `lib/algo/ds-page.ts` の `DsPage` | ページの違いを hooks で受け取るクラス |
| `components/Toast.astro` | `lib/ui/toast.ts` の `toast()` | 状態を持たない関数 |
| `components/FsButton.astro` | `lib/ui/fullscreen.ts` の `initFullscreen` | 要素と設定（`FsOptions`）を渡す関数 |
| `components/FloatPanel.astro`・`FloatButton.astro` | `lib/ui/float-panel.ts` の `bindFloatPanel` | パネルの `id` と設定（`FloatPanelOptions`）を渡す関数。運転の操作盤（`DriveFloat.astro`）はこのパネルに内容を入れる |
| `components/FigureNotes.astro` | `lib/ui/figure-notes.ts` の `FigureNotes` | 要素と、描き直しを頼む関数を渡して作るクラス。使い方は「図の要素の解説」にある |
| `components/Transport.astro`・`TransportState.astro` | `lib/music/transport.ts` | 楽器のページの「演奏」パネル |
| `components/InputPanel.astro`・`MonitorPanel.astro` | `lib/audio-input/input.ts` | 音声の入力とモニタのパネル |
| `components/RoomPanel.astro` | `lib/audio/room-panel.ts` の `bindRoom` | 楽器のページの残響のパネル。音を AudioWorklet で作らないページは、`lib/audio/room-tail.ts` の応答を畳み込む。聴く位置の値と無効の切り替えは、ページの `ParamGroup` がコールバックで受け取る |
| `components/WavePanel.astro` | `lib/acoustics/wave-view.ts` の `WaveView`、`lib/acoustics/wave-job.ts` の `WaveJobs`・`serveRender` | 楽器のページの音の波形のパネル。描画する `WaveView` と、Worker で音を作る `WaveJobs` に分ける。直前の音を受け取るページ（ヴァイオリン・トランペット）は `WaveView` だけを使う |
| `components/CircuitBoard.astro` | `lib/circuit/board/rig.ts` の `Rig` | 立体の回路図（[circuit-board.md](circuit-board.md)）。`.astro` が出力するのは、キャンバス・操作する部分・視点のボタンを置く要素だけで、図はブラウザで描く |

## .astro に書くもの

- マークアップ、`id`、`data-*`、`aria-*` を書く
- 初めの状態は属性に書いて出力する
  - オンの状態は `aria-pressed`、隠した状態は `data-off` など
  - `LedToggle` は `on` の Props で初めの `aria-pressed` を決め、LED の点灯は CSS が `aria-pressed` から決める
- 部品が使う CSS は部品の側で決める
  - 共通の見た目は `styles/site.css` に置く（`.tg`・`.toast`・`.refs`）
  - その部品だけの CSS は `styles/` に置き、部品が import する（`FsButton.astro` の `fullscreen.css`、`HowSteps.astro` の `how.css`）
  - ページだけの見た目は `tools/<id>/style.css` に置き、ページが import する
    - ビルドでそのページの main（`data-tool="<id>"`）の中だけに適用される。詳細度は変わらないので、main の中の共通の部品にもスタイルが当たる
    - 新しいクラス名にはページの接頭辞を付ける（DEVELOPMENT.md の「名前の衝突の検査」）
- `Props` の型を書き、Props で変えられるものと、変えられないもの（固定の `id` など）を分ける
- ファイルの先頭のコメントに、制御側のパスを書く。制御側のコメントにも、この `.astro` の名前を書く
  - 例: `StepTransport.astro` の先頭に `lib/ui/step-player.ts` の `bindStepTransport`
- `.astro` の中に `<script>` を書かない。動かすスクリプトはページが読み込む（「ファイルの置き場所」）
- 状態がない部品（`Cite.astro`・`Refs.astro`・`Busy.astro`・`ReadBar.astro`・`Row.astro`・`FilePick.astro`）は、組になる制御がなくてよい

## 制御側に書くもの

- 状態・イベント・保存を扱う。マークアップは作らず、`.astro` が出力した要素を取得して動かす
  - 要素は `$()`（`lib/ui/dom.ts`）で取得する。ないときは例外にする。ビルド時に出力した HTML には必ずあるはずだからである
- 形は状態の扱いで選ぶ
  - 状態がある: クラス。要素を受け取って作る（`new Choice(root, onChange)`）
  - 状態が要素の属性にしかなく、つなぐだけ: `bind…` の関数（`bindStepTransport`）
  - 状態がない: 関数（`toast()`）
- ページごとに違う処理はコールバックで受け取る
  - `StepClockHooks`・`StepTransportOpts`・`BusPlayerHooks`・`DsPageHooks`・`ClockOptions`・`FsOptions` のように、`…Hooks`・`…Opts`・`…Options` の型にまとめて渡す
  - `lib/` の部品には特定のページのことを書かない。ページの違いはページの `client.ts` が渡す
- DOM に触れない処理は分けておく
  - `StepClock` は時計だけを担当し、再生ボタンの表示は `bindStepTransport` が担当する。時計は DOM なしでテストできる
- 保存はブラウザのストレージに `lib/ui/store.ts` で書く。キーは要素の `id` から作る（`Choice` は `c:<id>`）
  - 保存しない要素には `data-nosave` を付ける
- オンの状態は、要素の属性に書き戻す（`Toggle` は `aria-pressed` を切り替えるだけで、LED は CSS が点灯させる）。状態を 2 か所に持たせない

## つなぎ方

制御側が `.astro` の要素を見つける方法は 3 つある。

| 方法 | 使う場面 | 例 |
| --- | --- | --- |
| `id` | 1 ページに 1 つだけ置く部品。`id` を部品の中で固定する | `StepTransport` の `#tp-pp`・`#tp-trk`、`Toast` の `#toast`、`DatePicker` の `#dp` |
| `id` を組み立てる | 1 ページにいくつも置く行。`k` から `id` を作る | `ChoiceRow` の `p-<k>`・`n-<k>`・`t-<k>`。制御は `$('#p-<k>')` で行のルート要素を取得する |
| ルート要素を渡す | 部品の中の要素を、ルート要素からの相対で取得する | `new Choice(root)`、`bindStepTransport(clock, opts, root)`、`BusPlayer` の `hooks.root` |

- 部品の中の要素は `id` ではなくルート要素からの相対のセレクタで取得する
  - 例: `Choice` が行のメッセージを `:scope > .c-sub > .msg` で取得する
- `data-*` は要素ごとの値とフラグに使う
  - 値: `data-v`（選択肢の値）、`data-k`
  - 動作のフラグ: `data-nosave`（保存しない）、`data-noreset`（既定値に戻す対象から外す）、`data-fold`（開閉の保存）
  - レイアウトシフトの検査で使うもの: `data-ph`・`data-shift`（[page.md](page.md)）
- `id` が固定の部品は 1 ページに 1 つだけ置ける。1 つしか置けないことを Props かコメントに書く
  - `StepTransport` と `Transport` は、どちらも `#tp-*` を使う。同じページには置かない

## ファイルの置き場所

| 場所 | 置くもの |
| --- | --- |
| `src/components/` | 複数のページが使う `.astro` の部品 |
| `src/lib/ui/` | 画面の部品の制御で、特定の分野に限らないもの（`choice.ts`・`toggle.ts`・`step-player.ts`・`toast.ts`・`fullscreen.ts`・`param.ts`・`store.ts`） |
| `src/lib/<分野>/` | 分野だけで使う部品の制御（`lib/bus/player.ts`・`lib/music/transport.ts`・`lib/audio-input/input.ts`・`lib/algo/ds-page.ts`・`lib/geo/site.ts`） |
| `src/lib/page/` | ページ全体に関わるもの（`tool-page.ts`・`cite.ts`・`credits.ts`・`chapter-page.ts`） |
| `src/lib/planet/page/` | 天体のページが共有する日時・描画の部品（`clock.ts` の `PageClock` など） |
| `src/lib/street/` | ラウンドアバウトと信号つき交差点の立体図。WebGL2 の描画（`scene-gl.ts`）・視点の操作（`view.ts`）・図の上の表示の位置（`overlay.ts`）・色（`colors.css`） |
| `src/lib/circuit/board/` | 立体の回路図（[circuit-board.md](circuit-board.md)） |
| `src/lib/circuit/carrier.ts`・`charts.ts`・`trace-chart.ts`・`net.ts` | 電子部品のページが共有する、電子と正孔の絵・波形のグラフ・回路の計算（[circuit-board.md](circuit-board.md)） |
| `src/lib/audio/demo-loop.ts`・`filtered-loop.ts` | 電子部品のページが共有する試聴。短い曲と、回路のフィルタに通す再生（`FilteredLoop`） |
| `src/lib/audio/struck-sound.ts`・`src/lib/music/struck-player.ts`・`src/lib/gfx/solid.ts` | 木琴と鉄琴とチューブラーベルが共有する、叩いて鳴らす楽器の部品。音の再生と残響（`StruckSound`）・曲の演奏の予約（`StruckPlayer`）・立体の部品の形と行列（`Solid`）。`Solid` はドラムセットも使う |
| `src/lib/gfx/rods.ts`・`src/lib/gfx/figure-marks.ts`・`src/lib/ui/zoom-steps.ts` | 液晶と有機EL が共有する、画面から分子まで拡大する図の部品。分子の立体図（`Stack`）、縁取りのある文字と長さの目盛り（`text`・`bar`）、段で止まる拡大の操作（`Steps`）。白熱電球も文字・目盛り・拡大の操作を使う |
| `src/lib/street/car-geo.ts`・`car-mesh.ts` | ABS とカーブと緩和曲線の車の形（車体・車輪） |
| `src/tools/<id>/` | そのページだけの部品。エントリポイントの `client.ts`、`params.ts`、`style.css`、`Theory.astro`、`Schematic.astro` など |
| `src/pages/<id>.astro` | `ToolLayout` の中に部品を並べ、`<script>` で `tools/<id>/client` を読み込む |
| `src/gallery/` | 部品の見本のページ。公開するサイトには含まれない（[DEVELOPMENT.md](../DEVELOPMENT.md#部品の見本)） |

- import の向きはページ → 部品 → `lib/` の一方向にする。`lib/` は `.astro` を import しない
  - `.astro` は `lib/` の型と関数を import してよい（`ParamDef`・`HowStep`・`gridSvg`・`cite()`）
- 1 つの部品を 1 つのクラスと組にできるなら、`lib/ui/` か分野の `lib/<分野>/` に置く。1 つのページでしか使わないなら、`tools/<id>/` に置く
- 2 つ以上のページで同じ形を手で書き始めたら、`components/` と `lib/` へ移す
- `lib/` と `components/` の import はエイリアス（`@lib/…`・`@components/…`）で書く（[DEVELOPMENT.md](../DEVELOPMENT.md#import-の書き方)）

## 名前

- `.astro` の名前は、パスカルケースの名詞にする（`ChoiceRow`・`StepTransport`）
- TypeScript のファイルはケバブケースにし、クラスはパスカルケースにする（`step-player.ts` の `StepClock`、`ds-page.ts` の `DsPage`）
- `.astro` と TypeScript のファイル名は一致しなくてよいが、先頭のコメントに必ず相手の名前を書く
  - `ChoiceRow.astro` の相手は `choice.ts`、`ParamRow.astro` の相手は `param.ts`、`StepTransport.astro` の相手は `step-player.ts`、`PickMenu.astro` の相手は `pick-menu.ts`
- つなぐ関数は `bind` に部品の名前を続ける（`bindStepTransport`・`bindEq`）
- ページの違いを受け取る型は `<クラス名>Hooks`、`<名前>Opts`、`<名前>Options` のどれかにする。名前が統一されていないので、追加するときは近い部品に合わせる
- 固定の `id` と CSS のクラスは、部品の短い接頭辞をそろえる（再生バーは `tp-`、日時の選択は `dp`・`dp-`、図の上のメニューは `pk`・`pk-`、観測地は `loc-`）
- ページだけのクラスはページの接頭辞で始める（adpcm は `adp-`）。接頭辞の表は `test/pages/class-prefix.ts`
- 行の `id` は `p-`（行）・`n-`（項目名）・`t-`（吹き出し）・`in-`（入力欄）・`u-`（単位）に `<k>` を続ける

## テスト

- 制御側のテストは `test/lib/<ファイル名>.test.ts` に置く（`step-player.test.ts`・`toggle.test.ts`・`toast.test.ts`）
  - テストは DOM のない環境で動く。要素の代わりに、使う属性とメソッドだけがある偽物を渡す（`toast.test.ts` の `#toast`）
  - `requestAnimationFrame` などは `vi.stubGlobal` で差し替え、テストから 1 コマずつ進める（`step-player.test.ts`）
  - 時計のように DOM に触れない処理は、偽物なしでテストできる形に分けておく
- `.astro` の決まりは 2 通りで確認する
  - ソースを読んで検査する: 部品を使わず手で書いていないか（`test/lib/led-toggle.test.ts`）
  - Astro の Container API で描画して検査する: `test/pages/` に置く（`test/pages/cite.test.ts` は全ページを描画し、`Cite` の番号と `Refs` の `id` の対応を確認する）
- 部品を追加したときは、制御側のテストと、手書きに戻っていないかの検査を追加する
- 部品と `site.css` のクラスは、部品の見本（`src/gallery/`）にも並べる。並べないなら `test/pages/gallery.test.ts` の表に理由を書く

## 組に当てはまらない部品

次の部品は 1 対 1 の組にならないが、意図した形である。

- `Collapsible.astro`・`Panel.astro`・`More.astro`・`PageTitle.astro`・`RelatedTools.astro`
  - 動作は `lib/page/tool-page.ts` の `initToolPage()` が、ページで 1 度だけまとめて設定する
  - 部品に付けるのは `data-fold` などのフラグだけである
- `ShareButton.astro`・`ShareMenu.astro`
  - ツールのページは `PageTitle`、トップは `pages/index.astro` が 2 つを並べて置く。相手の `lib/page/share.ts` は、ビルド時に共有先のリンクとコピーする本文も作る
  - 位置と閉じ方は、リセットの確認（`PageTitle` の `#rstq`）と同じ `lib/page/title-pop.ts`
- `ToolLayout.astro`
  - ツールのページのレイアウトで、`SiteLayout` に `PageTitle`・`RelatedTools`・`Toast` を追加する
  - ページは `id` を渡し、ページ名は `data/tools.ts` の `t` から取得する
  - 見出しの説明文は `slot="desc"`、エントリポイントのスクリプトは `<Fragment slot="script">` の中に書く
  - `initToolPage()` は呼び出さない。呼び出すタイミングがページごとに違い、`client.ts` の途中で呼び出すページがあるからである
  - 動作原理のパネル（`Collapsible` と `Theory`）はページに残す。ページごとに違う並び（多くは `.tgrid`）の中に置くからである
- `Cite.astro`・`Refs.astro`・`Sources.astro`・`License.astro`
  - 動きはなく、ビルド時に HTML を出力するだけである。相手の `lib/page/cite.ts`・`lib/page/credits.ts` にあるのは、リンクの形と表の値だけである
- `ReadBar.astro`・`Row.astro`・`FilePick.astro`
  - 外側の要素と `id` だけを出力する。表示する値・行の内容・ファイルの読み込みは、ページの `client.ts` が `id` で要素を取得して動かす
  - `Row` は、`ChoiceRow`（選択肢だけの行）にも `ParamRow`（数値の行）にも当てはまらない行の外側の要素である。内容（`.c-val`・`.c-sub`・↺）は slot に書く
  - `FilePick` は `Row` の上に作り、`id` が `#p-file` に固定されているので、1 ページに 1 つだけ置ける
- `layouts/SiteLayout.astro` の `<script is:inline>`
  - テーマと開閉を描画の前に復元するため、ほかの読み込みを待たずに実行する。描画の後ではちらつく

## 合わないもの

この決まりに合わない既存の部品である。修正するかどうかはこの文書とは別に決める。

| 部品 | 合わない点 |
| --- | --- |
| 再生バーの手書き（`pages/clustering.astro`・`convolution.astro`・`fft.astro`・`i2c.astro`・`image-resize.astro`・`one-wire.astro`・`piano-action.astro`・`spi.astro`・`transmission.astro`・`uart.astro`・`wire-heating.astro`） | `StepTransport` も `Transport` も使わず、`#tp-pp` などをページに直接書く。`i2c.astro`・`one-wire.astro`・`spi.astro`・`uart.astro` の再生バーは、`lib/bus/player.ts` の先頭のコメントに「`id` を合わせてページが持つ」とある形である。同じ `#tp-*` の再生バーに、制御が 3 種類（`step-player.ts`・`music/transport.ts`・`bus/player.ts`）ある |
| しくみの工程の再生バーの手書き（`pages/pcm.astro`・`adpcm.astro`・`mp3.astro`・`vvvf.astro`） | `HowSteps` を使わず、工程のカードと `#how-pp`・`#how-prev`・`#how-trk` などをページに直接書く。制御は `lib/ui/how-player.ts` の `HowPlayer` がまとめ、`id` はページが合わせる。`#tp-*` の再生バーとは別のもの |
| 聴き比べのパネルの手書き（`pages/pcm.astro`・`adpcm.astro`・`mp3.astro`） | 入力のパネル（`#ls-src`・`#p-src`・`#ls-tab`・`#ls-file`・`#ls-rec`）・再生のパネル（`#ls-pp`・`#ls-keys`・`#ls-wv`・`#ls-wc`）・計算中の表示（`#ls-busy`）の要素をページに直接書く。制御は `lib/audio-input/listen-source.ts` の `ListenSource`・`lib/audio/deck-panel.ts` の `DeckPanel`・`lib/audio/calc-loop.ts` の `CalcLoop` がまとめ、`id` はページが合わせる。`mp3.astro` は `DeckPanel` を使い、`ListenSource` と `CalcLoop` は使わない。マイクと周波数の行がなく、Worker へ渡す音の形と計算の順が違うので、入力の選択と計算の依頼は `client.ts` が処理する。ファイルの入力（`lib/audio-input/listen-file.ts`）は pcm・adpcm と、鳴らし始めの予約（`lib/audio/play-on-pick.ts`）は pcm と共有する。予約はノイズ除去のページも使う |
| 日時の操作（`pages/moon.astro`・`jupiter.astro`・`saturn.astro`・`sunrise.astro`） | `lib/planet/page/clock.ts` の `PageClock` が使う `#nowbtn`・`#play`・`#tstep` を、ページに直接書く。「現在」のボタンのクラスも `.nowbtn`（月）と `.pn-nowbtn`（ほか）に分かれている。`DatePicker.astro` だけが部品になっている。日の出と日の入りは `PageClock` を使わず、`[data-now]`・`[data-play]`・`[data-sec]` のボタンを `client.ts` が動かす |
| `components/ToolCard.astro` | 部品の中に `<script>`（`scripts/card-motion.ts` の読み込み）がある。ほかの部品にはない |
| `components/DatePicker.astro` | CSS を `@lib/ui/date-picker.css` から読み込む。ほかの部品の CSS は `styles/` にある |
| `components/InputPanel.astro`・`MonitorPanel.astro` | 先頭のコメントに相手を「`input.ts`」とだけ書き、パスを書いていない |

## 図の要素の解説

canvas で描いた図の要素に名前を付け、押すとその要素の解説を表示する部品である。左上の「解説」で表示と非表示を切り替える。渡すデータだけで動き、図の種類には依存しない。

ページは次の 2 つを渡す。

| 型 | 中身 | 渡すとき |
| --- | --- | --- |
| `Note` | 要素の `id`・名前・文（1〜3 文） | 図の内容が変わったとき |
| `Spot` | 要素の `id` と、名前の位置 `at`・線を引く先 `to`・押せる形 `shape` | 描くたび |

```ts
const notes = new FigureNotes($('#lcd-zoom-note'), () => loop.start());
function draw(dt: number): boolean {
  notes.set(NOTES); // 同じ配列なら何もしない
  const moving = notes.step(dt);
  const area = notes.area(w, h); // 解説の文に隠れない範囲
  // area の中央に図を描く
  notes.place(spots);
  notes.paint(g); // 名前の線と縁取り
  return moving;
}
```

- `.astro` は、図の canvas を重ねた要素（`position: relative`）の中に置く
- `set` は `place` より先に呼ぶ。後にすると、名前のボタンがまだないので表示されない
- `place` には、いま図に見えている要素だけを渡す。渡さない要素は前後の送りだけで読める
- 図を押したときは `at` で要素の `id` を調べ、`show` に渡す。`Spot` は手前にあるものから順に並べる
- 解説を消している間は `always` を付けない要素に丸い目印を出す。目印は `dot` の位置に置く。省くと `to`、それもなければ `at` を使う
- `at` を省いた `Spot` は押せる形だけになる。同じ `id` の形がいくつもあるときに使う
- 文は幅 860 px 以上の図では左上、それより狭い図では下に表示する。`area` がその分を除いた範囲を返す
- 見た目は `lib/ui/figure-notes.css` にあり、部品が読み込む。図は暗いものとする
