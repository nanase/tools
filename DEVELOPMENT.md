# 開発の手引き

Astro と TypeScript で作っています。UI のフレームワークは使いません。見た目と動作は [design/](design/README.md) の決定に従います。

## コマンド

| コマンド | 内容 |
| --- | --- |
| `bun run dev` | 開発サーバを起動する（<http://localhost:4321/tools/>） |
| `bun run build` | `dist/` へビルドする |
| `bun run preview` | ビルド結果をブラウザで確認する |
| `bun run check` | 型を検査する（astro check） |
| `bun run lint` | Biome で検査する。`lint:fix` で自動修正する |
| `bun run test` | Vitest でテストする |
| `bun run coverage` | テストの網羅率を測る |
| `bun run dist-diff` | ビルドした HTML を変更の前後で比較する |
| `bun run behavior` | ページの振る舞いを変更の前後で比較する |
| `bun run layout` | 全ページを開き、はみ出し・重なり・文字の切れなどのレイアウト崩れを探す |
| `bun run wording` | 日本語の文言から、使わない語と多すぎる読点を探す（下の「文言の書き方と検査」） |
| `bun run local-checks` | 変更から検査の範囲を決めてレイアウト崩れの検査を実行し、PR 本文に貼る記録を出力する（下の「ローカルの検査の記録」） |
| `bun run shot-diff` | 改修の前後でページと部品の見本を撮影し、差のある部分を一覧にする（下の「前後の画像比較」） |
| `bun run data:<名前>` | リポジトリに入れるデータや画像を作り直す（下の「データを作るスクリプト」） |

Astro と Vitest は、mise でインストールした Node で動きます。Node のバージョンは `.mise.toml` で決まります。PATH に別のバージョンの Node があっても使わず、バージョンが違うときはエラーで止まります。しくみは [scripts/node.ts](scripts/node.ts) にあります。

曲・地図・衛星などのデータを作り直すコマンドは、各ページの `src/tools/<id>/SOURCES.md` にあります。曲を修正する手順は [docs/scores.md](docs/scores.md) にあります。

## import の書き方

`src/lib/` と `src/components/` のファイルを別の階層から読み込むときは、エイリアスで書きます。`../../lib/` のような相対パスは使いません。

```ts
import { clamp } from '@lib/math';
import Panel from '@components/Panel.astro';
```

- エイリアスは `tsconfig.json` の `paths` に定義している。Astro・`astro check`・Vitest はこの定義で解決する
- 同じフォルダの `./` と、`src/lib/` の中どうしの相対パスはそのまま使う
- `src/` で相対パスの `lib/`・`components/` を読み込むと、`bun run lint` がエラーにする（`noRestrictedImports`）
- `test/` と `scripts/` では、エイリアスではなく `../src/lib/…` のような相対パスで読み込む
- ほかのページの `src/tools/<id>/` は読み込まない
  - 2 ページ以上で使うものは `src/lib/` か `src/components/` へ移す
  - 読み込むと `bun run test` が失敗する（[test/lib/tool-imports.test.ts](test/lib/tool-imports.test.ts)）
  - 例外はカードの図柄の `tools/<id>/card-<キー>.ts` で、図柄を集めるファイルだけが読み込む

## CI と公開

GitHub Actions（[.github/workflows/ci.yml](.github/workflows/ci.yml)）が、PR と main への push のたびに lint・型検査・テスト・ビルドを別々のジョブで並列に実行します。必須のチェック `check` は、4 ジョブの結果をまとめるジョブです。

ブラウザを使う重い検査は CI では実行しません。ローカルで実行した記録を、別のワークフローが照合します（下の「ローカルの検査の記録」）。main へ push すると、ビルド結果を GitHub Pages に公開します。

テストは `--shard` で 2 つのジョブに分け、ファイル単位で振り分けます。1 つのファイルが全体の所要時間を左右しないよう、重いテストは describe の単位で `<名前>-<部分>.test.ts` に分けます。共通の準備は `<名前>-helpers.ts` に置きます。

依存パッケージの更新は、[Renovate](https://docs.renovatebot.com/) が PR にします。

- 設定は [renovate.json](renovate.json)
- TypeScript は 6 系、Node は v26 系に留める
- 自動ではマージしない
- 公開直後の乗っ取られたバージョンを避けるため、公開から 3 日たつまで更新しない
  - Renovate の PR は [renovate.json](renovate.json) の設定で待つ。Node は公開日に時刻の情報がないので 4 日待つ
  - `bun.lock` に新しく入れるバージョンは [bunfig.toml](bunfig.toml) で制限する
    - ローカルの `bun install`・`bun add` にも適用される。すでにロックしたバージョンはそのまま使う
  - 脆弱性の警告を受けて Renovate が作る PR は、3 日待たない
    - 公開から 3 日たっていない修正版が必要なときは、`bun.lock` の更新に失敗することがある
    - 急ぐときは PR のブランチで `bun update <パッケージ名>@<修正版> --minimum-release-age=0` を実行する
    - `git diff -- package.json bun.lock` で、修正版以外のバージョンが入っていないことを確認してからコミットする
- Renovate の PR は、ローカルに取り込む前に差分を確認する（下の「Renovate・外部の PR を取り込む前の確認」）

## PR を出す前に実行する検査

CI はサイト全体を壊す変更が main に入るのを防ぐ最後の手段です。ローカルで実行できる検査は時間がかかってもローカルで実行します。CI が通ってもローカルの検査は省けません。

変更に応じて、次の順に実行します。内容と引数は各節にあります。

1. 変更する前に、比較の基準になる記録を main で取る
   - CSS を組み直すか、共通の CSS や部品（`src/styles/`・`src/components/`・`src/layouts/`・`src/lib/ui/`）を変えるとき: `bun run style save <保存先>`（「計算後スタイルの記録」）
   - 画面を動かすコード（`client.ts` など）を組み直すとき: `bun run behavior save <保存先>`（「振る舞いの記録」）
   - 出力を変えないはずのリファクタリングのとき: `bun run dist-diff save <保存先>`（「出力 HTML の比較」）
   - 上の 3 つは main でビルドしてから記録する
   - 音の配線を組み直すとき: 開発サーバを起動して `bun run audio-golden save <保存先>`（「音の出力の記録」）
2. `bun.lock` か `.mise.toml` が変わったら、`mise install`、`bun install --frozen-lockfile` の順に実行し、ツールと依存パッケージのバージョンをそろえる
3. どの変更でも、変更した後に `bun run lint`・`bun run check`・`bun run test` を実行する
   - 日本語を書いたら `bun run wording --changed` も実行する（「文言の書き方と検査」）
4. 手順 1 で記録したものは作業のブランチで比較する。差が意図したものだけかを確認する
   - `style`・`behavior`・`dist-diff` は、作業のブランチでビルドし直してから比較する
   - 新しいページを追加したら「レイアウトシフト」を、音を鳴らすページなら「音の大きさ」も確認する
5. コミットしてから `bun run local-checks` を実行し、出力された記録を PR 本文に貼る（「ローカルの検査の記録」）
   - 文書だけの変更でも実行する。検査の対象がなければ、検査を実行せずに記録だけを出力する
   - PR を出した後に push したら、`bun run local-checks --update-pr` で記録を差し替える
6. 見た目が変わる PR では、`bun run shot-diff` で前後を撮影し、出力された一覧をユーザー（サイトの持ち主）に見てもらう（「前後の画像比較」）
   - 既定の範囲は local-checks の範囲に入るページと、部品の見本。折りたたみを開いた後も撮影する
   - 既定では撮影しない状態（a・b・メニュー。「レイアウト崩れの検査」を参照）と配色は、変更が影響するなら `--state`・`--scheme` で撮影する
     - どちらも既定を置き換える。既定の分も撮影するなら並べて渡す（`--state 既定,開,メニュー`）
   - 見てもらった範囲（コミット・ページ・幅・配色・状態）を、PR 本文の「確認」に書く
   - ユーザーの承認は要らない。差が意図したものかを見てもらう

## Renovate・外部の PR を取り込む前の確認

Renovate や外部の人の PR をローカルに取り込むと、`bun install`・`bun run` で PR のコードが実行されます。Renovate の PR でも、依存パッケージの乗っ取りで不正なコードが入ることがあります。取り込む前に差分だけを読み、次の項目を確認します。

不審な点が 1 つでもあれば、取り込まず、何も実行せずにユーザーに判断を仰ぎます。

### 取り込む前にしないこと

次の操作では PR のコードが実行されることがあるので、確認が終わるまでしません。

- `gh pr checkout` や、PR のブランチの作業ツリーへのチェックアウト
  - mise を有効にしたシェルでは、作業ツリーに入ると PR の `.mise.toml` が読み込まれる
- `bun install`（`bun run local-checks` も、レイアウト崩れの検査を実行するときに呼び出す）
  - リポジトリのルートにある `package.json` の `preinstall`・`postinstall`・`prepare` などが実行される
- `bun run local-checks --dry-run` を含む、すべての `bun run`
  - `scripts/`・`test/`・設定ファイル（`astro.config.ts`・`vitest.config.ts` など）・`.astro` のフロントマターは、PR のものが実行される
  - bun は `.env` を自動で読み込む

差分は作業ツリーにチェックアウトせずに読みます。取得したコミットの ID を記録し、確認にも取り込みにもその ID を使います。`FETCH_HEAD` はほかの `git fetch` で書き換わるので、記録せずに使いません。

```sh
git fetch origin main                                            # 比較する main を更新する
git fetch origin pull/<番号>/head && git rev-parse FETCH_HEAD   # 表示された ID を記録する
gh pr view <番号> --json author,headRefOid,title                # headRefOid が記録した ID と同じか
git log --format='%h %an <%ae>' origin/main..<ID>               # コミットと作者
git diff --name-status origin/main...<ID>                       # 変わったファイルの一覧
git diff origin/main...<ID> -- bun.lock                         # ファイルを絞って読む
```

`headRefOid` が記録した ID と違えば、PR が途中で更新されています。取得からやり直します。

### 確認する項目

次の項目を、PR の差分で確認します。外部の PR では差分のすべてのファイルを読み、下の項目は特に注意して見ます。

- PR を出した人とコミット
  - Renovate の PR は、PR の作者（`author.login`）が `app/renovate` で、すべてのコミットの作者が `renovate[bot]` かを確認する
  - 作者が合っていても差分の確認は省かない
- 変わったファイルの一覧が、PR のタイトルや本文に書かれた更新の内容と合っているか
  - Renovate の PR で変わるファイルの目安
    - npm パッケージの更新: `package.json`・`bun.lock`
    - Node・bun の更新: `.mise.toml`。bun は `package.json` の `packageManager` も
    - GitHub Actions の更新: `.github/` の `uses:` の行
  - 目安にないファイルが変わっていれば、理由が分かるまで取り込まない
- `package.json`
  - 更新後のバージョンが、PR のタイトルや本文のバージョンと合っているか
  - `scripts` の変更。特に `preinstall`・`install`・`postinstall`・`prepare` は `bun install` で実行される
  - `trustedDependencies` の追加・変更・削除（下の「依存のインストール時のスクリプト」）
    - 項目ごと削除すると、bun に組み込まれた許可リストがまた使われる
  - `patchedDependencies` と、対応する `.patch` の追加と変更。取得元とバージョンが同じでも、依存パッケージの内容を変えられる
  - 依存パッケージの取得元が、npm のバージョンの範囲以外（`git+`・`github:`・`https:`・`file:`・`link:` など）になっていないか
- `bun.lock`
  - 新しく入ったパッケージの名前
    - 増えていれば、更新したパッケージが新しく使い始めたものとして説明がつくかを確認する
  - 取得元。npm から取得するパッケージは、各行の 2 つ目の値が `""` になる
    - URL や `git`・`github`・tarball の取得元が入っていれば不審とみなす
  - `trustedDependencies` の追加・変更・削除
  - バージョンが同じなのに `sha512-` の値だけが変わった行
  - 新しいバージョンの公開から 3 日たっているか。`bun pm view <名前> time` でバージョンごとの公開日が分かる
    - `bun install --frozen-lockfile` は `bunfig.toml` の `minimumReleaseAge` を適用せず、`bun.lock` のバージョンをそのままインストールする
    - 3 日たっていなければ、脆弱性の修正版でもユーザーに判断を仰ぐ
- `bunfig.toml`・`.npmrc`・`renovate.json`
  - `minimumReleaseAge` を削除する変更・短くする変更と、`minimumReleaseAgeExcludes` の追加
  - 取得元（registry）の変更、`preload` と `[install.security]` の `scanner` の追加、スクリプトの実行に関わる設定（`ignoreScripts` など）の変更
  - `.npmrc` は今はない。追加されていれば不審とみなす
- `.env`・`.env.*` と mise の設定
  - `.env` は今はない。追加されていれば不審とみなす
  - `.mise.toml` に、バージョンの行のほかに `[env]`・`[hooks]`・`[tasks]` などが追加されていないか
  - ほかの名前の mise の設定ファイル（`mise.toml`・`.mise/` など）が追加されていれば不審とみなす
- `.github/`
  - ワークフローと `actions/` の変更。特に、権限（`permissions`）の追加、シークレットの読み出し、PR の本文やタイトルを `run:` へ式で埋め込む書き方
  - Actions の更新は、`uses:` の取得元が同じで、バージョンだけが変わっているか
- ローカルで実行されるコード
  - `scripts/`・`test/`・ビルドやテストが読み込む設定（`astro.config.ts`・`vitest*.config.ts`・`tsconfig.json`・`biome.json`）・`src/` のうちビルド時に実行されるもの（`.astro` のフロントマターなど）
  - 外部への通信、`~/` やリポジトリの外のファイルの読み書き、`eval`・`child_process`、難読化されたコード

### 依存のインストール時のスクリプト

bun は、依存パッケージの `preinstall`・`postinstall` などを既定では実行しません（[Lifecycle scripts](https://bun.com/docs/pm/lifecycle)）。このリポジトリでは `package.json` の `trustedDependencies` に esbuild だけを書き、実行を許可するパッケージを esbuild に限っています。

- `trustedDependencies` を書くと、bun に組み込まれた許可リストは使われない
  - 組み込みのリストは `bun pm default-trusted` で確認できる。sharp など、組み込みのリストにだけあるパッケージが依存に入っても、スクリプトは実行されない
  - 止めたスクリプトは `bun pm untrusted` で確認できる。今は 0 件
  - `trustedDependencies` の内容は `bun.lock` にも入る
- esbuild の `postinstall` は、許可していても通常は実行されない
  - bun は、OS と CPU に合う `@esbuild/<OS>-<CPU>` をインストールしたときに、esbuild のスクリプトを省く。`bun install --verbose` に `ignoring esbuild lifecycle scripts` と表示される
  - esbuild の `postinstall` には、合うものがインストールされなかったときに実行ファイルを用意する処理がある
- スクリプトが必要なパッケージを追加するときは、`trustedDependencies` に追記する
  - 追記する前に、そのパッケージのスクリプトを `bun info <名前>@<バージョン> scripts --json` で確認する
  - `bun pm trust <名前>` でも追記できる。追記と同時に、止めていたスクリプトがその場で実行される
  - 追記すると `bun.lock` も変わる
  - 追加する理由を PR の本文に書く
- Renovate・外部の PR で `trustedDependencies` が変更か削除されていれば、不審とみなす（上の「確認する項目」）
  - `trustedDependencies` に書いたパッケージのスクリプトは、git や `file:` から取得したものでも実行される。esbuild の取得元が npm から変わっていないかも確認する
- リポジトリのルートにある `package.json` の `preinstall`・`postinstall`・`prepare` などは、許可に関係なく通常の `bun install` で実行される
- esbuild を更新すると、新しいバージョンのスクリプトがインストール時に実行されることがある
  - esbuild を更新する PR では、公開日と取得元に加えて、更新の前後のスクリプトを `bun info esbuild@<バージョン> scripts --json` で比較する
  - 比較できるのはスクリプトのコマンドだけで、コマンドが呼び出すファイルの内容までは分からない

### 確認した後

確認を終えたコミットだけをローカルに取り込みます。

- 「PR を出す前に実行する検査」の手順 1 の記録が必要なときは、取り込む前に main で取っておく
- 取り込む前に、`git status --porcelain` の出力が空であることを確認する
  - `git switch` は切り替えを妨げない未コミットの変更を持ち越す
- 記録した ID を `git switch --detach <ID>` でチェックアウトする
  - 確認した後に PR が更新されたら、更新後のブランチの先頭で差分の全体を確認し直す。履歴が書き換わることがあるので、増えたコミットだけの確認で済ませない
- 取り込んだ後は「PR を出す前に実行する検査」の手順 2 から順に実行する
  - `local-checks` は `--update-pr` を付けずに実行する
    - `--update-pr` は PR 本文の記録を前回の記録として使い、一致するページの検査を省く
  - 出力された記録は、本文に記録があればブロックごと差し替え、なければ貼る。ブロックが 2 つあると読み取れない
  - 対象の範囲と、Renovate が PR を更新したときの記録の扱いは、「ローカルの検査の記録」の「範囲」にある

## 文言の書き方と検査

言葉の選び方は [design/wording.md](design/wording.md) にあります。画面の文言・文書・コメントのどれにも使います。

### 進め方

ページを追加するときと文言を変えるときは、次の順に進めます。

1. 書く前に [design/wording.md](design/wording.md) を読む
2. 試作の段階から `bun run wording` で調べる
   - 試作の HTML は対象外なので、ページに移す前に語の表と照らし合わせる
   - エラーは修正する。注意は前後を読んで決め、残してもよい
3. 画面の文言を `bun run wording --list <id>` で書き出し、作った会話を知らない Claude のサブエージェントに読んでもらう
   - 初めて見る人に意味が伝わるか
   - その分野の人が使う語か。定着した用語を言い換えていないか
   - 読点は多くないか
4. 同じ一覧を Codex にも渡し、別々に見てもらう。互いの指摘は見せない
5. 指摘を反映し、変更前の文と比べる。数値・単位・条件・否定・専門用語が変わっていないことを確認する
6. `bun run wording <id>` をもう一度実行し、エラーがないことを確認してからユーザーに見せる
7. ユーザーから言葉の指摘を受けたら、その文を修正するだけで終わらせない。ほかの場所でも起きる指摘なら、[design/wording.md](design/wording.md) の表か決まりに追加する

語を数か所変えるだけなら、3 と 4 は省けます。

### 検査

| 使い方 | 調べるもの |
| --- | --- |
| `bun run wording` | 全体のエラー |
| `bun run wording <id>` | ページ 1 つ。本文・`src/tools/<id>/`・設計文書・テストと、ツールの一覧のそのページの項目 |
| `bun run wording <パス>` | ファイルかフォルダ |
| `bun run wording --changed` | main から変更した行 |
| `bun run wording --list <id>` | 検査はせず、画面の文言を画面の順に近い形で書き出す |

- `--kind ui`・`doc`・`com` で、画面の文字列・文書・コメントの 1 つに絞る。`--errors` で注意を省く
- 語の一覧は [design/wording.md](design/wording.md) の表である。表に行を追加すれば、次の実行から調べる
  - 活用する語や、別の語の一部に当たる語は、[scripts/wording/rules.ts](scripts/wording/rules.ts) に正規表現も書く
- 残すと決めた語は、[scripts/wording/allow.ts](scripts/wording/allow.ts) に理由を書いて除く
- 読点の注意は画面の文字列と文書だけに出す
- `scripts/` と `test/` はコメントだけを調べる。検索語（`tools.ts` の `k`）と廃案の資料は調べない
- エラーは `bun run test` でも調べる（[test/scripts/wording.test.ts](test/scripts/wording.test.ts)）

## ページの説明文

カードの説明は `src/data/tools.ts` の `d` に書きます。検索結果と、SNS で共有したときの説明にも同じ文が表示されます。

- 長さ
  - 目安は 24 字前後
  - 上限は 34 字で、半角は 0.5 字に数える
  - 上限はテストで確認する
- 内容
  - ページで何ができるかを 1 文で書く
  - 読点と句点を付けない
  - 手法名の列挙と操作の説明を入れない
  - 検索で見つかるようにしたい語は `k` に入れる
- ページの「?」の説明文
  - `d` と同じ文か、2 文までにする

| | 例 |
| --- | --- |
| 目安 | 過去と未来の日食を地上の空と月の影で再現します |
| 上限 | ロジスティック写像が周期倍分岐を繰り返してカオスに至る様子を見ます |

## 音の大きさ

音の出るページは、既定の設定で鳴らしたときの大きさを −26 LUFS ± 2 LU にそろえます。新しいページを追加したら測定し、外れていれば音量の行の既定値を変えます。

```sh
bun run dev                  # 別のターミナルで起動しておく
bun run loudness thunder     # ページ名を並べる。省略すると全ページ
```

- 測り方
  - ページを開き、最初に押す再生ボタンを押してから 15〜40 秒の音を測定する
  - 押すボタンと秒数は [scripts/loudness-scenes.ts](scripts/loudness-scenes.ts) の `SCENES` に書く
    - 新しいページはここに追加する
  - 大きさは ITU-R BS.1770 の積分ラウドネスで、無音の区間は含めない
- そろえ方
  - 音量の行の既定値だけを変える
  - 低音が中心のページは LUFS の値が耳で感じる大きさより小さめに出る
    - 耳で合わせ、変えた量を `SCENES` の `ear` に書く（エンジンと変速機は +8 LU）
  - ページの中の音量の差は残す
    - 距離による減衰や低出力の音では、音量の差そのものを聴かせたいため
  - 表示の dB を全ページでそろえて内部で音量を補正する方法は採らない
    - 楽器の「0 dB で 1 m 先の音圧 1 Pa」の目盛りが合わなくなるため
- マイクの音を出すだけのページ（オシロスコープなど）は対象外

## 音の出力の記録

音の配線（AudioContext・ワークレットの初期化、音の出力、リミッタなど）を組み直すときは、組み直す前に各ページの音を記録し、組み直した後に比較します。実際のブラウザで鳴らし、出力の直前で左右の PCM を取り出します。記録するのは、ラウドネス（LUFS）とスペクトルの包絡（1/3 オクターブごとの dB）です。

```sh
bun run dev                                       # 別のターミナルで起動しておく
bun run audio-golden save ../audio-before         # 変更前を記録する。保存先は空か、まだないフォルダ
bun run audio-golden ../audio-before              # もう一度記録して、保存先と比較する
bun run audio-golden ../audio-before piano sort   # 場面を絞る
bun run audio-golden uncovered                    # 音を出すのに場面のないページを表示する
```

- 場面は [scripts/loudness-scenes.ts](scripts/loudness-scenes.ts) の `SCENES`。`bun run loudness` と同じ
- 終了コードは、差がなければ 0、差があるか記録できない場面があれば 1、引数の誤りは 2
- 基準の記録はリポジトリに入れず、作業ツリーの外に置く
- 全 47 場面で 27 分ほどかかる。ほかの処理の負荷が高いと 45 分まで延びる
  - 取り出す PCM は 360〜370 MB（Float32 の左右）。保存するのは特徴量だけで、全体で 16 KB
  - `--wav` を付けると、聞き返せる 16 ビットの WAV も書き出す（全体で 190 MB ほど）。比較のときは `--out` で指定した場所に書き出す
  - `--base` で接続先を変える。`bun run preview` でもよいが、コード進行の MIDI の 3 場面は開発サーバでしか記録できない
  - `--par` で同時に開く場面の数を変える。音は実時間で鳴るので、増やすと負荷で音が途切れることがある
- 記録するもの
  - ラウドネス（ゲート付きの積分）、音のある区間の割合、ピーク
  - 400 ms ごとのラウドネスの 10・50・95 パーセンタイル。比較するのは 50・95 だけ（10 は音の間の長さでばらつく）
  - 30 本の 1/3 オクターブ帯域（25 Hz〜20 kHz）の二乗平均。ハン窓の Welch 法で求める
- 固定する条件
  - `Math.random` のシードを固定する（シードと式は [scripts/behavior-page.ts](scripts/behavior-page.ts) の `prelude` と同じ）
  - 日時を 2026-01-01 09:00 JST から始め、タイムゾーンを日本時間にする
  - AudioContext の時計は音声のスレッドが実時間で進めるので、止められない。このため `bun run behavior` の仮想時間は使えない
  - AudioWorklet と Worker の中の乱数は固定していない
- PCM は記録のたびにばらつく
  - 3 回記録して比較すると、47 場面のうち 24 場面はラウドネスの差が 0.09 LU 以下だった（6 場面は完全に一致）。残りの 23 場面は最大で 2.3 LU の差があった。3 回の間に main へ入った変更は、ファイルの移動だけ
  - ばらつきの大きい場面は 2 種類ある。場面ごとの原因は調べていない
    - 音の出る時刻が実時間のタイマーで決まるもの（アルゴリズムの動き・演奏の予約・振り子の時計など）
    - 無音の時間が長く、短い音の位置が記録ごとに変わるもの
  - 許容範囲は 3 回の記録の差の最大値に余裕を持たせて決めた
- 許容範囲（[scripts/audio-analysis.ts](scripts/audio-analysis.ts) の `TOL`・`TOL_LOOSE`・`TOL_WIDE`）

| | ラウドネス | 帯域 | 分布（50・95 %） | 音のある区間 | ピーク |
| --- | --- | --- | --- | --- | --- |
| ばらつきのない 24 場面の最大の差 | 0.09 LU | 1.7 dB | 0.24 LU | 0.07 | 0.45 dB |
| 既定（`TOL`） | ±0.15 LU | ±3 dB | ±1 LU | ±0.15 | ±1.5 dB |
| ばらつきのある 21 場面の最大の差 | 0.86 LU | 11.9 dB | 4.6 LU | 0.22 | 4.9 dB |
| 広め（`TOL_LOOSE`） | ±1.5 LU | ±18 dB | ±7 LU | ±0.35 | ±8 dB |
| violin と chord-progression-midi-band の差 | 2.3 LU | 8.8 dB | 3.1 LU | 0.04 | 5.9 dB |
| さらに広め（`TOL_WIDE`） | ±4 LU | ±18 dB | ±7 LU | ±0.35 | ±9 dB |

- ばらつきのある場面は、`scripts/audio-analysis.ts` の `LOOSE`・`WIDE` に並べる
  - 新しい場面を追加したら、同じ main で 3 回記録して比較し、差が出れば `LOOSE`・`WIDE` に追加する
- 基準の記録の全体の二乗平均より 60 dB 以上小さい帯域と、−80 dB より小さい帯域は、下限の値に丸めて比較する
- 検出できないもの
  - 許容範囲より小さい変化（ばらつきのない場面で 0.15 LU に満たない音量の変化など）
  - ばらつきのある 23 場面の、許容範囲に収まる変化（ラウドネスなら 21 場面は 1.5 LU 以下、2 場面は 4 LU 以下）
  - 音を出すのに場面のないページ（`bun run audio-golden uncovered`）
- しくみは [scripts/audio-golden.ts](scripts/audio-golden.ts)・[scripts/audio-tap.ts](scripts/audio-tap.ts)・[scripts/audio-analysis.ts](scripts/audio-analysis.ts) にある

## レイアウトシフト

操作や再生のたびに行が折り返して画面が上下に動かないよう、新しいページを追加したら確認します。決まりは [design/page.md](design/page.md#動いても場所を変えない) にあります。

```sh
bun run dev                          # 別のターミナルで起動しておく
bun run layout-shift guitar          # ページ名を並べる。省略すると全ページ（1 時間ほど）
bun run layout-shift --width 360 pcm # 幅を 1 つにする（既定は 360 と 1280）
```

- 調べ方
  - ページを開いて待ち、再生し、数値の欄を端から端まで動かし、選択肢とボタンを順に押す
  - そのたびにパネルの高さが変わったら、原因の要素と前後の文字を出力する。見つかれば終了コードは 1
  - 図をなぞる操作は試さない。曲や乱数で変わるずれは調べている間に起きたものだけを検出する
- 数えないもの
  - ボタンや選択で行やパネルが現れる・消える変化と、幅が変わって折り返す変化（表示の切り替え）
  - 図の大きさ、「動作原理と式」パネル、「その他」の開閉
  - `data-shift="ok"` を付けた要素の中。付けるときは理由をコメントに書く
    - 入力した文字の長さで決まる欄や、絞り込みなどの切り替えで内容ごと入れ替わる表に付ける
- しくみは [scripts/layout-shift.ts](scripts/layout-shift.ts) にある

## テストの置き場所

- ツールのテストは `test/<ツール>.test.ts` に置く
- `src/lib/` のテストは `test/lib/`、`scripts/` のテストは `test/scripts/` に置く
- ページを描画して確認するテストと、全ページを横断する検査は `test/pages/` に置く
  - Astro の Container API で `.astro` を描画するので、[vitest.pages.config.ts](vitest.pages.config.ts) の Astro の設定で動かす
  - ほかのテストは [vitest.config.ts](vitest.config.ts) の `unit` で動かす
- 複数のテストで使う補助は `test/helpers/` に置く
  - `audio.ts`: 標本化周波数 `FS`、実効値 `rms`・`rmsSec`、`db`・`dbPower`、`cents`、`sine`
  - `css.ts`: CSS の規則の本体を切り出す `cssBlock(css, head)` と、`src/` のファイルを読む `readSrc(path)`。ページの CSS の指定を文字列で確認するテストに使う
    - セレクタのクラス名を取り出す `selectorClasses(selector)` と、エスケープを元に戻す `cssUnescape(id)`。名前の衝突の検査に使う
  - `fake-element.ts`: ページのエントリポイント（`client.ts`）を読み込むテストで、画面の部品の代わりに使う偽の要素 `fakeElement()`
  - `fake-page.ts`: ページのエントリポイントを読み込むテストで、選択肢の操作と Worker の応答・失敗をテストから起こすための代用品 `fakeDom()`・`fakeChoice()`・`stubWorker()`
  - `matchers.ts`: 配列の値が近いかを判定する `toBeCloseToArray(expected, tol)`。全テストで使える
- シードを固定した乱数には `src/lib/num/rng.ts` のアルゴリズムを使う

## 名前の衝突の検査

共通の CSS とページの CSS で同じクラス名を使うと、互いの要素にスタイルが当たって表示が崩れます。防ぎ方は衝突する場所によって 2 つに分けています。

| 衝突する場所 | 防ぎ方 |
| --- | --- |
| main の外（ヘッダ・メニュー・フッタ・body に追加する吹き出し） | ページの CSS を、ビルドで main の中だけに適用する（「ページの CSS の適用範囲」） |
| main の中の共通の部品 | ページで新しく使うクラス名に接頭辞を付け、テストで確認する（「クラス名の接頭辞」） |

適用範囲を main に限っても、main の中の衝突は防げません。詳細度を変えずに範囲を限るので、main の中では共通の部品にもスタイルが当たります。#460 の `.nt` のような衝突は、接頭辞とテストで防ぎます。

`bun run test` は、次のものを見つけると失敗します。

| 見つけるもの | テスト |
| --- | --- |
| 共通の CSS（2 ページ以上が読み込む CSS）と、同じページで読み込むほかの CSS の両方が、同じクラスを単独で定義している | [test/pages/class-collision.test.ts](test/pages/class-collision.test.ts) |
| `src/tools/<id>/` の CSS を、ほかのページが読み込んでいる | 同上 |
| ページの CSS で、接頭辞のない新しいクラス名を使っている | [test/pages/class-prefix.test.ts](test/pages/class-prefix.test.ts) |
| ページの CSS があるページの main に `data-tool="<id>"` がない。または main のほかに `data-tool` がある | [test/pages/markup.test.ts](test/pages/markup.test.ts) |
| 1 つのページの HTML の中で、同じ id を 2 度使っている | 同上 |
| 本文や属性に、テンプレートの式の書き方（`${AF}`・`{deg}`）が展開されずに残っている | 同上 |

- ページごとに読み込む CSS は、ページの `.astro` から import と CSS の `@import` をたどって集める
  - どのページからもたどれない CSS があるとテストが失敗する。読み込み方を増やしたら、たどる処理にも追加する
- 単独の定義とは、セレクタがクラス 1 つで要素を選ぶもの（`.x`・`.x:hover`・`.x::before`・`button.x`）
  - ほかのクラスと組み合わせた規則（`.mf-row.on`）と、祖先から指定する規則（`#p-x .prow`）は数えない。状態の名前や、ページから共通の部品を指定する規則は衝突とみなさない
- 見つかったら、ページ側のクラス名を接頭辞付きの名前に変える（tuner の `.nt` なら `.tn-note`）
  - 以前に `.nt`・`.mg` から変えた `.ntl`・`.ic-mg` は、接頭辞を決める前に付けた名前で、許可リストに載せてある
- 今あるクラス名の衝突は許可リストに載せてある
  - [test/pages/class-collision-allowed.ts](test/pages/class-collision-allowed.ts)。名前・ページ・2 つの CSS で照合する
  - 新しい衝突は追加しない
  - 修正したら項目を削除する。削除し忘れるとテストが失敗する
- id の重複には許可リストがない。1 つでもあるとテストが失敗する

### ページの CSS の適用範囲

ページの CSS（`src/tools/<id>/` 以下の CSS）は、ビルドするとそのページの main の中だけに適用されます。ソースは変えず、PostCSS のプラグイン（[scripts/postcss-tool-scope.ts](scripts/postcss-tool-scope.ts)）が各セレクタの先頭に範囲を付けます。

```css
.x .y{a:b}                         /* → :where([data-tool="<id>"]) .x .y{a:b} */
:root:not([data-theme="dark"]) .x  /* → :root:not([data-theme="dark"]) :where([data-tool="<id>"]) .x */
:root{--a:1}                       /* → そのまま */
```

- 範囲は `SiteLayout.astro` の `<main data-tool="<id>">`。値はフォルダの名前で、ページの id と同じにする
- `:where()` で囲むので、詳細度は変わらない
- 先頭から続く `:root`・`html`・`body` の複合セレクタは残し、その後ろに範囲を挿入する
  - それだけの規則（変数の定義、`html:has(#lap)` など）は囲まない
  - その直後に子・兄弟の結合子（`:root>body`）を書くと、ビルドがエラーになる
- 範囲を付けると一致しなくなる形は、ビルドがエラーになる
  - 範囲の要素を指定する形（`main .x`・`[data-tool] .x`）
  - 配色の条件を `:root`・`html` の外に書いた形（`[data-theme="dark"] .x`・`body[data-theme="dark"] .x`）。`:root[data-theme…]` と書く
- ページの CSS では規則を入れ子にしない。入れ子にするとビルドがエラーになる
  - `&` の使い方によっては main の外を指定できる（`.a{body:has(&) footer{…}}`）ため
  - 規則の中の `@media` に宣言だけを書くのはよい
- 囲むかどうかは規則ごとに元のファイルで決める。共通の CSS（`src/styles/`・`src/lib/` の CSS）と、実行時に追加する `<style>` は囲まない

### クラス名の接頭辞

ページの CSS で新しく使うクラス名は、ページの接頭辞と `-` で始めます（adpcm の `.adp-jump`、state-machine の `.sm-evs`）。共通の CSS にある名前（`.prow`・`.on` など）はそのまま使えます。

ここでの共通の CSS は `src/tools/<id>/` の下にないすべての CSS です。1 ページだけが読み込む `src/styles/` の CSS も含みます。衝突のテストでは 2 ページ以上が読み込む CSS を共通とするので、数え方が違います。

- 接頭辞は [test/pages/class-prefix.ts](test/pages/class-prefix.ts) の表にある
  - 2 文字以上で、ページどうしで重複させない
  - 共通の CSS には、どのページの接頭辞で始まるクラス名も置かない
  - 初めて CSS を使うページは、表に接頭辞を追加する
- 状態の名前やパネルの並びの名前（`.a-…`）も、ページだけで使うなら接頭辞を付ける
- 今ある接頭辞のない名前は許可リストに載せてある
  - [test/pages/class-prefix-allowed.ts](test/pages/class-prefix-allowed.ts)。ページごとに、空白で区切って並べる
  - 新しい名前は追加しない
  - 名前を変えたり使わなくなったりしたら削除する。削除し忘れるとテストが失敗する
  - 接頭辞のある名前へ少しずつ移す。移すときは見た目が変わらないことを `bun run style` で確認する

## 網羅率

テストが `src/**/*.ts` のどの行を実行したかを測ります。`bun run test` では測らないので、テストの速度は変わりません。

```sh
bun run coverage
```

- 3 分ほどかかる。計算の重いテストが遅くなるので、並列数を半分にし、テストの制限時間を延ばしてある
- 画面に表示されるのは全体の割合
- ファイルごとの割合は `coverage/index.html` を開いて確認する。`coverage/coverage-summary.json` にも書き出される
- `.astro` の中のスクリプトは数えない
- ページを描画するテスト（`test/pages/`）は実行しない。描画しただけで実行された行を数えないため

## 出力 HTML の比較

リファクタリングでページの出力が変わっていないことを、ビルドした HTML で確認します。`_astro/` のファイル名のハッシュは、現れた順の番号に置き換えてから比較します。同じソースなら差は 0 になります。比較するのは HTML だけで、JS・CSS・画像は比較しません。

```sh
git switch main && bun run build
bun run dist-diff save ../before    # 変更前の HTML をコピーする。保存先は空か、まだないフォルダ
git switch <作業のブランチ> && bun run build
bun run dist-diff ../before         # 保存先と dist を比較する
```

- 終了コードは、差がなければ 0、あれば 1
- 差のある HTML ごとに、差分を 40 行まで表示する（前後 1 行の文脈を含む）。`--lines 100` で増やす
- 前と後の両方に、`save` でコピーしたフォルダを渡してもよい（`bun run dist-diff <前> <後>`）
- ビルドの最後に、静的 import のファイルを指す `<link rel="modulepreload">` が各ページの `</head>` の前に追加される（[scripts/module-preload.ts](scripts/module-preload.ts)）
  - この処理が入る前の main と比較すると、この行の差が出る。追加した行の分だけ、後ろにあるハッシュの番号もずれる
- しくみは [scripts/dist-normalize.ts](scripts/dist-normalize.ts) と [scripts/dist-diff.ts](scripts/dist-diff.ts) にある

## 出力のスナップショットテスト

リファクタリングで入力の定義・図の描画・計算の結果が変わっていないことを、`bun run test` で確認します。書き出した結果は `test/snapshot/__file_snapshots__/` に置き、前回と違えばテストが失敗します。

| 対象 | テスト | 固定するもの |
| --- | --- | --- |
| 入力の定義（`params.ts`） | `test/snapshot/params.test.ts` | 値の並び・表記（format）・確定する値（fix・snap・範囲への丸め） |
| 図の描画（`fig.ts`） | `test/snapshot/fig-1〜4.test.ts` | Canvas 2D の呼び出しの件数・手順・ハッシュと、関数の戻り値 |
| 計算（`fig.ts`・`params.ts`・音を除く各モジュール） | `test/snapshot/calc-1〜4.test.ts` | 公開している関数の戻り値と、クラスを動かした後の状態 |

### 入力の定義と図の描画

- 描画の場面は `test/snapshot/figs/<id>.ts` に書く
  - 入力はそのページの `client.ts` と同じ方法で組み立てる
  - 4 つのテストが、ツールを順に分担して並列に動く（本体は `fig-suite.ts`）
- 乱数と時刻は、`lib/num/rng.ts` の `setRandomSource` と `lib/num/clock.ts` の `setPerfSource`・`setEpochSource` で固定する
  - 地方時は日本にそろえる
- 数値は有効 9 桁に丸めて書き出す。座標は 0.001 px まで
  - 加算の順序や式の変形で出る誤差（相対 1e-13 程度）は吸収し、計算の変更は検出できる桁数にした
- 偽の DOM と記録のしくみは [test/snapshot/support.ts](test/snapshot/support.ts) にある
- 固定していないもの
  - `fig.ts` 以外にある描画（`figure.ts`・`figs.ts`・`client.ts` の中）
  - イベントの処理・音・要素の取得だけの初期化
  - デバイスピクセル比 2・時間の経過・暗い配色。いずれも既定の 1 つだけを実行する
  - 環境によって値が変わる場面の、描画全体のハッシュ
    - `x ** n`（n が 2 以外）は Windows と Linux で最後の桁が違う。カオスの軌道や発散の境界では、この差が画素の位置まで広がる
    - 呼び出しの数・手順・メソッドごとの回数と戻り値だけを固定する。対象の一覧は `fig-suite.ts` の `ENV_DEPENDENT`
  - テストから呼び出せなかった関数は、各 `figs/<id>.ts` の先頭のコメントに書いてある

### 計算

- 場面は `test/snapshot/calcs/<ツール>.ts` に書く（`lib` の分は `calcs/lib.ts`）
  - 場面の名前は `<モジュール>/<何を見るか>`
  - 4 つのテストが、ツールを順に分担して並列に動く（本体は `calc-suite.ts`）
  - 1 ツールだけ実行するときは `bun run test -- test/snapshot/calc- -t "calc > <ツール>:"`
  - 場面のファイルを追加した直後は、テストが古い一覧を使うことがある。`--fsModuleCache=false` を付ける
  - 場面が例外を投げたときは、その場面の値が `throws <メッセージ>` になり、ほかの場面は実行される
- 固定するもの
  - 公開している関数・クラスを、代表的な入力と境界の入力（空・最小・最大・範囲外・特殊な値）で呼び出す
  - クラスはインスタンスを作って何回か操作し、状態を読み出した値を返す
  - 重い計算は入力を減らす。画像は 16×16 程度、信号は数百サンプル、反復は数十回
  - 各ファイルが担当するモジュールは、対象外にしたものを除き、少なくとも 1 つの場面で実行する。対象外のモジュールと理由は各ファイルの先頭に書く
- 対象外
  - `fig.ts`・`params.ts`・`client.ts`・DOM・Canvas・WebGL・`.astro`
  - 音を作るクラス（Engine・Player）・ワークレット・`audio.ts`・曲のデータ
- 場面どうしを独立させる
  - 入力は場面の中で作る。モジュールの定数を書き換える関数には、複製を渡す
  - `CALC_REVERSE=1 bun run test -- test/snapshot/calc-` で場面を逆順に実行して確認する
- 乱数と時刻は、`lib/num/rng.ts` の `setRandomSource` と `lib/num/clock.ts` の `setPerfSource`・`setEpochSource` で固定する。場面の前に自動で固定される
  - 地方時は日本にそろえる
  - 場面の中で乱数を何度も使うなら、シードを固定した乱数を引数で渡す
- 数値は有効 9 桁に丸めて書き出す。長い数列は長さ・最小・最大・平均・ハッシュ・先頭と等間隔の値に要約する
  - 理論上 0 になる値に 1e-16 程度の誤差が出るときは、固定する前に `calc-util.ts` の `cleaned` で 0 に丸めるか、真偽値や大きさに変換する
  - 環境によって最後の 1 ビットが変わる長い数列（Linux の CI で要約のハッシュが一致しなかったもの）は、`calc-util.ts` の `coarsened` で、最小・最大・RMS と区間ごとの RMS（4 桁）に変換する
  - オブジェクトのキーに、数字で始まる名前や空白を含む名前を使わない。Biome の検査でエラーになる
- 大きさの目安は、1 ツールあたりスナップショット 40 KB、実行 1 秒
  - 超えるときは、データを減らすと境界の入力が失われないかを確認して決める
- 場面を削除したり名前を変えたりしたら、対応する `test/snapshot/__file_snapshots__/calc/<ツール>.txt` も削除する。残ったファイルは検出されない

意図して出力を変えたときは差分を確認してからスナップショットを更新します。

```sh
bun run test -- test/snapshot -u
```

描画のテストが失敗したときは、場面ごとの全記録を書き出して前後で比較します。

```sh
SNAPSHOT_DUMP=../after bun run test -- test/snapshot -t pcm
```

- 保存先はリポジトリの直下からの相対パス。変更の前と後で保存先を変えて 2 回実行し、できた `.log` を diff で比較する
- 新しい `figs/<id>.ts` を追加した直後は、テストが古い一覧を使うことがある。`--fsModuleCache=false` を付ける

## 振る舞いの記録

画面を動かすコード（`client.ts` など）を組み直すときは、組み直す前にページの振る舞いを記録し、組み直した後に比較します。ヘッドレスの Edge で dist の全ページを開き、開いた直後と設定を変えた状態を記録します。

```sh
git switch main && bun run build
bun run behavior save ../behavior-before     # 変更前を記録する。保存先は空か、まだないフォルダ
git switch <作業のブランチ> && bun run build
bun run behavior ../behavior-before          # もう一度記録して比較する
bun run behavior ../behavior-before piano    # ページを絞る
```

- 終了コードは、差がなければ 0、差があるか記録できないページがあれば 1、引数の誤りは 2
- 基準の記録はリポジトリに入れず、作業ツリーの外に置く
- 全ページで 12 分ほどかかる
  - `--par` で同時に開くページの数を変える（既定は 4）
- 差のあるページごとに、差分を 40 行まで表示する。`--lines 100` で増やす
- 比較したときの記録を残すには `--out <フォルダ>` を渡す。基準と同じフォルダは渡せない
- 基準の記録にないページ（後から追加したページなど）は比較せず、名前だけを表示する
- 記録するもの
  - main の本文、入力欄と選択の値、svg、canvas の画素のハッシュ
  - 例外とコンソールのエラー
  - 楽器の 5 ページ（ピアノ・オルガン・ギター・FM音源・FMシンセサイザ）では、AudioContext と Worker に送った音の指示
- 記録する状態
  - 開いた直後
  - 数値の行と選択肢を動かした 2 つの状態。そのときの設定を保存先の `states.json` に記録し、比較のときも同じ設定で開く
    - レイアウト崩れの検査と同じく、`DERIVE_KEEP` に挙げた選択肢は動かさない
  - 楽器のページでは、演奏のボタンを押してから 4 秒後
- 結果のばらつきを抑えるしくみ
  - ページの時計を検査側で進める。読み込みが終わるまでは止め、その後はタイマーの期限へ順に進める
    - 日時は 2026-01-01 から始まる
  - 乱数のシードを固定する
  - requestAnimationFrame と ResizeObserver・IntersectionObserver は、ページの時計で 16 ms ごとに呼ぶ
  - AudioContext は偽物に差し替える。時計は実時間で進まない
  - CSS の transition を無効にし、animation を止める
  - フォントは時計を進める前にすべて読み込む
  - WebGL は合成する前の画像を読む（preserveDrawingBuffer）
  - 2D の canvas は GPU を使わずに描画する。GPU のメモリが足りないときに描画方法が変わり、輪郭のアンチエイリアスがばらつくため
  - Worker のあるページは 1 コマずつ進め、Worker の計算が終わるまで待つ
- 2 回続けて記録しても一致しないページは、ページ名を省略したときには記録しない。名前を渡せば記録する
  - impact: Worker が計算を実時間で進めてコマを送る。届いたコマの数で canvas の表示が変わる
  - 一覧は [scripts/behavior.ts](scripts/behavior.ts) の `UNSTABLE`
- しくみは [scripts/behavior.ts](scripts/behavior.ts)・[scripts/behavior-page.ts](scripts/behavior-page.ts)・[scripts/page-driver.ts](scripts/page-driver.ts) にある

## 計算後スタイルの記録

CSS を組み直すときは、組み直す前に全ページの見た目を数値で記録し、組み直した後に比較します。ヘッドレスの Edge で dist の全ページを開き、要素ごとの計算後スタイルと矩形を書き出します。

```sh
git switch main && bun run build
bun run style save ../style-before     # 変更前を記録する。保存先は空か、まだないフォルダ
git switch <作業のブランチ> && bun run build
bun run style ../style-before          # もう一度記録して比較する
bun run style ../style-before piano    # ページを絞る
```

- 終了コードは、差がなければ 0、差があるか記録できないページがあれば 1、引数の誤りは 2
- 基準の記録はリポジトリに入れず、作業ツリーの外に置く
- `--par`・`--lines`・`--out` は振る舞いの記録と同じ。`--out` で書き出したものは次の基準にも使える
  - 全 102 ページで、`--par 8` なら 26 分ほど（ほかの作業と並行して実行したときの実測）
  - 基準の記録は 24 MB（gzip）。1 ページ 0.1〜0.5 MB
  - 遅いのは Worker のあるページ（impact は 10 分以上）。ページ名を渡して絞るほうが速い
- 開く組み合わせは 6 つ。1 ページあたり、幅 2 つ × 配色 3 つを開き直す
  - 幅は、スマホ（412 × 915 px・タッチ）と PC（1280 × 900 px）
  - スマホの幅を 390 × 844 px から変えたときに、記録形式のバージョンを 4 に上げた。バージョンの違う記録とは比較せずにエラーで止まる
  - 明: 配色を明に固定し、端末の設定は暗にする
  - 暗: 配色を暗に固定し、端末の設定は明にする
  - 自動: 固定せず、端末の設定を暗にする
  - 明と暗で端末の設定を逆にするのは、固定の規則（`[data-theme]`）と端末の設定の規則（`@media (prefers-color-scheme)`）を別々に確認するため
- 記録するもの
  - head の外のすべての要素の計算後スタイル。プロパティは `scripts/style.ts` の `PROPS`（配置・枠線と背景・文字・操作・動き・SVG の約 140 個）
  - 矩形（文書の左上からの位置と大きさ）と文書の大きさ
  - content のある `::before`・`::after` の計算後スタイル
  - 要素の `margin` と `top`・`right`・`bottom`・`left` だけは、`auto` や % のままの計算値で記録する
    - 実際に使われた値（resolved value）で読むと、同じ画面でも `margin: 0 auto` が `0px` になったり `50px` になったりする
- 要素は、html からのパス（タグ名と、同じタグの兄弟の中での順番）で対応付ける
  - クラス名や id は対応付けに使わないので、クラス名を付け替えても差にならない
  - 要素が増減したときはそのことが差として出る。同じタグの要素を途中に追加すると、後ろの同じタグの兄弟のパスがずれて、差が広がる
- 差は変わった内容ごとにまとめ、数の多い順に表示する。同じ変化は「×要素数」と例を表示する
  - 最後に、全ページを通した変化の種類を上位 15 件まで表示する
  - 変数の値を変えると、その変数を使うプロパティ（`color` と `border-*-color` など）の差が並ぶ
- 記録しないもの
  - `:hover`・`:focus` など操作で変わる状態
  - transition。ページを開いている間は無効にしている
  - 560〜999 px の幅。スマホと PC の間だけに適用される規則は確認できない
  - `::placeholder` など `::before`・`::after` 以外の疑似要素
- 結果のばらつきを抑えるしくみは振る舞いの記録と同じ（[scripts/page-driver.ts](scripts/page-driver.ts)）
  - ページごとに、最初に 1 回開いて結果を捨てる
    - 起動直後のレンダラでは、そのページの 1 回目だけ寸法が違うことがある
  - 比較で差が出たページは 1 度だけ記録し直す。2 回目で一致すればばらつきとみなして名前だけを表示し、差には数えない
    - ページを開いた直後の寸法が、まれに一致しないページがある（organ の `main` の `margin` など）
    - 2 回とも差があれば、2 回目の差を表示する

### 使われていない CSS の規則

開いた 6 つの組み合わせのどれでも、どの要素にも一致しなかった規則の一覧です。

- 全ページを記録したときに、保存先（比較のときは `--out` で指定した場所）の `unused.txt` に書き出す。`--out` がなければ、一覧の全文を標準出力に出す
- ページ名を渡したときは `--unused` を付けると出力する。このときの一覧には、記録していないページで使う規則も載るので、削除する候補には使えない
- 記録できないページがあったときは作らない
- CDP の RuleUsageTracking（`CSS.startRuleUsageTracking`）で規則ごとに一致したかを調べ、全ページと全組み合わせの結果を合わせる
  - CDP が返すのは使われた規則だけ。CSS の文字列から数えた全規則から、使われた規則を除く
- 結果は 4 つに分ける
  - 名前がソースにない: クラス名か id が `src` の `.astro`・`.ts` などに現れない。削除できる可能性が高い
  - 名前の先頭部分が、文字列を組み立てる式としてソースにある: `k-header` に対する `` `k-${…}` `` など。動的に作る名前かもしれない
  - 名前はソースにある: 操作で付くクラスの規則や、開いただけでは表示されないパネルの規則。確認してから削除する
  - 操作の状態や属性: `:hover` や `[aria-*]` など。開くだけでは一致しない
- 規則ごとに、dist の CSS（ハッシュは `[ハッシュ]` にする）、囲んでいる `@media`、セレクタ、対応する `src` の CSS を表示する
  - ページの中の `<style>` は、`<ページ>:inline:<行>:<桁>` と書く
  - `src` の CSS は名前を含むファイルを 2 つまで挙げる。名前が短いと、無関係なファイルが挙がることもある

## レイアウト崩れの検査

ヘッドレスの Chrome で dist のページを開き、はみ出し・重なり・文字の切れなどを探します。前後を比較せず、どのコミットでも成り立つ条件で判定します。このため、意図した変更でも基準を取り直さずに使えます。CI では実行しません。

PR では、変更が影響するページと幅だけを `bun run local-checks` が選んで実行します（下の「ローカルの検査の記録」）。通常はこれで足ります。`bun run layout` を直接実行するのは、レイアウト崩れを調べ直すときと、範囲に関係なく全ページを調べたいときです。

```sh
bun run build
bun run layout                              # 全ページ
bun run layout tuner piano                  # ページを絞る
bun run layout --add-width 719,720          # @media の境界の前後の幅を追加する
bun run layout --json ../layout.json --shots ../layout-shots
```

- 終了コードは、崩れがなければ 0、崩れか調べられないページがあれば 1、引数の誤りは 2
  - どの状態も調べられなかったときも 1。ページにない状態（メニューのボタンがない、a・b で動かせる設定がない）は省き、名前を表示する
- 全 110 ページで 16 分ほど（`--par 4`）。最も遅い raytracing だけで 8 分、impact で 5 分かかる
  - raytracing と halo は、メインスレッドの描画が重い
  - impact は開くたびに Worker の計算が最後まで終わるのを待つので遅い。Worker が区切りなく計算を続けるため、最初の 1 コマの計算が終わるまで応答がない
  - `--par` で同時に開くページの数を変える（既定は 4）
  - 遅いページから順に開く。遅いページを後に回すと、それだけが最後まで残って全体の時間が延びるため
    - 前回の実行時間を組み合わせごとに、git の共通ディレクトリの `layout-times.json` に記録する。worktree どうしで共有する
    - 記録するのは、状態を絞らずに実行し、すべての回が成功したページだけ。ほかの worktree の書き込みを消さないよう、ロックを取得してから読み直す
    - 記録のないページ（新しいページなど）は先に開く
- 最後に、遅い 5 ページの所要時間の内訳を表示する
  - 段階ごとの時間
    - 読み込み: ブラウザのコンテキストを作ってから、読み込みが終わるまで
    - 開いた直後: 読み込みの後、`OPEN_MS` だけ時計を進める時間
    - 調べる: 崩れを探す時間
    - 時計: そのほかに時計を進める時間（a・b の設定の用意・メニューの開閉・時刻合わせ・折りたたみを開いた後）
    - そのほか: 折りたたみを開く・撮影する・コンテキストを破棄する時間など。失敗した回のうち、段階が分からない時間もここに入る
  - 開いた回（a・b の設定の用意・組み合わせと状態・開き直し）ごとの時間。失敗した回には「（失敗）」と付ける
- 開く組み合わせ
  - 幅は 412 × 915 px（Pixel 7a。スマホとしてタッチを有効にする）・1000 × 900 px・1280 × 900 px
    - `--width` で置き換え、`--add-width` で足す。`412t` のように `t` を付けた幅はスマホとして開く
  - 配色は明だけ。`--scheme light,dark,auto` で変える（明・暗・自動の意味は計算後スタイルの記録と同じ）
  - 状態は 4 つ。`--state` で絞る
    - 既定: 開いた直後
    - a・b: 振る舞いの記録と同じ、数値の行と選択肢を動かした 2 つの状態。設定は振る舞いの記録と同じく幅 1280 px で開いて作る。このため、幅を絞っても同じ設定になる
      - 動かすと計算が重くなりすぎる選択肢は動かさない。対象は [scripts/behavior-page.ts](scripts/behavior-page.ts) の `DERIVE_KEEP` の表にある（今は impact の計算の細かさだけ）
    - メニュー: 開いた直後に上部のメニューを開いた状態。メニューの中だけを調べる
      - 既定とは別に開き直して調べる。既定の状態に、メニューを開いた影響（読み込んだ図柄・フォーカスなど）を残さないため。既定とメニューを別々に実行しても、まとめて実行したときと同じ結果になる
  - 既定・a・b では、調べた後に折りたたみ（閉じた `details`・閉じたパネル・「その他」）を開いて、もう一度調べる
- 検出する崩れ
  - 文書の横のはみ出し: ビューポートの外へ出た要素
  - 枠からのはみ出し: 四辺の罫線・背景・影のどれかがある要素から、中の要素がはみ出したもの。`overflow` が `auto`・`scroll` の要素の中は調べない
  - 操作する要素の重なり: ボタン・入力欄・リンクのボタンなどどうしの重なり。`position: fixed` で浮かせた要素と本文の重なりは調べない
  - 文字の切れ: ボタンの文字がボタンからはみ出すか、`overflow` で切られたもの。`::before`・`::after` の文字だけで作ったマークやアイコンも、文字の幅を測って調べる
    - `text-overflow: ellipsis` で「…」にする作りは数えない。幅が 0 まで縮んだものは「見えない」として検出する
  - 見えない: 文字があるのに `visibility: hidden` になっているか、大きさが 0 で内容が切られている要素
  - 要素は収まっているのに文書が横に広がったときは、中の文字の矩形から原因を探す
  - 共通の部品にページの CSS が当たる: ヘッダ・メニュー・フッタの中で、ページの CSS を外すと見た目か大きさが変わる要素。サイト共通の CSS（SiteLayout とフォント）は残して比べる
    - 既定・a・b では、閉じたメニュー（`#menu`）の中を比較しない。メニューの中は「メニュー」の状態で比較する
    - 既定・a・b では、ページの CSS があってもなくても、閉じたメニューが表示されていない（`display: none`）ことを確認する。表示されていれば検出する
    - 分けておくと、メニューの中だけに影響する変更（メニューの図柄）では、`local-checks` が既定・a・b を実行し直さずに済む
- はみ出しは原因の要素だけを表示する。親が同じ向きにはみ出していれば、子は表示しない
- 崩れを見つけた組み合わせは開き直し、2 回とも検出したものだけを数える
- 結果
  - 標準出力に、ページ・組み合わせ・状態ごとの崩れを表示する
  - `--json <ファイル>` で JSON に書き出す。`-` なら標準出力に出し、経過は標準エラーに出す
    - 崩れごとに、ページ・幅・状態・要素のパス（`document.querySelector` に渡せる）・矩形・はみ出した量（px）・同じ組み合わせだけを調べ直すコマンドが入る
    - 省いた状態（組み合わせと理由）と、ページで起きた例外・コンソールのエラーも入る。エラーは崩れとして数えない
    - `times` には、すべてのページの所要時間の内訳が入る
  - `--shots <フォルダ>` で、崩れの箇所を囲んだスクリーンショットを書き出す。作業ツリーの外のフォルダだけを渡せる
- 意図したはみ出しや重なりと、前からある崩れは、[scripts/layout-allow.ts](scripts/layout-allow.ts) の許可リストで除く
  - ページとセレクタで指定する。セレクタは崩れを検出した要素（重なりではどちらか）に合わせる。`pair` で重なりの相手を、`widths` で幅を絞れる
  - 前からある崩れには `existing: true` を付ける。修正したら項目を削除する
  - 全ページを既定の幅・配色・状態で調べ、調べられないページがなかったときは、どの崩れにも一致しなかった許可を表示する
- ブラウザは Chrome だけを使う。見つからなければ、環境変数 `CHROME` で Chrome の実行ファイルを指定する（`BROWSER` は参照しない）
- 書体は実行した Mac のもの（ヒラギノ）になる。Android の書体とは文字の幅が違う
- しくみは [scripts/layout.ts](scripts/layout.ts)・[scripts/layout-page.ts](scripts/layout-page.ts) にある。ページを開いた後に結果のばらつきを抑えるしくみは振る舞いの記録と同じ（[scripts/page-driver.ts](scripts/page-driver.ts)）

## ローカルの検査の記録

ブラウザを使う重い検査は CI で実行せず、ローカルで実行して結果を PR 本文に書きます。CI は対象の範囲を変更から計算し直し、本文の記録と照合します。CI で検査そのものは実行しません。今の対象はレイアウト崩れの検査（`bun run layout`）だけです。

```sh
bun run local-checks --dry-run    # 範囲と、実行する検査だけを表示する（依存のインストールもビルドもしない）
bun run local-checks              # 範囲を計算して検査を実行し、PR 本文に貼るブロックを出力する
bun run local-checks --update-pr  # 実行した後、今のブランチの PR の本文にある記録を差し替える
```

- コミットした内容を調べる。作業ツリーに変更があるとエラーで止まる
- 検査の前に `bun install --frozen-lockfile` で依存を `bun.lock` にそろえ、`bun run build` を実行する。`--dry-run` ではどちらも実行しない
  - 範囲はインストールし直す前のローカルの依存で計算する。依存のバージョンの違いで範囲が CI と一致しなければ、照合が失敗する。一致しないまま通ることはない
- すべて成功したときだけ記録を出力する。崩れか調べられないページがあれば終了コード 1
- 記録は本文の `<!-- local-checks:begin` から `<!-- local-checks:end -->` までのブロック
  - PR を出す前に実行したときは、出力されたブロックを本文に貼る。PR を出した後は `--update-pr` で差し替える
  - `--update-pr` は差し替える直前に本文を読み直す。検査中に書き足した本文は残る。読み直してから差し替えるまでの間に書き換えた内容は失われる
  - 差し替えた本文から記録を読み取れないとき（閉じていないコードブロックがあるなど）は、本文を更新せずにブロックを出力する
  - マーカーのコメントは行の先頭にあるものだけを認識する。コードブロックの中のマーカーは記録とみなさない
  - マーカーが欠けていたり 2 組あったりする本文は、読み取りも差し替えもしない。マーカーを修正してから実行する
  - 記録を追加する場所は本文の最後の水平線（使ったモデルの箇条書き）の前
  - 中の JSON には、単位ごとにページのハッシュと調べた幅が入る。本文に表示されるのは要約の 1 行だけ
  - 形式のバージョンは 2。バージョン 1 の記録（単位に分けていないもの）は読み取らないので、実行し直す
- 範囲はページと単位の組で決まる（下の「範囲」）。メニューだけを調べるページは、`bun run layout` に `--state メニュー` を付けて実行する
- 範囲と、範囲に入った理由（ハッシュのもとになったファイルのうち、内容の変わったもの）を表示する
  - 同じページの組に影響するファイルを 1 行にまとめる。メニューだけに影響するファイルの行には「（メニューだけ）」と付ける
- 前回調べたページと単位のうち、ハッシュと幅が今も一致するものは省く
  - 前回の記録は、この worktree で前に出力したものと、`--update-pr` のときの PR 本文のもの
- `--par` は `bun run layout` に渡す
- 同じリポジトリのほかの worktree の `local-checks` とは同時に実行しない。ロックが外れるまで待ち、開始した順に実行する
  - ロックは git の共通ディレクトリ（`git rev-parse --git-common-dir`）の `local-checks.lock`。中に、ロックを取得したプロセスの PID がある
  - 待機中のプロセスは `local-checks.lock.queue` に待機ファイルを置き、開始した順に進む（[scripts/lib/repo-queue.ts](scripts/lib/repo-queue.ts)）。待つ間は先に待っているプロセスの数を表示する
  - ロックを取得したプロセスが終了していれば、待機中のプロセスがロックを引き継ぐ。待機中に終了したプロセスは順番から外す
  - 1 分間ロックを確認しなかった待機中のプロセスは飛ばす。確認を再開したら元の順番に戻る
  - 順番待ちを入れる前のブランチの `local-checks` は、順番を守らずにロックを取得することがある
  - ロックの取得・引き継ぎ・解放は、短い排他制御（`local-checks.lock.mutex`）の中で行う。10 秒たっても排他が外れなければエラーで止まるので、ほかの `local-checks` が動いていないことを確認してから削除する
  - しくみは [scripts/lib/repo-lock.ts](scripts/lib/repo-lock.ts) にある
- `local-checks` を通さずに実行している `bun run layout`・`style`・`behavior` などがあれば、終わるまで待つ（macOS・Linux だけ）
  - 待つのは検査を始める前だけ。始めた後に別のターミナルで実行した検査とは同時に動く

### 範囲

範囲とは、main から分かれた時点とブランチの先頭でハッシュが違う、ページと単位のことです。ページのハッシュはそのページの描画に関わるファイルのパスと内容から作ります。

ハッシュはページごとに 2 つの単位で作ります。

| 単位 | レイアウト崩れの検査の状態 | ハッシュのもと |
| --- | --- | --- |
| 本文 | 既定・a・b | 描画に関わるファイル。ただし、メニューの図柄の出力（`src/pages/menu-art.json.ts`）からだけたどれるものは除く |
| メニュー | メニュー | 本文のハッシュと、メニューの図柄の出力・メニューの部品（`src/components/Rail.astro`）からたどれるファイル |

- メニューのハッシュは本文のハッシュを含む。このため、本文を調べ直すページはメニューも調べ直す
- メニューのハッシュだけが変わったときは、代表のページだけでメニューを調べる
  - 代表は、カテゴリごとに 1 ページと、一覧にないページ（トップ）。前からあるページを優先して選ぶ。選び方は [scripts/local-checks-scope.ts](scripts/local-checks-scope.ts) の `menuPages` にある
  - メニューの内容は、選択中のカテゴリと現在のページを示すマークのほかは、どのページでも同じになる。このことは [test/pages/scope-facets.test.ts](test/pages/scope-facets.test.ts) で確認している
  - ページの CSS は `main` の外に適用されないので、メニューの崩れはページに左右されない。特定のページの処理が新しいメニューとだけ合わずに起きる崩れは、検出できない
  - 一覧を解析できないときは全ページで調べる
- メニューの図柄の出力はメニューの表示だけに使う。レイアウト崩れの検査の既定・a・b では読み込まないので、本文には影響しない。対象の一覧は [scripts/local-checks-scope.ts](scripts/local-checks-scope.ts) の `MENU_ROOTS` にある
- 下の表の「範囲」は、注記がなければ本文とメニューの両方

| 変えたもの | 範囲 |
| --- | --- |
| ページの `.astro`・`src/tools/<ページ>/` の CSS・TS・データ | そのページ |
| `src/components/`・`src/lib/` の部品やモジュール | それを import でたどれるページ |
| `src/layouts/`・`src/styles/site.css` など全ページが読み込むもの | 全ページ |
| `package.json` の依存と `build`・`layout`、`bun.lock`・`tsconfig.json`・`.mise.toml` | 全ページ |
| `astro.config.ts` と、そこからたどれるもの（PostCSS のプラグイン・ブレークポイントの表など） | 全ページ |
| レイアウト崩れの検査のスクリプト（`scripts/layout.ts` からたどれるもの） | 全ページ |
| レイアウト崩れの検査の許可リスト（`scripts/layout-allow.ts`） | 変えた項目のページ。`page: '*'` の項目は全ページ |
| メニューの図柄の出力からだけたどれるもの | 代表のページのメニュー |
| ツールの一覧（`src/data/tools.ts`） | 変えた値を表示するページ（下の「一覧と図柄」）と、代表のページのメニュー。`r` だけなら、そのツールとトップ |
| カードの図柄（`src/lib/cards/arts/`・`src/tools/<ページ>/card-*.ts`）と図柄の索引（`src/data/card-art.ts`） | その図柄のカードを表示するページとトップと、代表のページのメニュー |
| `public/` のフォルダの素材 | そのフォルダを参照するページ。参照するページが見つからなければ全ページ（下の「public/ の素材」） |
| `public/` の直下のファイル（共有の画像を除く）・旧 URL の転送など、ページ以外の出力 | 全ページ |
| 共有の画像（`public/og.png`・`public/og/`） | なし |
| 部品の見本（`src/gallery/`）と、見本だけが読み込むファイル | なし |
| 文書（`.md`）・テスト・CI の設定・ほかの `scripts/`・型だけで読み込むファイル | なし |

#### 一覧と図柄

一覧と図柄の索引は全ページが読み込みますが、影響する部分はページごとに違います。そこで構文を解析し、ページに影響する部分だけを数えます。しくみは [scripts/local-checks-facets.ts](scripts/local-checks-facets.ts) にあります。

| 読み込む部品 | 本文で数える一覧の値 |
| --- | --- |
| `ToolLayout.astro`・`SiteLayout.astro` | ページ自身の `id`・`t`・`d` |
| `RelatedTools.astro` | 関連ツールの欄に表示するツール（選んだ順）の `id`・`t`・`d`・`ic` |
| `ToolCard.astro` | なし（関数だけを使う） |
| `Rail.astro` | なし。メニューの中だけに表示するので、メニューの単位で `r` を除く全項目と現在のページを数える |
| ほかのファイル（`index.astro` など） | ファイル全体 |

- どの部品が読み込んでも、配列のほかのコード（`keys()` など）は数える
- 関連ツールの選び方は [src/lib/page/related.ts](src/lib/page/related.ts) の `relatedOf` にある。関連ツールの欄と範囲の計算が同じ関数を使う
  - 前後の画像比較のように別のコミットどうしを比べるときは、比べるコミットの `related.ts` が今動いているものと違えば絞り込まない
- 図柄の索引はページに表示するカードの図柄のキーの分だけを数える。索引と図柄の表（`src/scripts/card-arts.ts`）から図柄のファイルをたどるときも、そのキーだけをたどる
  - ツールのページでは関連ツールのカードの図柄、トップとメニューではすべての図柄を数える
  - 別の経路（ツールの本体）から同じファイルを読み込んでいれば、そのページに入る
- 一覧は次のときにファイル全体で数える
  - `tools.ts` を解析できないとき
    - `CATS`・`LIST`・`TOOLS` が `const` でない
    - `TOOLS` が `LIST` をそのまま書き出していない
    - 宣言と `typeof` のほかで、この 3 つの名前を使っている
    - 未知の項目がある、`id` が重複している、など
  - 全ページに影響するファイル（ビルドの設定・レイアウト崩れの検査のスクリプト）が一覧を読み込むとき
  - 比べるコミットの `related.ts` が、今動いているものと違うとき
  - 本文では、上の表にない部品が一覧を読み込むページ。このページでは図柄もすべてたどる
  - 本文では、関連ツールの欄に `relatedOf(一覧, ページ)` の結果以外を表示する可能性があるページ。このページでも図柄をすべてたどる。該当するとみなすのは次のとき
    - 関連ツールの欄を、`ToolLayout.astro` 以外が読み込むとき
    - `ToolLayout.astro` が、`<RelatedTools current={id} />` の形で自身の `id` をそのまま渡していないとき。式の波括弧の中（`{cond && …}`・`{xs.map((id) => …)}`）に置くときも含む
    - 関連ツールの欄が、次の形になっていないとき
      - `tools.ts` の `TOOLS` を `related.ts` の `relatedOf` に直接渡す（`relatedOf(TOOLS, current)`）
      - 結果をそのまま `{list.map((t) => <ToolCard t={t} />)}`（式の波括弧の外）で `ToolCard.astro` に並べる
      - 当てはまらない例: 一覧を加工する、props で受け取る、選んだ後に並べ替える、`current` を書き換える、別のファイルから同じ名前で読み込む
    - 次の 2 つは前提とし、ここでは確認しない。ページが `ToolLayout` に渡す `id` はページ名と同じであること、部品が一覧の項目を書き換えないこと
  - メニューでは、`Rail.astro` と `src/pages/menu-art.json.ts` のほかが一覧を読み込むとき（全ページのメニュー）
- 図柄の索引は、次のときにファイル全体で数え、図柄もすべてたどる
  - `card-art.ts` を解析できないとき
    - `ARTS` が `const` でない
    - `ARTS` の値が名前空間の import でない
    - `ARTS` と図柄の import のほかで、図柄の名前かキーを使っている（`ARTS['sq']`・`ARTS.sq`）
    - `ARTS[…]` の添字が名前以外の式になっている、など
  - `ARTS` を次の 3 つ以外の形で読むとき。3 つはどれもすべての図柄を同じように扱う形で、関数と表は定義したファイルの中では使わない
    - `typeof ARTS`
    - 引数で取り出す関数（`const artAt = (key) => ARTS[key].art(0)`）。引数は既定値のない 1 つだけで、本体は式とし、引数は `ARTS[…]` の添字にだけ使う
    - 全図柄の表（`const ART = Object.fromEntries(entries.map(([k, m]) => [k, m.art]))`）。`entries` は `Object.entries(ARTS)`
  - 索引と図柄の表が違うファイルを参照するとき。索引の型にない読み込みがあるときと、図柄の表の glob が同じ図柄のファイルを 2 度読み込むときも同じ
  - 全ページに影響するファイルが索引か図柄の表を読み込むときと、比べるコミットの `related.ts` が違うとき
  - ページごとの判定では、カードの部品・関連ツールの欄・索引・図柄の表を、上で決めた部品以外が読み込むとき
- カードの部品が、表示するカードの図柄だけを `artAt(t.ic)` で読む前提で絞り込んでいる。ほかの図柄も読む書き方（予備の図柄など）に変えるときは、絞り込みの処理も修正する
- 一覧と図柄の索引は別々に判定する。一方をファイル全体で数えても、もう一方は絞り込むことがある
- 数えない値が部品の出力に現れないことは、[test/pages/scope-facets.test.ts](test/pages/scope-facets.test.ts) で確認している
  - カードの部品と、ツールのページ 1 つ（`timer555`）を、一覧の値を変えて描画し、結果を比較する。ページの描画では、`ToolLayout`・`SiteLayout`・関連ツールの欄・ヘッダを通る
  - 部品の使い方を変えてテストが失敗したら、`scripts/local-checks-facets.ts` と `scripts/local-checks-scope.ts` の用途の表も修正する
- 図柄を追加すると、全ページが読み込む JS（`card-motion` の図柄の表と、全図柄をまとめた `card-worker`）が変わる。ただし、この変更は範囲に入れない
  - 図柄のファイルを読み込むのは、カードにポインタが入ったとき（マウスを乗せる、指で触れる）だけで、開いた直後の表示には使わない
  - 読み込みに失敗したときは Worker で描画する

#### public/ の素材

`public/` の素材は import せず、URL の文字列で読み込みます。そこで、ページの描画に関わるファイルの文字列から、参照しているフォルダを探します。しくみは [scripts/local-checks-public.ts](scripts/local-checks-public.ts) にあります。

- フォルダ名の直後に `/` が続く文字列を、そのフォルダへの参照とみなす
  - `'moon/color8.jpg'`・`` `${BASE}jupiter/${file}.webp` ``・`` `${base}photos/halo/${id}.jpg` `` など
  - フォルダ名だけを入れた変数（`const DIR = 'moon'`）も、参照に数える
  - 調べるのは TS・Astro・CSS だけ。`src/` の JSON・SVG・HTML か `public/` の JSON に素材の URL を書くと範囲から漏れるので、`bun run test` が失敗する
  - import の指定・コメント・ページへのリンク（`<a href="../moon/">`）は調べない
- フォルダの単位で数える。画像を 1 枚変えると、同じフォルダの別の画像だけを読み込むページも範囲に入る
- 共通のモジュールが参照するフォルダは、そのモジュールを import でたどれるすべてのページに入れる
- 次のものは全ページに入れる
  - どのページも参照しないフォルダ。旧 URL のために残した `electric/`・`filter/`・`svg/` も、転送の表が全ページに影響するので同じ扱いにする
  - `public/` の HTML・CSS・JS。中からほかの素材を読み込むことがあるため
- フォルダ名が文字列に現れない書き方（`` `${BASE}${dir}/a.png` ``・`join('public', dir)`）のあるページには、すべてのフォルダの素材を入れる
  - 範囲が広がるので、フォルダ名は URL の文字列に書く。この書き方が `src/` にあると `bun run test` が失敗する
  - 判定するのは、`BASE_URL`・`base`・`baseUrl`・`/tools/`・`public` と、同じファイルで `BASE_URL` を代入した変数に続くもの
- 次の書き方は検出できず、範囲から漏れるので使わない
  - base を別の名前の引数で受け取り、その後に変数でフォルダ名をつなぐ
  - フォルダ名だけを関数に渡し、別のファイルで `/` をつなぐ（`load('moon')`）

#### ファイルのたどり方

- ページの描画に関わるファイルは、ページの `.astro` から import をたどって集める
  - たどるのは、TS と Astro の import・`export … from`・`import()`・`new URL('./worker.ts', import.meta.url)`・`import.meta.glob`・CSS の `@import` と `url()`・`?url` や `?raw` で読み込む素材
  - 型だけの import（`import type`）と、`.astro` の属性のある script（`is:inline` など）の中はたどらない
  - `src/pages/<ページ>/` の出力（solar-eclipse の JSON など）は、そのページに入れる
- どのページからもたどれない `src/` のファイルは、`src/tools/<ページ>/` の中ならそのページ、外なら全ページに入れる。ビルドが fs で読み込むデータ（solar-eclipse の CSV など）があるため
  - 部品の見本と、見本からだけたどれるファイルは除く。公開するサイトに含まれないため
  - `src/tools/` の外にたどれないファイルがあると、`bun run test` が失敗する（[test/scripts/local-checks.test.ts](test/scripts/local-checks.test.ts)）。使わなくなったファイルを削除し忘れたときも失敗する
  - たどる処理の漏れのうち、テストで見つかるのはこの全ページに入る分だけ。別のページが直接読み込むファイルの漏れは見つからない。import の書き方を増やしたら、たどる処理にも追加する
- 関係のない main の変更を取り込んでも、範囲のページに影響するファイルが変わらなければハッシュは変わらない。検査を実行し直さなくてよい
- main が進んでも、ブランチに取り込まなければ範囲もハッシュも変わらず、記録は有効なままになる。このため、main と衝突しない限り取り込まない
  - 取り込むと、範囲のページに影響するファイルのうち、main でも変わっていた分を検査し直すことになる。ツールの一覧が変わっていれば、代表のページのメニューも検査し直す
- `@media` のブレークポイント（`min-width`・`max-width`）を追加・削除するか値を変えると、そのファイルを読み込むページで、ブレークポイントの前後の幅も調べる
  - `min-width:1000px` なら 999 と 1000、`max-width:620px` なら 620 と 621
  - 200 px より狭い幅と 4000 px より広い幅は追加しない（`bun run layout` が開けない）
  - 名前付きのブレークポイント（`(--pc)`）と `widthQuery('--pc')` は、[src/lib/ui/breakpoints.ts](src/lib/ui/breakpoints.ts) の表で値に変換して数える
  - CSS のブレークポイントは、`@media` の祖先の規則と直下の規則のセレクタと組にして数える。同じファイルの中で 2 つの規則のブレークポイントを入れ替えても、両方の前後の幅を追加する
    - 祖先と直下のセレクタが同じ 2 つの `@media` でブレークポイントを入れ替えたときは検出できない
  - CSS（`.astro` の `style` を含む）は PostCSS で解析し、TS（`.astro` のフロントマターと `script` を含む）とブレークポイントの表は TypeScript の構文木で解析する。入れ子の `@media` も数え、コメントの中は数えない
  - `.astro` の `media` 属性（`<source media="…">`）も数える
  - 解析できない CSS では、中のブレークポイントがすべて変わったとみなす
  - ブレークポイントの表は名前ごとに数える。2 つの名前の値を入れ替えても、両方の前後の幅を追加する
  - ブレークポイントの中の規則の内容を変えるだけなら、幅は追加しない
  - ページが新しく import し始めたファイルと import しなくなったファイルでは、その中のすべてのブレークポイントの前後の幅を追加する。メニューの図柄の出力が読み込み始めたファイルと、読み込まなくなったファイルも同じ
  - 新しいページは既定の幅だけで調べる。読み込むファイルのブレークポイントをすべて追加すると、幅が数十になるため
- Renovate の PR にも同じ規則を適用する。依存を更新すると `bun.lock` が変わるので、全ページが対象になる
  - ローカルに取り込んで検査を実行し、記録を本文に貼る
  - Renovate が PR を更新すると、本文が作り直されて記録が消える。依存のバージョンも変わるので、検査を実行し直す

### CI での照合

[.github/workflows/local-checks.yml](.github/workflows/local-checks.yml) が、PR を開いたとき・push したとき・本文を書き換えたときに記録を照合します。チェックの名前は `local-checks` で、必須のチェックです。

- 照合するのは PR のブランチの先頭のコミットで、GitHub が作るテスト用のマージコミットではない
- 範囲が空なら、記録がなくても通る
- 失敗するのは次の 4 つ
  - 記録がない
  - 記録が古い（記録の後に、範囲のページの描画に関わるファイルが変わった）
  - 範囲の漏れ（記録にないページと単位がある、または調べていない幅がある）
  - 記録を読み取れない
- 本文は信頼できない入力として扱う。式で `run:` に埋め込まず、API から取得してファイルに書き出す
- 防ぐのは検査の実行し忘れ・古い記録の使い回し・ページや幅の漏れ。記録の偽装は防がない
- しくみは [scripts/local-checks.ts](scripts/local-checks.ts)・[scripts/local-checks-scope.ts](scripts/local-checks-scope.ts)・[scripts/local-checks-record.ts](scripts/local-checks-record.ts) にある

## 前後の画像比較

サイト全体の見た目を変える PR で、ユーザーが改修の前後を並べて見るためのツールです。画素の差で合否は決めず、差のある部分を一覧にして人が見ます。CI では実行しません。

```sh
bun run shot-diff                              # main から分かれた時点と HEAD を比較する
bun run shot-diff adpcm parts                  # ページを絞る（見本は parts・parts/instrument など）
bun run shot-diff --base <rev> --head <rev>    # 比較する 2 つのコミットを指定する
bun run shot-diff --all --state 既定           # 全ページを開いた直後だけ
bun run shot-diff --scheme light,dark --state 既定,開,メニュー
```

- 比較するコミット
  - 既定は、origin の main から分かれた時点（基準）と HEAD（比較対象）。最初に origin の main を取得する
  - 撮影するのはコミットした内容で、作業ツリーの変更は含まない
  - 2 つのコミットを作業ツリーの外（一時フォルダの `tools-shot-diff/build-<コミット>`）に書き出し、依存をインストールしてビルドする。部品の見本も含める
  - 同じコミットのビルドは使い回す。新しい 4 つだけを残し、古いものは削除する
  - ほかの worktree の `shot-diff` とは同時に実行しない。ロック（一時フォルダの `tools-shot-diff/lock`）が外れるまで待つ
    - 古いビルドを削除するときに、別の実行で使用中のビルドを消さないため。ロックのしくみは local-checks と同じ（[scripts/lib/repo-lock.ts](scripts/lib/repo-lock.ts)）
- 撮影するページ
  - ページ名を省略すると、local-checks と同じ範囲（「ローカルの検査の記録」の「範囲」）のページと、部品の見本の 4 ページ
    - 基準にだけあるページ（削除したページ）も追加する。範囲の計算では、比較対象のページだけを数えるため
  - `--all` で全ページと見本。ページ名と一緒には指定できない
  - 片方のコミットにしかないページも撮影し、「基準だけ」「比較対象だけ」として並べる
- 撮影する組み合わせ
  - 幅: ページは 412 × 915 px（スマホ）と 1280 × 900 px。見本は 1000 × 900 px も撮影する。`--width` で置き換える（追加ではない）
  - 配色: ページは明だけ。見本は明と暗。`--scheme` で置き換える
  - 状態: 既定は「既定」と「開」。`--state` で置き換える。意味はレイアウト崩れの検査と同じ
    - 既定: 開いた直後
    - 開: 既定の状態から、折りたたみを開いた後。メニューを撮影しないときも同じだけ時間を進めてから開き、撮影する時刻をそろえる
    - a・b: レイアウト崩れの検査と同じ設定で開き直した後。設定は基準のコミットで作り、両方のコミットに使う
    - メニュー: 上部のメニューを開いた後。ボタンを押してもメニューが表示されなければ、撮影できない組として数える
  - ページの高さ全体を撮影する。30000 px を超える分は撮影しない
- 結果のばらつきを抑えるしくみは振る舞いの記録と同じ（[scripts/page-driver.ts](scripts/page-driver.ts)）
  - 加えて、ブラウザの描画を CPU の 1 スレッドに限り、文字のアンチエイリアスがばらつかないようにする。同じコミットを 3 回撮影し、すべての画素が一致することを確認した
  - 前後の画素を比較する。PNG のバイト列が違っても、画素が同じなら差なしとする
  - 前後で違う組は両方のコミットを 1 つずつ開いて撮影し直す。どちらかで 1 回目と 2 回目が違えば（2 回目に撮影できなかったときも）、「揺れ」として差と分ける
    - 「揺れ」の組に載せるのは、前後が違った回の画像。どの回かを一覧に書く
    - 1 回目は両方のコミットを同時に開く。負荷によって描画の終わる時間が変わるページ（halo の写真など）では、同時に開いた順番の違いが前後の差に出る。このため、撮影し直すときは 1 つずつ開く
- 一覧
  - 一時フォルダの `tools-shot-diff/reports/<日時>/` に、`index.html`・`index.json`・画像を書き出す。今回を含めて新しい 3 つだけを残す
  - `--out` で保存先を変える。作業ツリーの外の、空かまだないフォルダだけを指定できる。`reports/` の外に保存したものは削除しない
  - 差のある組ごとに、違う画素のある行を範囲にまとめ、前・後・差の 3 枚を並べる。差の画像では、違う画素を赤、ほかを淡い灰色で示す
    - 1 つの範囲は 1200 px で区切り、1 組に 10 個まで並べる。前後の全体の画像へのリンクも付ける
    - 高さが変わると、そこから下はすべてずれて差になる。全体の画像で見比べる
  - 差のない組はページごとの数だけを表示する。30000 px より下を撮影していない組は、名前を表示する
  - `index.json` には、組ごとの見出し・区分（差あり・揺れ・片方だけ・差なし）と、前・後・差の画像のファイル名が入る。一覧を分けて並べ直すときに使う
  - ページで起きた例外とコンソールのエラーも `index.json` に入る（a・b の設定を作る回と撮影し直した回を含む）。エラーは差として数えない
- 終了コードは差があっても 0。撮影できない組があるか、1 組も撮影できなかったときは 1、引数の誤りは 2
- 全 103 ページで 17 分ほど（`--par 4`）。一覧は 700 MB ほどになる
  - halo は 1 ページで 1〜5 分かかる。同時に撮影するほかのページも遅くなる
- ばらつきと差の限界
  - 同じコミットどうしで比較しても、数ページで「揺れ」が出る。412 px で折りたたみを開いた後に多い
  - 同じコミットどうしで、文字のわずかな違いが差として出ることがある（bifurcation の表の添字で 100 画素ほど）
  - 「揺れ」も差と同じく、前・後・差の画像を並べる。見るときはどちらのコミットがばらついたかを確認する
- ブラウザは Chrome だけを使う。見つからなければ環境変数 `CHROME` で指定する
- しくみは [scripts/shot-diff.ts](scripts/shot-diff.ts) にある。PNG の読み書きは [scripts/lib/png.ts](scripts/lib/png.ts) が行う

## 部品の見本

共通の部品とサイト共通のクラスを並べたページです。部品の見た目の変化を、前後の画像比較でページとは別に確認するために使います。公開するサイトには含めません。

- フォルダは [src/gallery/](src/gallery/)
  - 小文字で始まる `.astro` が見本のページ。大文字で始まるもの（`Nav.astro`）は見本の中で使う部品
  - ページは 4 つ: `parts`（汎用の部品）・`parts/instrument`（楽器のパネル）・`parts/input`（音声入力のパネル）・`parts/player`（再生・日時・観測地）
  - 決まった `id` の部品は 1 ページに 1 つしか置けないので、ページを分けている
- 表示される場所
  - 開発サーバ（`bun run dev`）では `/tools/parts/` に表示される
  - ビルドには、環境変数 `TOOLS_GALLERY=1` のときだけ含まれる。サイトマップには入れない
  - 追加しているのは [scripts/gallery.ts](scripts/gallery.ts)（Astro のインテグレーション）
- 動き
  - ページと同じ制御（`Choice`・`ParamGroup`・`Toggle`）を [src/gallery/client.ts](src/gallery/client.ts) の `initGallery` で動かす
  - 設定は `localStorage` に読み書きしない（[src/lib/ui/store.ts](src/lib/ui/store.ts) の `noStore`）。ほかのページの保存した設定にも触れない
  - サイト全体で保存した配色を読み込み、その配色で開く。切り替えても保存しない（[src/lib/page/site.ts](src/lib/page/site.ts) の `holdTheme`）
    - 前後の画像比較では、この保存した配色を使って明と暗を撮影する
  - 押した状態・警告・無効などの見た目は、見本の `script` で制御を動かして作る。要素が欠けていれば例外を投げる（`$()`）
  - `Busy` は表示された後の状態にする。撮影ではアニメーションを止めるので、そのままだと表示される前の透明な状態で写る
  - 通知（`Toast`）はマークアップだけを置き、表示しない。画面の下に固定され、本文の行を隠すため
- 漏れの検査: [test/pages/gallery.test.ts](test/pages/gallery.test.ts)
  - `src/components/` の部品が、見本のページから import でたどれて、タグとして置かれているか
  - `src/styles/site.css` のクラスが、見本の HTML に出るか
  - 並べないものは、テストの表（`SKIP_COMPONENTS`・`SKIP_CLASSES`）に理由と一緒に書く。並べるようになったら表から削除する。削除し忘れるとテストが失敗する
  - 部品やクラスを追加したら、見本にも並べる
- 見本のページも [test/pages/markup.test.ts](test/pages/markup.test.ts) で描画し、`id` の重複を探す
- 見本だけを変えても local-checks の範囲には何も入らない

## データを作るスクリプト

リポジトリに入れるデータや画像を作るスクリプトは、`package.json` に `data:<名前>` で載せています。引数と出典は各スクリプトの先頭のコメントにあります。

- 元のファイルを残して使い回すスクリプトは、OS の一時ディレクトリの `nanase-tools-*` に保存する。保存先は引数で変えられる
- 複数のスクリプトが使う処理は `scripts/lib/` に置く
- `data:math-font` と `data:milky-way-center` だけは Python で動く。後者には numpy・scipy・pillow・astropy も必要

## 共有の画像

共有したときに表示される画像（OGP）と README の冒頭の画像は、カードの図柄から作ります。

| 画像 | 使う場所 | 作り直すコマンド | 作り直すとき |
| --- | --- | --- | --- |
| `public/og/<id>.png` | 各ツールのページの共有 | `bun run data:og-pages` | ページを追加したとき。図柄とその色（`site.css`）・ページ名・カードの説明・画像の配置を変えたとき |
| `public/og.png` | トップの共有 | `bun run data:og-image` | 並べている図柄か副題を変えたとき |
| `.github/banner.svg` | README の冒頭 | 同上 | 同上 |

`data:og-pages` は、古くなった画像とまだない画像だけを作ります。`--all` を付けるとすべて作り直します。

- 選んだ色と作ったときのハッシュを [scripts/og-pages.json](scripts/og-pages.json) に記録する。画像と一緒にコミットする
- 画像が古い・足りない・記録と一致しないときは、`bun run test` が失敗する（[test/scripts/og-pages.test.ts](test/scripts/og-pages.test.ts)）
- 文字の折り返しや色の選び方のように、HTML に現れない部分を変えたら、[scripts/lib/og-page.ts](scripts/lib/og-page.ts) の `VERSION` を上げる
- 画面では共有のメニューの中にだけ、決まった寸法で表示される。画像が変わっても配置は変わらないので、local-checks の範囲には入れない

フォントは Google Fonts から取得し、PNG は Edge か Chrome のヘッドレスで撮影します。ブラウザは決まった場所から探します（Windows は Edge、macOS は Edge と Chrome、Linux は Edge・Chrome・Chromium）。別の場所のブラウザを使うときは、環境変数 `BROWSER` で指定します。

## 残ったプロセスの終了

開発サーバやヘッドレスブラウザのプロセスが残ると、worktree を削除できなくなります。`bun run reap` で終了させます。

```sh
bun run reap                  # 残ったヘッドレスブラウザを終了する
bun run reap -Worktree .      # この worktree の開発サーバなども終了する
bun run reap -DryRun          # 終了せずに一覧だけを表示する
```

- 終了させるのは、使っていたプロセスが終わったヘッドレスブラウザと、コマンドラインに worktree のパスを含む node・bun・deno
  - ブラウザはプロファイルが一時フォルダにあるものだけを対象にする。普段使うブラウザには影響しない
  - 判定の処理は、Windows は [scripts/reap.ps1](scripts/reap.ps1)、macOS と Linux は [scripts/lib/reap.ts](scripts/lib/reap.ts) にある。終了させる対象は同じ
  - macOS と Linux では、引数を `--worktree`・`--dry-run` の形でも渡せる
- 開発サーバ（`bun run dev`）は次のときに自動で終了する。しくみは [scripts/dev-lifetime.ts](scripts/dev-lifetime.ts) にある
  - 起動したターミナルやコマンドが終わったとき。Windows では親を止めても子が残るので、起動時に親をたどって調べたプロセスを 5 秒ごとに確認する
  - ページへのリクエストも HMR の接続もないまま 60 分が過ぎたとき。時間（分）は環境変数 `TOOLS_DEV_IDLE_MIN` で変え、0 なら確認しない
- スクリプトからブラウザを動かすときは [scripts/headless.ts](scripts/headless.ts) の `launchHeadless` を使う
  - 例外や Ctrl+C で終わっても、ブラウザを終了してプロファイルを削除する

## 旧 URL の転送

旧 URL（`/tools/electric/timer555.html` など）と新 URL の対応は [src/data/redirects.ts](src/data/redirects.ts) にあります。ビルドすると、旧パスに転送のページが作られます。

本番の転送は Cloudflare の Bulk Redirects で行います。

1. `bun run data:redirects` で `redirects/cloudflare.csv` を作り直す
2. ダッシュボードの Bulk Redirects で、リストに CSV を取り込む
