# 開発の手引き

Astro と TypeScript で作っています。UI のフレームワークは使いません。見た目と動作は [design/](design/README.md) の決定に従います。

## コマンド

| コマンド | 内容 |
| --- | --- |
| `bun run dev` | 開発サーバを起動する（<http://localhost:4321/tools/>） |
| `bun run build` | `dist/` へビルドする |
| `bun run preview` | ビルド結果を開く |
| `bun run check` | 型を検査する（astro check） |
| `bun run lint` | Biome で検査する。`lint:fix` で直す |
| `bun run test` | Vitest でテストする |
| `bun run coverage` | テストの網羅率を測る |
| `bun run dist-diff` | ビルドした HTML を前後で比べる |
| `bun run behavior` | ページを開いた振る舞いを前後で比べる |
| `bun run layout` | 全ページを開き、はみ出し・重なり・文字の切れなどの崩れを探す |
| `bun run wording` | 日本語の文言から、使わない語と多すぎる読点を探す（下の「文言の書き方と検査」） |
| `bun run local-checks` | 変更から調べる範囲を決めて崩れの検査を流し、PR 本文に貼る記録を出す（下の「ローカルの検査の記録」） |
| `bun run shot-diff` | 改修の前後でページと部品の見本を撮り、差のある所を並べた一覧を出す（下の「前後の画像比較」） |
| `bun run data:<名前>` | リポジトリに入れるデータや画像を作り直す（下の「データを作るスクリプト」） |

Astro と Vitest は mise が入れた Node で動きます。版は `.mise.toml` で決まります。PATH にほかの版の Node があっても使わず、版が違えば止まります。仕組みは [scripts/node.ts](scripts/node.ts) にあります。

曲・地図・衛星などのデータを作り直すコマンドは、各ページの `src/tools/<id>/SOURCES.md` にあります。曲を直す手順は [docs/scores.md](docs/scores.md) にあります。

## import の書き方

`src/lib/` と `src/components/` の中身は、別の階層から読むときに別名で書きます。`../../lib/` のような相対パスは使いません。

```ts
import { clamp } from '@lib/math';
import Panel from '@components/Panel.astro';
```

- 別名は `tsconfig.json` の `paths` に定義している。Astro・`astro check`・Vitest は、ここから解決する
- 同じフォルダの `./` と、`src/lib/` の中同士の相対パスはそのまま使う
- `src/` で相対パスの `lib/`・`components/` を読むと、`bun run lint` が止める（`noRestrictedImports`）
- `test/` と `scripts/` は、別名ではなく `../src/lib/…` のような相対パスで読む
- ほかのページの `src/tools/<id>/` は読まない
  - 2 枚以上のページが使うものは `src/lib/` か `src/components/` へ移す
  - 読むと `bun run test` が落ちる（[test/lib/tool-imports.test.ts](test/lib/tool-imports.test.ts)）
  - 例外はカードの図柄の `tools/<id>/card-<キー>.ts` で、図柄を集めるファイルだけが読む

## CI と公開

GitHub Actions（[.github/workflows/ci.yml](.github/workflows/ci.yml)）が、PR と main への push のたびに lint・型検査・テスト・ビルドを別々のジョブで並べて走らせます。必須のチェック名 `check` は、4 ジョブの結果をまとめるジョブの名前です。ブラウザを使う重い検査は CI で流さず、手元で流した記録を別のワークフローが照らします（下の「ローカルの検査の記録」）。main へ push すると、ビルド結果を GitHub Pages へ公開します。

テストは `--shard` で 2 つのジョブに分かれ、ファイル単位で振り分けられます。1 つのファイルが全体の時間を決めないよう、重いテストは describe の単位で `<名前>-<部分>.test.ts` に分け、共通の準備は `<名前>-helpers.ts` に置きます。

依存の更新は [Renovate](https://docs.renovatebot.com/) が PR にします。

- 設定は [renovate.json](renovate.json)
- TypeScript は 6 系、Node は v26 系に留める
- 自動ではマージしない
- 公開直後に乗っ取られた版を避けるため、依存の更新は公開から 3 日待つ
  - Renovate の PR は [renovate.json](renovate.json) で待たせる。Node は公開日に時刻がないので 4 日待つ
  - `bun.lock` に新しく入れる版は [bunfig.toml](bunfig.toml) で制限する
    - 手元の `bun install`・`bun add` にも効く。すでにロックした版はそのまま使う
  - 脆弱性の警告を受けて Renovate が作る PR は 3 日待たない
    - 公開から 3 日たたない修正版が必要なときは、`bun.lock` の更新に失敗することがある
    - 急ぐときは PR のブランチで `bun update <パッケージ名>@<修正版> --minimum-release-age=0` を打つ
    - `git diff -- package.json bun.lock` で、修正版以外の版が入っていないことを確かめてからコミットする
- Renovate の PR は、手元に取り込む前に差分を確かめる（下の「Renovate・外部の PR を取り込む前の確認」）

## PR を出す前に流す検査

CI は、サイト全体を壊す変更が main に入るのを防ぐ最終手段です。手元で流せる検査は、時間がかかっても手元で流します。CI が通っても、手元の検査を省く理由にはなりません。

変更に応じて、次の順に流します。中身と引数は各節にあります。

1. 変える前に、main で比べるための基準を取る
   - CSS を組み直すか、共通の CSS や部品（`src/styles/`・`src/components/`・`src/layouts/`・`src/lib/ui/`）を変えるなら、`bun run style save <保存先>`（「計算後スタイルの記録」）
   - 画面を動かすコード（`client.ts` など）を組み直すなら、`bun run behavior save <保存先>`（「振る舞いの記録」）
   - 出力を変えないはずのリファクタリングなら、`bun run dist-diff save <保存先>`（「出力 HTML の比較」）
   - 上の 3 つは、main でビルドしてから記録する
   - 音の配線を組み直すなら、開発サーバを起動して `bun run audio-golden save <保存先>`（「音の出力の固定」）
2. `bun.lock` か `.mise.toml` が変わったら、`mise install`、`bun install --frozen-lockfile` の順に打ち、ツールと依存の版をそろえる
3. どの変更でも、変えた後に `bun run lint`・`bun run check`・`bun run test` を流す
   - 日本語を書いたら `bun run wording --changed` も実行する（「文言の書き方と検査」）
4. 1 で基準を取ったものは、作業のブランチで比べる。差が意図したものだけかを確かめる
   - `style`・`behavior`・`dist-diff` は、作業のブランチでビルドし直してから比べる
   - 新しいページを足したら「画面の揺れ」を、音を鳴らすページなら「音の大きさ」も確かめる
5. コミットしてから `bun run local-checks` を流し、出た記録を PR 本文に貼る（「ローカルの検査の記録」）
   - 文書だけの変更でも流す。範囲が空なら検査は流さず、記録だけを出す
   - PR を出した後に push したら、`bun run local-checks --update-pr` で記録を差し替える
6. 見た目が変わる PR では、`bun run shot-diff` で前後を撮り、出た一覧をユーザーに見てもらう（「前後の画像比較」）
   - 既定の範囲は、local-checks と同じページと部品の見本。畳んだところを開いた後も撮る
   - 既定で撮らない状態（a・b・メニュー）と配色は、変更が効くなら `--state`・`--scheme` で撮る
     - どちらも既定を置き換える。既定の分も撮るなら並べて渡す（`--state 既定,開,メニュー`）
   - 見てもらった範囲（版・ページ・幅・配色・状態）を、PR 本文の「確認」に書く
   - ユーザーの承認は要らない。差が意図したものかを見てもらう

## Renovate・外部の PR を取り込む前の確認

Renovate や外部の人の PR を手元に取り込むと、`bun install`・`bun run` で PR のコードが手元で動きます。Renovate の PR でも、依存の乗っ取りで不審な中身が入ることがあります。取り込む前に差分だけを読み、次の項目を確かめます。

不審な点が 1 つでもあれば、取り込まず、何も流さずにユーザーに判断を仰ぎます。

### 取り込む前にしないこと

次の操作で、PR のコードが動くことがあります。確かめ終わるまで、次の操作はしません。

- `gh pr checkout` や、PR のブランチを作業ツリーへ出すこと
  - mise を有効にしたシェルでは、作業ツリーに入ると PR の `.mise.toml` を読む
- `bun install`（`bun run local-checks` も、崩れの検査を流すときに打つ）
  - リポジトリのルートにある `package.json` の `preinstall`・`postinstall`・`prepare` などが動く
- `bun run local-checks --dry-run` を含む、すべての `bun run`
  - `scripts/`・`test/`・設定のファイル（`astro.config.ts`・`vitest.config.ts` など）・`.astro` のフロントマターは、PR の版が動く
  - bun は `.env` を自動で読む

差分は、作業ツリーに出さずに読みます。取ってきたコミットの ID を控え、確かめるのも取り込むのもその ID にします。`FETCH_HEAD` はほかの `git fetch` で書き換わるので、控えずに使いません。

```sh
git fetch origin main                                            # 比べる main を新しくする
git fetch origin pull/<番号>/head && git rev-parse FETCH_HEAD   # 出た ID を控える
gh pr view <番号> --json author,headRefOid,title                # headRefOid が控えた ID と同じか
git log --format='%h %an <%ae>' origin/main..<ID>               # コミットと作者
git diff --name-status origin/main...<ID>                       # 変わったファイルの一覧
git diff origin/main...<ID> -- bun.lock                         # ファイルを絞って読む
```

`headRefOid` が控えた ID と違えば、PR が途中で更新されています。取ってくるところからやり直します。

### 確かめる項目

次の項目を、PR の差分で確かめます。外部の PR では差分のすべてのファイルを読み、下の項目は特に見るところとして使います。

- 出した人とコミット
  - Renovate の PR は、PR の作者（`author.login`）が `app/renovate`、すべてのコミットの作者が `renovate[bot]` かを確かめる
  - 作者が合っていても、差分の確認は省かない
- 変わったファイルの一覧が、PR の名前や本文に書かれた更新の中身と合っているか
  - Renovate の PR で変わるファイルの目安
    - npm の依存の更新: `package.json`・`bun.lock`
    - Node・bun の更新: `.mise.toml`。bun は `package.json` の `packageManager` も
    - GitHub Actions の更新: `.github/` の `uses:` の行
  - 目安のほかのファイルが変わっていれば、理由が分かるまで取り込まない
- `package.json`
  - 上がった版が、PR の名前や本文の版と合っているか
  - `scripts` の変更。特に `preinstall`・`install`・`postinstall`・`prepare` は `bun install` で動く
  - `trustedDependencies` の追加・変更・削除（下の「依存のインストール時のスクリプト」）
    - 項目ごと消すと、bun が持つ許可の一覧がまた使われる
  - `patchedDependencies` と、対応する `.patch` の追加と変更。取得元と版が同じでも、入る依存の中身を変えられる
  - 依存の取得元が、npm の版の範囲以外（`git+`・`github:`・`https:`・`file:`・`link:` など）になっていないか
- `bun.lock`
  - 新しく入ったパッケージの名前
    - 増えていれば、上げた依存が新しく使い始めたものとして筋が通るかを確かめる
  - 取得元。npm から取るパッケージは、各行の 2 つ目の欄が `""` になる
    - URL や `git`・`github`・tarball の取得元が入っていれば不審
  - `trustedDependencies` の追加・変更・削除
  - 版が同じなのに `sha512-` の値だけが変わった行
  - 新しい版の公開から 3 日たっているか。`bun pm view <名前> time` で版ごとの公開日が出る
    - `bun install --frozen-lockfile` は `bunfig.toml` の `minimumReleaseAge` を当てず、`bun.lock` の版をそのまま入れる
    - 3 日たっていなければ、脆弱性の修正版でもユーザーに判断を仰ぐ
- `bunfig.toml`・`.npmrc`・`renovate.json`
  - `minimumReleaseAge` を外す・短くする変更と、`minimumReleaseAgeExcludes` の追加
  - 取得元（registry）の変更、`preload` と `[install.security]` の `scanner` の追加、スクリプトを動かす設定（`ignoreScripts` など）の変更
  - `.npmrc` は今はない。足されていれば不審
- `.env`・`.env.*` と mise の設定
  - `.env` は今はない。足されていれば不審
  - `.mise.toml` は、版の行のほかに `[env]`・`[hooks]`・`[tasks]` などが足されていないか
  - ほかの名前の mise の設定ファイル（`mise.toml`・`.mise/` など）が足されていれば不審
- `.github/`
  - ワークフローと `actions/` の変更。権限（`permissions`）の追加、シークレットの読み出し、PR の本文や名前を `run:` へ式で埋め込む書き方
  - Actions の更新は、`uses:` の取得元が同じで、版だけが変わっているか
- 手元で動くコード
  - `scripts/`・`test/`・ビルドやテストが読む設定（`astro.config.ts`・`vitest*.config.ts`・`tsconfig.json`・`biome.json`）・`src/` のビルド時に動くもの（`.astro` のフロントマターなど）
  - 外への通信、`~/` やリポジトリの外のファイルの読み書き、`eval`・`child_process`、読めないように詰めたコード

### 依存のインストール時のスクリプト

bun は、依存の `preinstall`・`postinstall` などを既定では動かしません（[Lifecycle scripts](https://bun.com/docs/pm/lifecycle)）。このリポジトリでは `package.json` の `trustedDependencies` に esbuild だけを書き、実行を許すパッケージを esbuild に絞っています。

- `trustedDependencies` を書くと、bun が持つ許可の一覧は使われない
  - 一覧は `bun pm default-trusted` で出る。sharp など、bun の一覧にだけ載ったパッケージが依存に入っても、スクリプトは動かない
  - 止めたスクリプトは `bun pm untrusted` で出る。今は 0 件
  - 書いた一覧は `bun.lock` にも入る
- esbuild の `postinstall` は、許していてもふだんは動かない
  - bun は、OS と CPU に合う `@esbuild/<OS>-<CPU>` を入れたときに、esbuild のスクリプトを飛ばす。`bun install --verbose` に `ignoring esbuild lifecycle scripts` と出る
  - esbuild の `postinstall` には、合うものが入らなかったときに実行ファイルを用意する処理がある
- スクリプトが要る依存を足すときは、`trustedDependencies` に書き足す
  - 書き足す前に、そのパッケージのスクリプトを `bun info <名前>@<版> scripts --json` で確かめる
  - `bun pm trust <名前>` でも書き足せる。書き足すと同時に、止めていたスクリプトをその場で動かす
  - 書き足すと `bun.lock` も変わる
  - 足す理由を PR の本文に書く
- Renovate・外部の PR で `trustedDependencies` が変わるか消えていれば、不審として扱う（上の「確かめる項目」）
  - `trustedDependencies` に書いたパッケージは、git や `file:` から取っても動く。esbuild の取得元が npm から変わっていないかも確かめる
- リポジトリのルートにある `package.json` の `preinstall`・`postinstall`・`prepare` などは、許可によらず、ふだんの `bun install` で動く
- esbuild の版を上げると、新しい版のスクリプトが入れるときに動くことがある
  - esbuild を上げる PR では、版の公開日と取得元に加えて、前後の版のスクリプトを `bun info esbuild@<版> scripts --json` で比べる
  - 比べられるのはスクリプトのコマンドだけで、コマンドが呼ぶファイルの中身までは分からない

### 確かめた後

確認を終えたコミットだけを手元に取り込みます。

- 「PR を出す前に流す検査」の 1 の基準が要るときは、取り込む前に main で取っておく
- 取り込む前に、`git status --porcelain` の出力が空であることを確かめる
  - `git switch` は、切り替えを妨げない未コミットの変更を持ち越す
- 控えた ID を `git switch --detach <ID>` で出す
  - 確かめた後に PR が更新されたら、更新後のブランチの先で差分の全体を確かめ直す。履歴が書き換わることがあるので、増えたコミットだけを見て済ませない
- 取り込んだ後は、「PR を出す前に流す検査」の 2 から順に流す
  - `local-checks` は `--update-pr` を付けずに流す
    - `--update-pr` は PR 本文の記録を前の記録として使い、合うページを流し直さない
  - 出た記録は、本文に記録があればブロックごと差し替え、なければ貼る。ブロックが 2 つあると読めない
  - 範囲と、Renovate が PR を更新したときの記録の扱いは、「ローカルの検査の記録」の「範囲」にある

## 文言の書き方と検査

言葉の選び方は [design/wording.md](design/wording.md) にあります。画面の文言・文書・コメントのどれにも使います。

### 進め方

ページを追加するときと文言を変えるときは、次の順に進めます。

1. 書く前に [design/wording.md](design/wording.md) を読む
2. 試作の段階から `bun run wording` で調べる
   - 試作の HTML は対象外なので、ページに移す前に語の表と見比べる
   - エラーは直す。注意は前後を読んで決め、残してもよい
3. 画面の文言を `bun run wording --list <id>` で書き出し、作った会話を知らない Claude のサブエージェントに読んでもらう
   - 初めて見る人に意味が伝わるか
   - その分野の人が使う語か。定着した用語を言い換えていないか
   - 読点は多くないか
4. 同じ一覧を Codex にも渡し、別々に見てもらう。互いの指摘は見せない
5. 指摘を反映し、変更前の文と比べる。数値・単位・条件・否定・専門用語が変わっていないことを確認する
6. `bun run wording <id>` をもう一度実行し、エラーがないことを確認してからユーザーに見せる
7. ユーザーから言葉の指摘を受けたら、その文を直すだけで終わらせない。ほかの場所でも起きる指摘なら、[design/wording.md](design/wording.md) の表か決まりに追加する

語を数か所変えるだけなら、3 と 4 は省けます。

### 検査

| 使い方 | 調べるもの |
| --- | --- |
| `bun run wording` | 全体のエラー |
| `bun run wording <id>` | ページ 1 つ。本文・`src/tools/<id>/`・設計文書・テストと、ツールの一覧のそのページの項目 |
| `bun run wording <パス>` | ファイルかフォルダ |
| `bun run wording --changed` | main から変えた行 |
| `bun run wording --list <id>` | 調べずに、画面の文言を画面の順に近い形で書き出す |

- `--kind ui`・`doc`・`com` で、画面の文字列・文書・コメントの 1 つに絞る。`--errors` で注意を省く
- 語の一覧は [design/wording.md](design/wording.md) の表である。表に行を足せば、次の実行から調べる
  - 活用する語や、別の語の一部に当たる語は、[scripts/wording/rules.ts](scripts/wording/rules.ts) に正規表現も書く
- 残すと決めた語は、[scripts/wording/allow.ts](scripts/wording/allow.ts) に理由を書いて除く
- 読点の注意は画面の文字列と文書だけに出す
- `scripts/` と `test/` はコメントだけを調べる。検索語（`tools.ts` の `k`）と廃案の資料は調べない
- エラーは `bun run test` でも調べる（[test/scripts/wording.test.ts](test/scripts/wording.test.ts)）

### 未対応のファイル

検査を入れる前からあるファイルのうち、エラーが残っているものは [scripts/wording/pending.txt](scripts/wording/pending.txt) に載せ、全体の検査とテストから除いています。

- 直したら `bun run wording --done` で一覧から外す。外し忘れるとテストが落ちる
- 新しいファイルは足さない。一覧がなくなったら、ファイルと読み込む処理を消す
- 一覧にあるファイルでも、`<id>`・パス・`--changed` の指定では調べる

## ページの説明文

カードの説明は `src/data/tools.ts` の `d` に書きます。検索結果と共有の説明にも同じ文が出ます。

- 長さ
  - 目安は 24 字前後
  - 上限は 34 字で、半角は 0.5 字に数える
  - 上限はテストで確かめる
- 中身
  - ページで何ができるかを 1 文で書く
  - 読点と句点を付けない
  - 手法名の列挙と操作の説明を入れない
  - 検索に効かせたい語は `k` へ入れる
- ページの「?」の説明文
  - `d` と同じ文か、2 文までにする

| | 例 |
| --- | --- |
| 目安 | 過去と未来の日食を地上の空と月の影で再現します |
| 上限 | ロジスティック写像が周期倍分岐をくり返してカオスに至る様子を見ます |

## 音の大きさ

音の出るページは既定のまま鳴らしたときの大きさを −26 LUFS ± 2 LU にそろえます。新しいページを足したら測り、外れていれば音量の行の既定値をずらします。

```sh
bun run dev                  # 別の端末で起動しておく
bun run loudness thunder     # ページ名を並べる。省けば全ページ
```

- 測り方
  - ページを開き、最初に押す再生ボタンを押してから 15〜40 秒の音を測る
  - 押すボタンと秒数は [scripts/loudness-scenes.ts](scripts/loudness-scenes.ts) の `SCENES` に書く
    - 新しいページはここへ足す
  - 大きさは ITU-R BS.1770 の積分の大きさで、音のない区間は数えない
- そろえ方
  - 音量の行の既定値だけをずらす
  - 低い音が主のページは LUFS が耳で感じるより小さめに出る
    - 耳で合わせ、ずらした量を `SCENES` の `ear` に書く（エンジンと変速機は +8 LU）
  - ページの中の音量の差は残す
    - 距離による減衰や低出力の音では、その差が見せたい中身
  - 表示の dB を全ページで同じにして、裏で補正を掛けることはしない
    - 楽器の「0 dB で 1 m 先の音圧 1 Pa」の目盛りが崩れるため
- マイクの音を出すだけのページ（オシロスコープなど）は対象外

## 音の出力の固定

音の配線（AudioContext・ワークレットの初期化、音の出口、リミッタなど）を組み直すときは、組み直す前に各ページが鳴らす音を記録し、組み直した後に比べます。実際のブラウザで鳴らし、出口の手前で左右の PCM を取り出して、聞こえの大きさ（LUFS）とスペクトルの包絡（1/3 オクターブごとの dB）にします。

```sh
bun run dev                                       # 別の端末で起動しておく
bun run audio-golden save ../audio-before         # 変更前を記録する。保存先は空か、まだないフォルダ
bun run audio-golden ../audio-before              # もう一度記録して、保存先と比べる
bun run audio-golden ../audio-before piano sort   # 場面を絞る
bun run audio-golden uncovered                    # 音を出すのに場面のないページ
```

- 場面は [scripts/loudness-scenes.ts](scripts/loudness-scenes.ts) の `SCENES`。`bun run loudness` と同じ
- 差がなければ終了コード 0、差があるか記録できない場面があれば 1、引数の誤りは 2
- 基準の記録はリポジトリに入れず、作業ツリーの外に置く
- 全 47 場面で 27 分ほど。ほかの処理で重いと 45 分まで延びる
  - 取り出す PCM は 360〜370 MB（Float32 の左右）。保存するのは特徴だけで、全体で 16 KB
  - `--wav` を付けると、聞き返せる 16 ビットの WAV も書く（全体で 190 MB ほど）。比べるときは `--out` の先へ書く
  - `--base` で開く先を変える。`bun run preview` でもよいが、コード進行の MIDI の 3 場面は開発サーバでしか取れない
  - `--par` で同時に開く場面の数を変える。音は実時間で鳴るので、増やすと負荷で音が崩れることがある
- 記録するもの
  - 聞こえの大きさ（ゲート付きの積分）、音のある区間の割合、ピーク
  - 400 ms の聞こえの大きさの 10・50・95 パーセンタイル。比べるのは 50・95 だけ（10 は音の間の長さで揺れる）
  - 30 本の 1/3 オクターブの帯域（25 Hz〜20 kHz）の二乗平均。ハン窓の Welch 法
- 固定するもの
  - `Math.random` を種付きにする（種と式は [scripts/behavior-page.ts](scripts/behavior-page.ts) の `prelude` と同じ）
  - 日時を 2026-01-01 09:00 JST から始め、時間帯を日本時間にする
  - AudioContext の時計は音声のスレッドが実時間で進めるので、止められない。`bun run behavior` の仮想時間は使えない
  - AudioWorklet と Worker の中の乱数は固定していない
- PCM は回ごとに揺れる。3 回記録して比べると（間に main へ入ったのはファイルの移動だけ）、47 場面のうち 24 場面は聞こえの大きさの差が 0.09 LU 以下に収まった（6 場面は完全に一致）。残りの 23 場面は最大で 2.3 LU 動いた
  - 揺れの大きい場面は、音の出る時刻が実時間のタイマーで動くもの（アルゴリズムの動き・演奏の予約・振り子の時計など）と、音のない時間が長く、短い音の位置が記録ごとに変わるもの。場面ごとの原因は調べていない
  - 許容の幅は、3 回の記録の差の最大に余裕を持たせて決めた
- 許容の幅（[scripts/audio-analysis.ts](scripts/audio-analysis.ts) の `TOL`・`TOL_LOOSE`・`TOL_WIDE`）

| | 聞こえの大きさ | 帯域 | 分布（50・95 %） | 音のある区間 | ピーク |
| --- | --- | --- | --- | --- | --- |
| 揺れのない 24 場面の最大の差 | 0.09 LU | 1.7 dB | 0.24 LU | 0.07 | 0.45 dB |
| 既定（`TOL`） | ±0.15 LU | ±3 dB | ±1 LU | ±0.15 | ±1.5 dB |
| 揺れのある 21 場面の最大の差 | 0.86 LU | 11.9 dB | 4.6 LU | 0.22 | 4.9 dB |
| 広め（`TOL_LOOSE`） | ±1.5 LU | ±18 dB | ±7 LU | ±0.35 | ±8 dB |
| violin と chord-progression-midi-band の差 | 2.3 LU | 8.8 dB | 3.1 LU | 0.04 | 5.9 dB |
| さらに広め（`TOL_WIDE`） | ±4 LU | ±18 dB | ±7 LU | ±0.35 | ±9 dB |

- 揺れのある場面は、`scripts/audio-analysis.ts` の `LOOSE`・`WIDE` に並べる
  - 新しい場面を足したら、同じ main で 3 回記録して比べ、差が出れば足す
- 帯域は、基準の全体より 60 dB 以上小さいか −80 dB より小さい帯域を床に丸めて比べる
- 比べられないもの
  - 許容の幅より小さい変化（揺れのない場面で 0.15 LU に満たない音量の変化など）
  - 揺れのある 23 場面の、幅の中に収まる変化（聞こえの大きさなら 21 場面は 1.5 LU 以下、2 場面は 4 LU 以下）
  - 音を出すのに場面のないページ（`bun run audio-golden uncovered`）
- 仕組みは [scripts/audio-golden.ts](scripts/audio-golden.ts)・[scripts/audio-tap.ts](scripts/audio-tap.ts)・[scripts/audio-analysis.ts](scripts/audio-analysis.ts) にある

## 画面の揺れ

操作や再生のたびに行が折り返して画面が上下しないよう、新しいページを足したら確かめます。決まりは [design/page.md](design/page.md#動いても場所を変えない) にあります。

```sh
bun run dev                          # 別の端末で起動しておく
bun run layout-shift guitar          # ページ名を並べる。省けば全ページ（1 時間ほど）
bun run layout-shift --width 360 pcm # 幅を 1 つにする（既定は 360 と 1280）
```

- 調べ方
  - ページを開いて待ち、再生し、数値の欄を端から端まで動かし、選択肢とボタンを順に押す
  - そのたびに枠の高さが変わったら、原因の要素と前後の文字を出す。見つかれば終了コードは 1
  - 図をなぞる操作は試さない。曲や乱数しだいの揺れは、調べている間に起きたものだけを拾う
- 数えないもの
  - ボタンや選択で行や枠が出る・消える、幅が変わって折り返す（表示の切り替え）
  - 図の大きさ、動作原理と式の枠、「その他」の開閉
  - `data-shift="ok"` を付けた要素の中。付けるときは理由をコメントに書く
    - 入力した文字の長さで決まる欄や、絞り込みなどの切り替えで中身ごと入れ替わる表に付ける
- 仕組みは [scripts/layout-shift.ts](scripts/layout-shift.ts) にある

## テストの置き場所

- ツールのテストは `test/<ツール>.test.ts` に置く
- `src/lib/` のテストは `test/lib/`、`scripts/` のテストは `test/scripts/` に置く
- ページを描いて確かめるテストと、全ページを横断して確かめる検査は `test/pages/` に置く
  - Astro の container API で `.astro` を描くので、[vitest.pages.config.ts](vitest.pages.config.ts) の Astro の設定で動く
  - ほかのテストは [vitest.config.ts](vitest.config.ts) の `unit` で動く
- 複数のテストで使う補助は `test/helpers/` に置く
  - `audio.ts`: 標本化周波数 `FS`、実効値 `rms`・`rmsSec`、`db`・`dbPower`、`cents`、`sine`
  - `css.ts`: CSS の規則の本体を切り出す `cssBlock(css, head)` と、`src/` のファイルを読む `readSrc(path)`。ページの CSS の指定を文字列で確かめるテストに使う
    - セレクタのクラス名を拾う `selectorClasses(selector)` と、エスケープを戻す `cssUnescape(id)`。名前の衝突の検査に使う
  - `fake-element.ts`: ページの入口（`client.ts`）を読み込むテストで画面の部品の代わりにする偽の要素 `fakeElement()`
  - `fake-page.ts`: ページの入口を読み込むテストで、選択肢の操作と Worker の返事・失敗を試験から起こす代わり `fakeDom()`・`fakeChoice()`・`stubWorker()`
  - `matchers.ts`: 配列の近さを比べる `toBeCloseToArray(expected, tol)`。全テストで使える
- 種付きの乱数は `src/lib/num/rng.ts` の算法を使う

## 名前の衝突の検査

共通の CSS とページの CSS で同じクラス名を使うと、互いの要素に当たって崩れます。防ぎ方は、当たる場所で 2 つに分けています。

| 当たる場所 | 防ぎ方 |
| --- | --- |
| main の外（ヘッダ・メニュー・フッタ・body に足す吹き出し） | ページの CSS を、ビルドで main の中だけに効かせる（「ページの CSS が効く範囲」） |
| main の中の共通の部品 | ページで新しく使うクラス名に接頭辞を付け、テストで守らせる（「クラス名の接頭辞」） |

範囲に閉じても、main の中の衝突は防げません。範囲は詳細度を変えずに包むので、main の中では今までどおり共通の部品にも当たります。#460 の `.nt` の形は、接頭辞とテストで防ぎます。

`bun run test` が、次のものを見つけると落ちます。

| 見つけるもの | テスト |
| --- | --- |
| 共通の CSS（2 ページ以上が読む CSS）と、同じページで読むほかの CSS の両方が、同じクラスを単独で定義している | [test/pages/class-collision.test.ts](test/pages/class-collision.test.ts) |
| `src/tools/<id>/` の CSS を、ほかのページが読んでいる | 同上 |
| ページの CSS で、接頭辞の無い新しいクラス名を使っている | [test/pages/class-prefix.test.ts](test/pages/class-prefix.test.ts) |
| ページの CSS を持つページの main に `data-tool="<id>"` が無い。main のほかに `data-tool` がある | [test/pages/markup.test.ts](test/pages/markup.test.ts) |
| 1 つのページの HTML の中で、同じ id を 2 度使っている | 同上 |
| 本文や属性に、テンプレートの式の書き方（`${AF}`・`{deg}`）が展開されずに残っている | 同上 |

- ページごとに読む CSS は、ページの `.astro` から import と CSS の `@import` をたどって集める
  - どのページからもたどれない CSS があると落ちる。読み込み方を増やしたら、たどり方も足す
- 単独の定義は、セレクタがクラス 1 つで要素を選ぶもの（`.x`・`.x:hover`・`.x::before`・`button.x`）
  - ほかのクラスと組む（`.mf-row.on`）・祖先から指す（`#p-x .prow`）規則は数えない。状態の名前と、ページから共通の部品を指定する規則は衝突にしない
- 見つかったら、ページ側のクラス名を接頭辞付きの名前に変えて避ける（tuner の `.nt` なら `.tn-note`）
  - 前に直した `.nt` → `.ntl`、`.mg` → `.ic-mg` は接頭辞の決まりの前の名前で、許可リストに載せてある
- クラス名の今ある衝突は、許可リストに載せてある
  - [test/pages/class-collision-allowed.ts](test/pages/class-collision-allowed.ts)。名前・ページ・2 つの CSS で照合する
  - 新しい衝突は足さない
  - 直したら項目を消す。消し忘れるとテストが落ちる
- id の重複には許可リストがない。1 つでもあると落ちる

### ページの CSS が効く範囲

ページの CSS（`src/tools/<id>/` の下の CSS）は、ビルドでそのページの main の中だけに効きます。ソースはそのままで、PostCSS のプラグイン（[scripts/postcss-tool-scope.ts](scripts/postcss-tool-scope.ts)）が各セレクタの頭に範囲を足します。

```css
.x .y{a:b}                         /* → :where([data-tool="<id>"]) .x .y{a:b} */
:root:not([data-theme="dark"]) .x  /* → :root:not([data-theme="dark"]) :where([data-tool="<id>"]) .x */
:root{--a:1}                       /* → そのまま */
```

- 範囲は `SiteLayout.astro` の `<main data-tool="<id>">`。値はフォルダの名前で、ページの id と同じにする
- `:where()` で包むので、詳細度は変わらない
- 頭から続く `:root`・`html`・`body` の複合セレクタは残し、その後ろに範囲を差し込む
  - それだけの規則（変数の定義、`html:has(#lap)` など）は包まない
  - その直後に子・兄弟の結合子（`:root>body`）を書くとビルドが止まる
- 包むと当たらなくなる形は、ビルドが止まる
  - 範囲の要素を指す形（`main .x`・`[data-tool] .x`）
  - 配色の条件を `:root`・`html` の外に書いた形（`[data-theme="dark"] .x`・`body[data-theme="dark"] .x`）。`:root[data-theme…]` と書く
- ページの CSS では規則を入れ子にしない。ビルドが止まる
  - `&` の使い方しだいで main の外を指せる（`.a{body:has(&) footer{…}}`）ため
  - 規則の中の `@media` に宣言だけを書くのはよい
- 包むかどうかは規則ごとに元のファイルで決める。共通の CSS（`src/styles/`・`src/lib/` の CSS）と、実行時に入れる `<style>` は包まない

### クラス名の接頭辞

ページの CSS で新しく使うクラス名は、ページの接頭辞と `-` で始めます（adpcm の `.adp-jump`、state-machine の `.sm-evs`）。共通の CSS にある名前（`.prow`・`.on` など）は、そのまま使えます。

ここでの共通の CSS は、`src/tools/<id>/` の下にない CSS すべてです。1 ページだけが読む `src/styles/` の CSS も含みます。2 ページ以上が読む CSS を共通とする衝突のテストとは、数え方が違います。

- 接頭辞は [test/pages/class-prefix.ts](test/pages/class-prefix.ts) の表にある
  - 2 文字以上で、ページの間で重ねない
  - 共通の CSS に、どのページの接頭辞で始まるクラス名も置かない
  - 初めて CSS を持つページは、表に接頭辞を足す
- 状態の名前や枠の並びの名前（`.a-…`）も、ページだけで使うなら接頭辞を付ける
- 今ある接頭辞の無い名前は、許可リストに載せてある
  - [test/pages/class-prefix-allowed.ts](test/pages/class-prefix-allowed.ts)。ページごとに、空白で区切って並べる
  - 新しい名前は足さない
  - 名前を変えたり使わなくなったりしたら消す。消し忘れるとテストが落ちる
  - 名前は少しずつ移す。移すときは、見た目が変わらないことを `bun run style` で確かめる

## 網羅率

テストが `src/**/*.ts` のどの行を通ったかを測ります。`bun run test` は測らないので、速さは変わりません。

```sh
bun run coverage
```

- 3 分ほどかかる。計算の重い試験が遅くなるので、並列の数を半分にして、試験の制限時間を延ばしてある
- 画面に出るのは全体の割合
- 1 ファイルずつの割合は `coverage/index.html` を開いて見る。`coverage/coverage-summary.json` にも出る
- `.astro` の中のスクリプトは数えない
- ページを描くテスト（`test/pages/`）は流さない。ページを描くだけで通る行を数えないため

## 出力 HTML の比較

リファクタリングでページの出力が変わっていないことを、ビルドした HTML で確かめます。`_astro/` のファイル名のハッシュは現れた順の番号に直してから比べるので、同じソースなら差は 0 になります。見るのは HTML だけで、JS・CSS・画像は比べません。

```sh
git switch main && bun run build
bun run dist-diff save ../before    # 変更前の HTML を写す。保存先は空か、まだないフォルダ
git switch <作業のブランチ> && bun run build
bun run dist-diff ../before         # 保存先と dist を比べる
```

- 差がなければ終了コード 0、あれば 1
- 差のある HTML ごとに、差分を 40 行まで出す（前後 1 行の文脈を含む）。`--lines 100` で増やす
- 前と後の両方に、`save` で写したフォルダを渡してもよい（`bun run dist-diff <前> <後>`）
- ビルドの最後に、各ページの `</head>` の前へ静的 import の先の `<link rel="modulepreload">` が足される（[scripts/module-preload.ts](scripts/module-preload.ts)）
  - 足される前の main と比べると、この行の差が出る。足した行の分だけ、後ろにあるハッシュの番号もずれる
- 仕組みは [scripts/dist-normalize.ts](scripts/dist-normalize.ts) と [scripts/dist-diff.ts](scripts/dist-diff.ts) にある

## 出力の固定

リファクタリングで入力の定義・図の描画・計算の結果が変わっていないことを、`bun run test` で確かめます。書き出した結果は `test/snapshot/__file_snapshots__/` に置き、前と違えばテストが落ちます。

| 対象 | テスト | 固定するもの |
| --- | --- | --- |
| 入力の定義（`params.ts`） | `test/snapshot/params.test.ts` | 値の並び・表記（format）・確定する値（fix・snap・範囲への丸め） |
| 図の描画（`fig.ts`） | `test/snapshot/fig-1〜4.test.ts` | Canvas 2D の呼び出しの件数・手順・ハッシュと、関数の戻り値 |
| 計算（`fig.ts`・`params.ts`・音を除く各モジュール） | `test/snapshot/calc-1〜4.test.ts` | 公開している関数の戻り値と、クラスを動かした後の状態 |

### 入力の定義と図の描画

- 描画の場面は `test/snapshot/figs/<id>.ts` に書く
  - 入力は、そのページの `client.ts` と同じ作り方で組む
  - 4 つのテストが、ツールを順に分け合って並列に動く（本体は `fig-suite.ts`）
- 乱数と時刻は、`lib/num/rng.ts` の `setRandomSource` と `lib/num/clock.ts` の `setPerfSource`・`setEpochSource` で固定する
  - 地方時は日本にそろえる
- 数値は有効 9 桁に丸めて書き出す。座標は 0.001 px まで
  - 足す順や式の組み替えで出る誤差（相対 1e-13 程度）は吸収し、計算の変更は見逃さない桁にした
- 偽の DOM と記録の仕組みは [test/snapshot/support.ts](test/snapshot/support.ts) にある
- 固定していないもの
  - `fig.ts` 以外にある描画（`figure.ts`・`figs.ts`・`client.ts` の中）
  - イベントの処理・音・要素の取得だけの初期化
  - 画素比 2・時間の経過・暗い配色。いずれも既定の 1 つだけを通す
  - 環境で値が変わる場面の描画の全体のハッシュ
    - `x ** n`（n が 2 以外）は Windows と Linux で最終桁が違い、カオスの軌道や溶ける境目で画素の位置まで広がる
    - 呼び出しの数・手順・メソッドごとの回数と戻り値だけを固定する。一覧は `fig-suite.ts` の `ENV_DEPENDENT`
  - 駆動できなかった関数は、各 `figs/<id>.ts` の先頭のコメントに書いてある

### 計算

- 場面は `test/snapshot/calcs/<ツール>.ts` に書く（`lib` の分は `calcs/lib.ts`）
  - 場面の名前は `<モジュール>/<何を見るか>`
  - 4 つのテストが、ツールを順に分け合って並列に動く（本体は `calc-suite.ts`）
  - 1 ツールだけ動かすときは `bun run test -- test/snapshot/calc- -t "calc > <ツール>:"`
  - 場面のファイルを足した直後は、テストが古い一覧を使うことがある。`--fsModuleCache=false` を付ける
  - 場面が例外を投げたときは、その場面の値が `throws <メッセージ>` になり、ほかの場面は動く
- 何を固定するか
  - 公開している関数・クラスを、代表の入力と境目の入力（空・最小・最大・範囲外・特殊な値）で呼ぶ
  - クラスは作って数手進め、状態の読み出しを返す
  - 重い計算は入力を減らす。画像は 16×16 程度、信号は数百標本、反復は数十回
  - 担当のモジュールは、対象外にしたものを除いて、どれか 1 つの場面から通す。対象外のモジュールと理由は、各ファイルの先頭に書く
- 対象外
  - `fig.ts`・`params.ts`・`client.ts`・DOM・Canvas・WebGL・`.astro`
  - 音を作るクラス（Engine・Player）・ワークレット・`audio.ts`・曲のデータ
- 場面は互いに独立にする
  - 入力は場面の中で作る。モジュールの定数を書き換える関数には、写してから渡す
  - `CALC_REVERSE=1 bun run test -- test/snapshot/calc-` で場面を逆の順に動かして確かめる
- 乱数と時刻は、`lib/num/rng.ts` の `setRandomSource` と `lib/num/clock.ts` の `setPerfSource`・`setEpochSource` で固定する（場面の前に自動で固定される）
  - 地方時は日本にそろえる
  - 場面の中で乱数を何度も使うなら、種付きの乱数を引数で渡す
- 数値は有効 9 桁に丸めて書き出す。長い数の列は、長さ・最小・最大・平均・ハッシュ・先頭と等間隔の値に要約する
  - 理論上 0 になる値が 1e-16 になる誤差は、`calc-util.ts` の `cleaned` で固定する前に 0 へ寄せるか、真偽や大きさに直す
  - 長い数の列で、環境によって最後の 1 ビットが変わるもの（Linux の CI で要約のハッシュが食い違ったもの）は、`calc-util.ts` の `coarsened` で、最小・最大・RMS と区間ごとの RMS（4 桁）に直す
  - オブジェクトのキーに数字で始まる名前や空白を含む名前を使うと、Biome の検査に触れる。空白のない名前にする
- 大きさの目安は、1 ツールあたりスナップショット 40 KB、実行 1 秒
  - 超えるときは、削ると境目の入力が落ちないかを見て決める
- 駆動部を消したり名前を変えたりしたら、対応する `test/snapshot/__file_snapshots__/calc/<ツール>.txt` も消す。残った書き出しは検出されない

意図して出力を変えたときは、差分を確かめてからスナップショットを更新します。

```sh
bun run test -- test/snapshot -u
```

描画が落ちたときは、場面ごとの全記録を書き出して、前後で比べます。

```sh
SNAPSHOT_DUMP=../after bun run test -- test/snapshot -t pcm
```

- 保存先はリポジトリの直下からの相対パス。変更の前と後で保存先を変えて 2 回走らせ、できた `.log` を diff する
- 新しい `figs/<id>.ts` を足した直後は、テストが古い一覧を使うことがある。`--fsModuleCache=false` を付ける

## 振る舞いの記録

画面を動かすコード（`client.ts` など）を組み直すときは、組み直す前にページの振る舞いを記録し、組み直した後に比べます。ヘッドレスの Edge で dist の全ページを開き、開いた直後と設定を変えた状態を記録します。

```sh
git switch main && bun run build
bun run behavior save ../behavior-before     # 変更前を記録する。保存先は空か、まだないフォルダ
git switch <作業のブランチ> && bun run build
bun run behavior ../behavior-before          # もう一度記録して比べる
bun run behavior ../behavior-before piano    # ページを絞る
```

- 差がなければ終了コード 0、差があるか記録できないページがあれば 1、引数の誤りは 2
- 基準の記録はリポジトリに入れず、作業ツリーの外に置く
- 全ページで 12 分ほどかかる
  - `--par` で同時に開くページの数を変える（既定は 4）
- 差のあるページごとに、差分を 40 行まで出す。`--lines 100` で増やす
- 比べたときの記録を残すには `--out <フォルダ>` を渡す。基準と同じフォルダは渡せない
- 基準の記録にないページ（後から足したページなど）は比べず、名前だけを出す
- 記録するもの
  - main の本文、入力欄と選択の値、svg、canvas の画素のハッシュ
  - 例外とコンソールのエラー
  - 楽器の 5 ページ（ピアノ・オルガン・ギター・FM音源・FMシンセサイザ）では、AudioContext と Worker へ送った音の指示
- 記録する状態
  - 開いた直後
  - 数値の行と選択肢を動かした 2 つ。そのときの設定を保存先の `states.json` に控え、比べるときも同じ設定で開く
    - 崩れの検査と同じく、`DERIVE_KEEP` に挙げた選択肢は動かさない
  - 楽器のページでは、演奏のボタンを押して 4 秒後
- 揺れを除く仕組み
  - ページの時計を自前で進める。読み込みが終わるまでは止め、その後はタイマーの期限へ順に進める
    - 日時は 2026-01-01 から始まる
  - 乱数を種付きにする
  - requestAnimationFrame と ResizeObserver・IntersectionObserver は、ページの時計で 16 ms ごとに呼ぶ
  - AudioContext は偽物に替える。時計は実時間で進まない
  - CSS の transition を切り、animation を止める
  - フォントは時計を進める前に全部読む
  - WebGL は合成する前の絵を読む（preserveDrawingBuffer）
  - 2D の canvas は GPU を使わずに描く。GPU のメモリが足りないときに描き方が変わり、縁のなめらかさが揺れるため
  - Worker のあるページは 1 コマずつ進め、Worker の計算が終わるまで待つ
- 2 回続けて記録しても一致しないページは、ページ名を省いたときに記録しない。名前を渡せば記録する
  - impact: Worker が計算を実時間で進めてコマを送る。届いたコマの数が canvas に出る
  - 一覧は [scripts/behavior.ts](scripts/behavior.ts) の `UNSTABLE`
- 仕組みは [scripts/behavior.ts](scripts/behavior.ts)・[scripts/behavior-page.ts](scripts/behavior-page.ts)・[scripts/page-driver.ts](scripts/page-driver.ts) にある

## 計算後スタイルの記録

CSS を組み直すときは、組み直す前に全ページの見た目を数値で記録し、組み直した後に比べます。ヘッドレスの Edge で dist の全ページを開き、要素ごとの計算後スタイルと矩形を書き出します。

```sh
git switch main && bun run build
bun run style save ../style-before     # 変更前を記録する。保存先は空か、まだないフォルダ
git switch <作業のブランチ> && bun run build
bun run style ../style-before          # もう一度記録して比べる
bun run style ../style-before piano    # ページを絞る
```

- 差がなければ終了コード 0、差があるか記録できないページがあれば 1、引数の誤りは 2
- 基準の記録はリポジトリに入れず、作業ツリーの外に置く
- `--par`・`--lines`・`--out` は振る舞いの記録と同じ。`--out` の先は次の基準にも使える
  - 全 102 ページで、`--par 8` なら 26 分ほど。ほかの作業と並べて動かした実測
  - 基準の記録は 24 MB（gzip）。1 ページ 0.1〜0.5 MB
  - 遅いのは Worker のあるページ（impact は 10 分以上）。ページ名を渡して絞るほうが早い
- 開く組み合わせは 6 つ。1 ページあたり、幅 2 つ × 配色 3 つを開き直す
  - 幅は、スマホ（412 × 915 px・タッチ）と PC（1280 × 900 px）
  - スマホの幅を 390 × 844 px から替えたときに、記録の形の版を 4 に上げた。版の違う記録とは比べずに止まる
  - 明: 配色を明に固定し、端末の設定は暗にする
  - 暗: 配色を暗に固定し、端末の設定は明にする
  - 自動: 固定せず、端末の設定を暗にする
  - 明と暗で端末の設定を逆にするのは、固定の規則（`[data-theme]`）と端末の設定の規則（`@media (prefers-color-scheme)`）を別々に確かめるため
- 記録するもの
  - head の外のすべての要素の計算後スタイル。プロパティは `scripts/style.ts` の `PROPS`（配置・枠と背景・文字・操作・動き・SVG の約 140 個）
  - 矩形（文書の左上からの位置と大きさ）と文書の大きさ
  - content のある `::before`・`::after` の計算後スタイル
  - 要素の `margin` と `top`・`right`・`bottom`・`left` だけは、`auto` や % のままの計算値で記録する
    - 実際に使われた値（resolved value）で読むと、同じ画面でも `margin: 0 auto` が `0px` になったり `50px` になったりする
- 要素は、html からの道筋（タグ名と、同じタグの兄弟の中での順）で突き合わせる
  - クラス名や id は突き合わせに使わないので、クラス名の付け替えは差にならない
  - 要素が増えたり減ったりしたときは、その旨が差になる。同じタグの要素を途中へ足すと、後ろの同じタグの兄弟の道筋がずれて、差が広がる
- 差は、変わった内容ごとにまとめて、数の多い順に出す。同じ変化は ×要素数 と例を出す
  - 最後に、全ページを通した変化の種類を上位 15 件まで出す
  - 変数の値を変えると、その変数を使うプロパティ（`color` と `border-*-color` など）の差が並ぶ
- 記録しないもの
  - `:hover`・`:focus` など操作で変わる状態
  - transition。ページを開いている間は止めている
  - 560〜999 px の幅。スマホと PC の間の規則は動かさない
  - `::placeholder` など `::before`・`::after` 以外の疑似要素
- 揺れを除く仕組みは振る舞いの記録と同じ（[scripts/page-driver.ts](scripts/page-driver.ts)）
  - ページごとに、始めに 1 回捨てて開く
    - 開いたばかりのレンダラでは、そのページの 1 回目だけ寸法が違うことがある
  - 比べるときに差があったページは、1 度だけ記録し直す。2 回目で一致すれば揺れとして名前だけを出し、差には数えない
    - ページを開いた直後の寸法が、たまに食い違うページがある（organ の `main` の `margin` など）
    - 2 回とも差があれば、2 回目の差を出す

### 使われていない CSS の規則

全ページを記録したときは、保存先（比べるときは `--out` の先）に `unused.txt` も書きます。`--out` がなければ、一覧の全文を標準出力へ出します。ページ名を渡したときは、`--unused` を付けると出します。絞った一覧は、記録していないページで使う規則も載るので、消す候補には使えません。記録できないページがあったときは作りません。開いた 6 つの組み合わせのどれでも、どの要素にも一致しなかった規則の一覧です。

- CDP の RuleUsageTracking（`CSS.startRuleUsageTracking`）で、規則ごとに一致したかを集めて、全ページと全組み合わせで合わせる
  - CDP が返すのは使われた規則だけ。全規則は、CSS の文字列から数え上げて引く
- 4 つに分ける
  - 名前がソースにない: クラス名か id が `src` の `.astro`・`.ts` などに現れない。消せる可能性が高い
  - 名前の頭が、文字列の組み立てとしてソースにある: `k-header` に対する `` `k-${…}` `` など。動的に作る名前かもしれない
  - 名前はソースにある: 操作で付くクラスの規則や、開いただけでは出ない枠の規則。確かめてから消す
  - 操作の状態や属性: `:hover` や `[aria-*]` など。開くだけでは一致しない
- 規則ごとに、dist の CSS（ハッシュは `[ハッシュ]` にする）、囲んでいる `@media`、セレクタ、対応する `src` の CSS を出す
  - ページの中の `<style>` は、`<ページ>:inline:<行>:<桁>` と書く
  - `src` の CSS は、名前を含むファイルを 2 つまで挙げる。名前が短いと無関係なファイルも挙がる

## 崩れの検査

ヘッドレスの Chrome で dist のページを開き、はみ出し・重なり・文字の切れなどを探します。前後を比べずに、どの版でも成り立つ条件で判定するので、意図した変更でも基準を取り直さずに使えます。CI では走らせません。

PR では、変更が効くページと幅だけを `bun run local-checks` が選んで流します（下の「ローカルの検査の記録」）。ふだんはこれで足ります。直接 `bun run layout` を打つのは、崩れを調べ直すときと、範囲によらず全ページを流したいときです。

```sh
bun run build
bun run layout                              # 全ページ
bun run layout tuner piano                  # ページを絞る
bun run layout --add-width 719,720          # @media の境目の前後の幅を足す
bun run layout --json ../layout.json --shots ../layout-shots
```

- 崩れがなければ終了コード 0、崩れか調べられないページがあれば 1、引数の誤りは 2
  - どの状態も調べられなかったときも 1。ページに無い状態（メニューのボタンが無い、a・b で動かせる設定が無い）は飛ばして名前を出す
- 全 110 ページで 16 分ほど（`--par 4`）。いちばん遅い raytracing だけで 8 分、impact で 5 分かかる
  - raytracing と halo は、主スレッドの描画が重い
  - impact は、開くたびに Worker の計算が最後まで終わるのを待つため遅い。Worker が区切りなく計算を続けるので、最初の 1 コマで計算が終わるまで返事が来ない
  - `--par` で同時に開くページの数を変える（既定は 4）
  - 遅いページから開く。遅いページが後に回ると、それだけが最後まで残って全体が延びるため
    - 前に流したときの 1 組あたりの時間を、git の共通のフォルダの `layout-times.json` に控える。worktree で共有する
    - 控えを書き足すのは、状態を絞らずに流し、どの回も失敗しなかったページだけ。ほかの worktree の書き足しを消さないよう、ロックを取ってから読み直す
    - 控えの無いページ（新しいページなど）は先に開く
- 最後に、遅い 5 ページの時間の内訳を出す
  - 段階ごとの時間
    - 読み込み: ブラウザの文脈を作ってから、読み込みが終わるまで
    - 開いた直後: 読み込みの後、`OPEN_MS` だけ時計を進める分
    - 調べる: 崩れを探す分
    - 時計: そのほかに時計を進める分（a・b の設定の用意・メニューの開け閉め・時刻合わせ・畳んだところを開いた後）
    - そのほか: 畳んだところを開く・撮る・文脈を捨てるなど。失敗した回の、段階が分からない分もここに入る
  - 開いた回（a・b の設定の用意・組み合わせと状態・開き直し）ごとの時間。失敗した回には「（失敗）」と付ける
- 開く組み合わせ
  - 幅は 412 × 915 px（Pixel 7a。スマホとしてタッチを有効にする）・1000 × 900 px・1280 × 900 px
    - `--width` で置き換え、`--add-width` で足す。`412t` のように `t` を付けた幅はスマホとして開く
  - 配色は明だけ。`--scheme light,dark,auto` で変える（明・暗・自動の意味は計算後スタイルの記録と同じ）
  - 状態は 4 つ。`--state` で絞る
    - 既定: 開いた直後
    - a・b: 振る舞いの記録と同じ、数値の行と選択肢を動かした 2 つ。設定は振る舞いの記録と同じく幅 1280 px で開いて作るので、幅を絞っても同じ設定になる
      - 動かすと計算が重くなりすぎる選択肢は動かさない。表は [scripts/behavior-page.ts](scripts/behavior-page.ts) の `DERIVE_KEEP`（いまは impact の計算の細かさだけ）
    - メニュー: 開いた直後に上部のメニューを開き、メニューの中だけを調べる
    - メニューは既定とは別に開いた回で調べる。既定の回にメニューを開いた跡（読み込んだ図柄・フォーカスなど）を残さないため。既定とメニューを分けて流しても、まとめて流したときと同じ結果になる
  - 既定・a・b では、調べたあとに畳んだところ（閉じた `details`・閉じた枠・「その他」）を開いて、もう一度調べる
- 探す崩れ
  - 文書の横のはみ出し: ビューポートの外へ出た要素
  - 枠からのはみ出し: 四辺の罫線か背景か影のある箱から出た要素。`overflow` が `auto`・`scroll` の箱の中は見ない
  - 操作する要素の重なり: ボタン・入力欄・リンクのボタンなどどうし。`position: fixed` で浮かせた箱と本文の重なりは見ない
  - 文字の切れ: ボタンの文字が箱から出るか、`overflow` で切られている。`::before`・`::after` の字だけでできた印やアイコンも、字の幅を測って見る
    - `text-overflow: ellipsis` で … にする作りは数えない。幅 0 まで縮んだものは「見えない」として出る
  - 見えない: 文字を持つのに `visibility: hidden` か、大きさが 0 で中身を切っている要素
  - 箱は収まっているのに文書が横に広がったときは、中の文字の矩形で元を探す
  - 共通の部品にページの CSS が当たる: 上部の帯・メニュー・フッターで、ページの CSS を外す（サイト共通の CSS の SiteLayout とフォントは残す）と見た目か大きさが変わる要素
    - 既定・a・b では、閉じたメニュー（`#menu`）の中を比べない。メニューの中は「メニュー」の状態で比べる
    - 既定・a・b では、閉じたメニューがページの CSS のある時とない時のどちらでも描かれていない（`display: none`）ことを確かめる。描かれていれば出す
    - 分けておくと、メニューの中だけに効く変更（メニューの図柄）では、`local-checks` が既定・a・b を流し直さずに済む
- はみ出しは、元の要素だけを出す。親が同じ向きにはみ出していれば、子は出さない
- 崩れを見つけた組み合わせは開き直し、2 回とも出たものだけを数える
- 結果
  - 標準出力に、ページ・組み合わせ・状態ごとの崩れを出す
  - `--json <ファイル>` で JSON に書く（`-` なら標準出力へ出し、経過は標準エラーへ出す）。崩れごとに、ページ・幅・状態・要素の道筋（`document.querySelector` で引ける）・矩形・何 px はみ出したか・同じ組み合わせだけを調べ直すコマンドが入る
  - JSON には、飛ばした状態（組み合わせと理由）と、ページが出した例外・コンソールのエラーも入る。エラーは崩れとは数えない
  - JSON の `times` には、すべてのページの時間の内訳が入る
  - `--shots <フォルダ>` で、崩れの箇所を囲んだスクリーンショットを書く。作業ツリーの外のフォルダだけを渡せる
- 意図したはみ出しや重なり、前からある崩れは、[scripts/layout-allow.ts](scripts/layout-allow.ts) の許可リストで外す
  - ページとセレクタで指す。セレクタは崩れを出した要素（重なりではどちらか）に合わせる。`pair` で重なりの相手を、`widths` で幅を絞れる
  - 前からある崩れは `existing: true` を付ける。直したら項目を消す
  - 全ページを既定の幅・配色・状態で流し、調べられないページが無かったときは、どの崩れにも合わなかった許可を出す
- ブラウザは Chrome だけを使う。見つからなければ環境変数 `CHROME` で Chrome の実行ファイルを指す（`BROWSER` は見ない）
- 書体はこの Mac のもの（ヒラギノ）。Android の書体とは字の幅が違う
- 仕組みは [scripts/layout.ts](scripts/layout.ts)・[scripts/layout-page.ts](scripts/layout-page.ts)。ページを開いてから揺れを除く仕組みは振る舞いの記録と同じ（[scripts/page-driver.ts](scripts/page-driver.ts)）

## ローカルの検査の記録

重いブラウザの検査は CI で流さず、手元で流して結果を PR 本文に書きます。CI は変更から調べる範囲を計算し直し、本文の記録と照らすだけです。いまは崩れの検査（`bun run layout`）だけを流します。

```sh
bun run local-checks --dry-run    # 範囲と、流す検査だけを出す（依存の入れ直しもビルドもしない）
bun run local-checks              # 範囲を計算して検査を流し、PR 本文に貼るブロックを出す
bun run local-checks --update-pr  # 流したあと、今のブランチの PR の本文の記録を差し替える
```

- コミットした版を調べる。作業ツリーに変更があると止まる
- 流す前に `bun install --frozen-lockfile` で依存を `bun.lock` にそろえ、`bun run build` を打つ。`--dry-run` ではどちらも打たない
  - 範囲は、入れ直す前の手元の依存で計算する。依存の版の違いで範囲が CI と食い違えば、照合が落ちる。食い違って通ることはない
- すべて通ったときだけ記録を出す。崩れか調べられないページがあれば終了コード 1
- 記録は本文の `<!-- local-checks:begin` から `<!-- local-checks:end -->` までのブロック
  - PR を出す前に流したときは、出たブロックを本文に貼る。PR を出した後は `--update-pr` で差し替える
  - `--update-pr` は、差し替える直前に本文を読み直す。流している間に書き足した本文は残る。読み直してから差し替えるまでの間の書き換えは消える
  - 差し替えた本文から記録を読み直せないとき（閉じていないコードブロックがあるなど）は、送らずにブロックを出す
  - 目印は行の頭にあるものだけを見る。コードブロックの中の目印は記録とみなさない
  - 目印が欠けたり 2 つあったりする本文は、読みも差し替えもしない。目印を直してから流す
  - 足す場所は、本文の最後の水平線（使ったモデルの箇条書き）の前
  - 中の JSON は、単位ごとの、ページのハッシュと調べた幅。本文には要約の 1 行だけが見える
  - 形の版は 2。版 1 の記録（単位に分けていないもの）は読まないので、流し直す
- 範囲は、ページと単位の組で決まる（下の「範囲」）。メニューだけが要るページは、`bun run layout` を `--state メニュー` で流す
- 範囲と、範囲に入った理由（ハッシュの元になったファイルのうち、指紋の変わったもの）を出す
  - 同じページの組に効くファイルを 1 行にまとめる。メニューにだけ効くファイルの行には「（メニューだけ）」と付ける
- 前に流したページと単位のうち、ハッシュと幅が今も合うものは流し直さない
  - 前の記録は、この worktree で前に出したものと、`--update-pr` のときの PR 本文のもの
- `--par` は `bun run layout` に渡す
- 同じリポジトリのほかの worktree の `local-checks` とは同時に走らない。ロックが外れるまで待ち、来た順に流す
  - ロックは git の共通のフォルダ（`git rev-parse --git-common-dir`）の `local-checks.lock`。中に持ち主の PID がある
  - 待っているものは `local-checks.lock.queue` に札を置き、来た順に進む（[scripts/lib/repo-queue.ts](scripts/lib/repo-queue.ts)）。待つ間は、先に待っているものの数を出す
  - 持ち主のプロセスが終わっていれば、ロックを引き取って進む。待っている間に終わったプロセスは順番から外す
  - 1 分のあいだ見に来ない待ち手は飛ばす。動き出したら元の順番に戻る
  - 順番待ちを入れる前の版のブランチの `local-checks` は、順番を守らずに取ることがある
  - 取る・引き取る・外すは、短い排他（`local-checks.lock.mutex`）の中で行う。排他が 10 秒外れなければ止まるので、ほかの `local-checks` が動いていないことを確かめてから消す
  - 仕組みは [scripts/lib/repo-lock.ts](scripts/lib/repo-lock.ts)
- `local-checks` を通さずに流している `bun run layout`・`style`・`behavior` などがあれば、終わるまで待つ（macOS・Linux だけ）
  - 待つのは流し始める前だけ。流し始めた後に別の端末で打った検査とは並ぶ

### 範囲

範囲は、main から分かれた点とブランチの先で、ハッシュの違うページと単位です。ページのハッシュは、そのページの描画に関わるファイルの道筋と中身から作ります。

ハッシュは、ページごとに 2 つの単位で作ります。

| 単位 | 崩れの検査の状態 | ハッシュの元 |
| --- | --- | --- |
| 本文 | 既定・a・b | 描画に関わるファイルのうち、メニューの図柄の出力（`src/pages/menu-art.json.ts`）からだけたどれるものを除いたもの |
| メニュー | メニュー | 本文のハッシュと、メニューの図柄の出力とメニューの部品（`src/components/Rail.astro`）からたどれるファイル |

- メニューのハッシュは本文のハッシュを含む。本文を調べ直すページは、メニューも調べ直す
- メニューのハッシュだけが変わったときは、代表のページだけでメニューを調べる
  - 代表は、カテゴリごとに 1 ページと、一覧にないページ（トップ）。前からあるページを先に選ぶ。選び方は [scripts/local-checks-scope.ts](scripts/local-checks-scope.ts) の `menuPages`
  - メニューの中身は、選んだカテゴリと現在地の印のほかは、どのページでも同じになる。同じであることは [test/pages/scope-facets.test.ts](test/pages/scope-facets.test.ts) が確かめる
  - ページの CSS は `main` の外に効かないので、メニューの崩れはページに依らない。特定のページの処理が新しいメニューとだけ合わない崩れは、見つけられない
  - 一覧が読めない形のときは、全ページで調べる
- メニューの図柄の出力はメニューの表示にだけ使い、崩れの検査の既定・a・b では読まないので、本文には効かない。一覧は [scripts/local-checks-scope.ts](scripts/local-checks-scope.ts) の `MENU_ROOTS`
- 下の表の「範囲」は、断りがなければ本文とメニューの両方

| 変えたもの | 範囲 |
| --- | --- |
| ページの `.astro`・`src/tools/<ページ>/` の CSS・TS・データ | そのページ |
| `src/components/`・`src/lib/` の部品やモジュール | それを import でたどれるページ |
| `src/layouts/`・`src/styles/site.css` など全ページが読むもの | 全ページ |
| `package.json` の依存と `build`・`layout`・`bun.lock`・`tsconfig.json`・`.mise.toml` | 全ページ |
| `astro.config.ts` と、そこからたどれるもの（PostCSS のプラグイン・幅の境目の表など） | 全ページ |
| 崩れの検査の道具（`scripts/layout.ts` からたどれるもの） | 全ページ |
| 崩れの検査の許可リスト（`scripts/layout-allow.ts`） | 変えた項目のページ。`page: '*'` の項目は全ページ |
| メニューの図柄の出力からだけたどれるもの | 代表のページのメニュー |
| ツールの一覧（`src/data/tools.ts`） | 変えた値を出すページ（下の「一覧と図柄」）と、代表のページのメニュー。`r` だけなら、そのツールとトップ |
| カードの図柄（`src/lib/cards/arts/`・`src/tools/<ページ>/card-*.ts`）と図柄の索引（`src/data/card-art.ts`） | その図柄のカードを出すページとトップと、代表のページのメニュー |
| `public/` のフォルダの素材 | そのフォルダを指すページ。指すページが見つからなければ全ページ（下の「public/ の素材」） |
| `public/` の直下のファイル（共有の画像を除く）・旧 URL の転送など、ほかのページ以外の出力 | 全ページ |
| 共有の画像（`public/og.png`・`public/og/`） | なし |
| 部品の見本（`src/gallery/`）と、見本だけが読むファイル | なし |
| 文書（`.md`）・テスト・CI の設定・ほかの `scripts/`・型だけで読むファイル | なし |

#### 一覧と図柄

全ページが読むが、ページごとに効く部分が違う 2 つのファイルは、構文で読んで、ページに効く部分だけを数えます。仕組みは [scripts/local-checks-facets.ts](scripts/local-checks-facets.ts) にあります。

| 読む部品 | 本文で数える一覧の値 |
| --- | --- |
| `ToolLayout.astro`・`SiteLayout.astro` | ページ自身の `id`・`t`・`d` |
| `RelatedTools.astro` | 関連ツールの枠に出すツール（選んだ順）の `id`・`t`・`d`・`ic` |
| `ToolCard.astro` | なし（関数だけを使う） |
| `Rail.astro` | なし（メニューの中だけに出す。メニューの単位で、`r` を除く全項目と現在地を数える） |
| ほかのファイル（`index.astro` など） | ファイル全体 |

- どの部品が読んでも、配列のほかのコード（`keys()` など）は数える
- 関連ツールの選び方は [src/lib/page/related.ts](src/lib/page/related.ts) の `relatedOf` にあり、関連ツールの枠と範囲の計算が同じ関数を使う
  - 前後の画像比較のように、いま動いている版と違う版を比べるときは、木の `related.ts` が違えば絞らない
- 図柄の索引は、ページが出すカードの図柄のキーの分だけを数える。索引と図柄の表（`src/scripts/card-arts.ts`）から図柄のファイルへ進む辺も、そのキーだけをたどる
  - ツールのページは関連ツールのカードの図柄。トップとメニューは全部
  - ほかの経路（ツールの本体）から同じファイルを読んでいれば、そのページに入る
- 一覧は、次のときにファイル全体で数える
  - `tools.ts` が読めない形のとき。`CATS`・`LIST`・`TOOLS` が `const` でない、`TOOLS` が `LIST` をそのまま出さない、宣言と `typeof` のほかで 3 つの名前を使う、知らない項目がある、`id` が重なる、など
  - 全ページに効く入口（ビルドの設定・崩れの検査の道具）が一覧を読むとき
  - 木の `related.ts` が、いま動いている版と違うとき
  - 本文では、上の表にない部品が一覧を読むページと、関連ツールの枠が `relatedOf(一覧, ページ)` のほかを出すかもしれないページ。このページは図柄も全部たどる
    - 関連ツールの枠をツールのページの枠のほかが読むとき
    - ツールのページの枠が、関連ツールの枠に `<RelatedTools current={id} />` で自身の `id` をそのまま渡す形でないとき。式の波括弧の中（`{cond && …}`・`{xs.map((id) => …)}`）に置くときも含む
    - 関連ツールの枠が、`tools.ts` の `TOOLS` を `related.ts` の `relatedOf` にじかに渡し（`relatedOf(TOOLS, current)`）、その結果をそのまま `{list.map((t) => <ToolCard t={t} />)}`（式の波括弧の外）で `ToolCard.astro` に並べる形でないとき。一覧を加工する、props で受け取る、選んだ後に並べ替える、`current` を書き換える、別のファイルから同じ名前で読む、など
    - ページが `ToolLayout` に渡す `id` はページ名と同じで、部品は一覧の項目を書き換えないという前提で、ここは確かめない
  - メニューでは、`Rail.astro` と `src/pages/menu-art.json.ts` のほかが一覧を読むとき（全ページのメニュー）
- 図柄の索引は、次のときにファイル全体で数え、図柄も全部たどる
  - `card-art.ts` が読めない形のとき。`ARTS` が `const` でない、`ARTS` の値が名前空間の import でない、`ARTS` と図柄の import のほかで図柄の名前かキーを使う（`ARTS['sq']`・`ARTS.sq`）、`ARTS[…]` を名前のほかの式で引く、など
  - `ARTS` を、全部の図柄を同じように扱う形のほかで読むとき。許すのは次の 3 つで、関数と表はファイルの中では使わない
    - `typeof ARTS`
    - 引数で引く関数（`const artAt = (key) => ARTS[key].art(0)`。引数は既定値のない 1 つだけで、本体は式で、引数はそこでだけ使う）
    - 全図柄の表（`const ART = Object.fromEntries(entries.map(([k, m]) => [k, m.art]))`。`entries` は `Object.entries(ARTS)`）
  - 索引と図柄の表が違うファイルを指すとき。索引の型でない読み込みか、図柄の表の glob が、同じ図柄のファイルを 2 度読むとき
  - 全ページに効く入口が索引か図柄の表を読むとき、木の `related.ts` が違うとき
  - ページごとに、カードの部品・関連ツールの枠・索引・図柄の表を、上で決めた読み手のほかが読むとき
- カードの部品は、出すカードの図柄だけを `artAt(t.ic)` で読む前提で絞る。ほかの図柄を読む書き方（予備の図柄など）にするときは、絞り方も直す
- 一覧と図柄の索引は、それぞれ別に判断する。一方を全体で数えても、もう一方は絞ることがある
- 部品の出力に、数えない値が出ないことは [test/pages/scope-facets.test.ts](test/pages/scope-facets.test.ts) が確かめる
  - カードの部品と、ツールのページ 1 つ（`timer555`）を、一覧の値を変えて描き比べる。ページは枠・`SiteLayout`・関連ツールの枠・上部の帯を通る
  - 部品の使い方を変えてテストが落ちたら、用途の表も直す
- 図柄を足すと、全ページが読む JS（`card-motion` の図柄の表と、全図柄をまとめた `card-worker`）は変わる。図柄のファイルを読むのはカードにポインタが入ったとき（マウスを乗せる、指で触れる）で、読み込みに失敗したときは Worker で描く。開いた直後の表示には使わないので、範囲には入れない

#### public/ の素材

`public/` の素材は import せず、URL の文字列で読みます。そこで、ページの描画に関わるファイルの文字列から、指しているフォルダを拾います。仕組みは [scripts/local-checks-public.ts](scripts/local-checks-public.ts) にあります。

- フォルダの名前のすぐ後に `/` が続く文字列を、そのフォルダを指すものとみなす
  - `'moon/color8.jpg'`・`` `${BASE}jupiter/${file}.webp` ``・`` `${base}photos/halo/${id}.jpg` `` など
  - フォルダの名前だけを入れた変数（`const DIR = 'moon'`）も、指すものに数える
  - 見るのは TS・Astro・CSS だけ。`src/` の JSON・SVG・HTML か `public/` の JSON に素材の URL を書くと、範囲から漏れるので `bun run test` が落ちる
  - import の指定・コメント・ページへのリンク（`<a href="../moon/">`）は見ない
- 数えるのはフォルダの単位。1 枚を変えると、同じフォルダの別の 1 枚だけを読むページも範囲に入る
- 共通のモジュールが指すフォルダは、そのモジュールを import でたどれるページすべてに入れる
- 次のものは全ページに入れる
  - どのページも指さないフォルダ。旧 URL のために残した `electric/`・`filter/`・`svg/` も、転送の表が全ページに効くので同じ
  - `public/` の HTML・CSS・JS。中からほかの素材を読むことがあるため
- フォルダの名前が文字列に出ない書き方（`` `${BASE}${dir}/a.png` ``・`join('public', dir)`）のあるページには、すべてのフォルダの素材を入れる
  - 範囲が広がるので、フォルダの名前は URL の文字列に書く。この書き方が `src/` にあると `bun run test` が落ちる
  - 見分けるのは、`BASE_URL`・`base`・`baseUrl`・`/tools/`・`public` と、同じファイルで `BASE_URL` を入れた変数に続くもの
- 次の書き方は見分けられず、範囲から漏れる。使わない
  - base を別の名前の引数で受け取り、その後に変数でフォルダをつなぐ
  - フォルダの名前だけを関数に渡し、別のファイルで `/` をつなぐ（`load('moon')`）

#### たどり方

- ページの描画に関わるファイルは、ページの `.astro` から import をたどって集める
  - TS と Astro の import・`export … from`・`import()`・`new URL('./worker.ts', import.meta.url)`・`import.meta.glob`・CSS の `@import` と `url()`・`?url` や `?raw` で読む素材をたどる
  - 型だけの import（`import type`）と、`.astro` の属性のある script（`is:inline` など）の中はたどらない
  - `src/pages/<ページ>/` の出力（solar-eclipse の JSON など）は、そのページに入れる
- どのページからもたどれない `src/` のファイルは、`src/tools/<ページ>/` の中ならそのページ、外なら全ページに入れる
  - 部品の見本と、見本からだけたどれるファイルは除く。公開するサイトに出ないため
  - ビルドが fs で読むデータ（solar-eclipse の CSV など）があるため
  - `src/tools/` の外にたどれないファイルがあると、`bun run test` が落ちる（[test/scripts/local-checks.test.ts](test/scripts/local-checks.test.ts)）。どこからも読まなくなったファイルを消し忘れたときも落ちる
  - たどり方の漏れのうち、テストで見つかるのはこの全ページに入る分だけ。ほかのページが直に読むファイルへの漏れは見つからない。import の書き方を増やしたら、たどり方も足す
- 関係のない main を取り込んでも、範囲のページに効くファイルが変わらなければハッシュは変わらない。流し直さなくてよい
- main が進んでも、ブランチに取り込まなければ範囲もハッシュも変わらず、記録は有効なまま残る。main と衝突しない限り、取り込まない
  - 取り込むと、範囲のページに効くファイルが main でも変わっていた分を流し直す。ツールの一覧が変わっていれば、代表のページのメニューも流し直す
- `@media` の幅の境目（`min-width`・`max-width`）を足すか消すか値を変えると、そのファイルを読むページに境目の前後の幅を足す
  - `min-width:1000px` なら 999 と 1000、`max-width:620px` なら 620 と 621
  - 200 px より狭い幅と 4000 px より広い幅は足さない（`bun run layout` が開けない）
  - 名前の境目（`(--pc)`）と `widthQuery('--pc')` は、[src/lib/ui/breakpoints.ts](src/lib/ui/breakpoints.ts) の表で値に直して数える
  - CSS の境目は、`@media` の祖先の規則と直下の規則のセレクタと組にして数える。同じファイルの中で 2 つの規則の境目を入れ替えても、両方の前後を足す
    - 祖先と直下のセレクタが同じ 2 つの `@media` の境目を入れ替えたときは見分けられない
  - CSS（`.astro` の `style` を含む）は PostCSS で、TS（`.astro` のフロントマターと `script` を含む）と境目の表は TypeScript の構文木で読む。入れ子の `@media` も数え、コメントの中は数えない
  - `.astro` の `media` 属性（`<source media="…">`）も数える
  - 読めない CSS は、中の境目をすべて変わったとみなす
  - 境目の表は名前ごとに数える。2 つの名前の値を入れ替えても、両方の前後を足す
  - 境目の中の規則の中身を変えるだけなら、幅は足さない
  - ページが新しく import し始めたファイルと、import しなくなったファイルは、その中のすべての境目の前後を足す。メニューの図柄の出力が読み始めたファイルと、読まなくなったファイルも同じ
  - 新しいページは既定の幅だけで調べる。読むファイルの境目をすべて足すと、幅が数十になるため
- Renovate の PR も同じ規則で決まる。依存を上げると `bun.lock` が変わるので全ページになる
  - 手元に取り込んで流し、記録を本文に貼る
  - Renovate が PR を更新すると本文が作り直されて記録が消える。依存の版も変わるので、流し直す

### CI での照合

[.github/workflows/local-checks.yml](.github/workflows/local-checks.yml) が、PR を開いたとき・push したとき・本文を書き換えたときに照らします。チェックの名前は `local-checks` で、必須のチェックです。

- 照らすのはブランチの先の版。マージを試した版ではない
- 範囲が空なら、記録がなくても通る
- 落ちるのは次の 4 つ
  - 記録がない
  - 記録が古い（記録の後に、範囲のページの描画に関わるファイルが変わった）
  - 範囲の漏れ（記録にないページと単位がある、または調べていない幅がある）
  - 記録が読めない
- 本文は信頼できない入力として扱う。式で `run:` に埋め込まず、API から読んでファイルに書く
- 防ぐのは、流し忘れ・古い記録の使い回し・ページや幅の漏れ。記録の偽装は防がない
- 仕組みは [scripts/local-checks.ts](scripts/local-checks.ts)・[scripts/local-checks-scope.ts](scripts/local-checks-scope.ts)・[scripts/local-checks-record.ts](scripts/local-checks-record.ts) にある

## 前後の画像比較

サイト全体の見た目を変える PR で、改修の前後をユーザーが並べて見るための道具です。画素の差を合否にはせず、差のある所を一覧にして人が見ます。CI では走らせません。

```sh
bun run shot-diff                              # main から分かれた点と HEAD を比べる
bun run shot-diff adpcm parts                  # ページを絞る（見本は parts・parts/instrument など）
bun run shot-diff --base <rev> --head <rev>    # 比べる 2 つの版を指す
bun run shot-diff --all --state 既定           # 全ページを開いた直後だけ
bun run shot-diff --scheme light,dark --state 既定,開,メニュー
```

- 比べる版
  - 既定は、origin の main から分かれた点（基準）と HEAD（比べる版）。始めに origin の main を取りに行く
  - コミットした版を撮る。作業ツリーの変更は入らない
  - 2 つの版を作業ツリーの外（一時フォルダの `tools-shot-diff/build-<コミット>`）に出し、依存を入れてビルドする。部品の見本も入れる
  - 同じコミットのビルドは使い回す。新しい 4 つだけを残し、古いものは消す
  - ほかの worktree の `shot-diff` とは同時に走らない。ロック（一時フォルダの `tools-shot-diff/lock`）が外れるまで待つ
    - 片付けが、ほかの回の使っているビルドを消さないようにするため。ロックの仕組みは local-checks と同じ（[scripts/lib/repo-lock.ts](scripts/lib/repo-lock.ts)）
- 撮るページ
  - ページ名を省くと、local-checks と同じ範囲（「ローカルの検査の記録」の「範囲」）のページと、部品の見本の 4 ページ
    - 基準の版にだけあるページ（消したページ）も足す。範囲は比べる版のページだけを数えるため
  - `--all` で全ページと見本。ページ名と一緒には渡せない
  - 片方の版にしかないページも撮り、「基準だけ」「比べる版だけ」として並べる
- 撮る組み合わせ
  - 幅: ページは 412 × 915 px（スマホ）と 1280 × 900 px。見本は 1000 × 900 px も撮る。`--width` で置き換える（足すのではない）
  - 配色: ページは明だけ。見本は明と暗。`--scheme` で置き換える
  - 状態: 既定は「既定」と「開」。`--state` で置き換える。意味は崩れの検査と同じ
    - 既定: 開いた直後
    - 開: 既定のあとに、畳んだところを開いた後。メニューを撮らないときも同じだけ時間を進めてから開き、撮る時刻をそろえる
    - a・b: 崩れの検査と同じ設定で開き直した後。設定は基準の版で作り、両方の版に使う
    - メニュー: 上部のメニューを開いた後。ボタンを押してもメニューが出なければ、撮れない組として数える
  - ページの高さ全体を撮る。30000 px を超える分は撮らない
- 揺れを除く仕組みは振る舞いの記録と同じ（[scripts/page-driver.ts](scripts/page-driver.ts)）
  - 加えて、ブラウザの描画を CPU の 1 本の糸に限り、文字のアンチエイリアスを揺らさない。同じ版を 3 回撮り、全部の画素が一致することを確かめた
  - 前後の画素を比べる。PNG のバイト列が違っても、画素が同じなら差なし
  - 前後で違う組は、両方の版を 1 つずつ開いて撮り直す。どちらかの版で 1 回目と 2 回目が違えば（2 回目に撮れなかったときも）「揺れ」として分ける
    - 揺れの組に載せるのは、前後が違った回の画像。どの回かを一覧に書く
    - 1 回目は両方の版を同時に開く。描き終わるまでの時間が混み具合で変わるページ（halo の写真など）では、同時に開いた順番の差が前後の差に出るため、撮り直しは分ける
- 一覧
  - 一時フォルダの `tools-shot-diff/reports/<日時>/` に、`index.html`・`index.json`・画像を書く。今回を含めて新しい 3 つだけを残す
  - `--out` で置き場を変える。作業ツリーの外の、空かまだないフォルダだけを渡せる。`reports/` の外の置き場は消さない
  - 差のある組ごとに、違う画素のある行を帯にまとめ、前・後・差の 3 枚を並べる。差の画像は、違う画素を赤、ほかを淡い灰色で描く
    - 帯は 1200 px で切り、1 組に 10 本まで並べる。前後の全体の画像へのリンクも付ける
    - 高さが変わると、そこから下はずれて全部が差になる。全体の画像で見比べる
  - 差のない組は、ページごとの数だけを出す。30000 px より下を撮っていない組は、名前を出す
  - `index.json` には、組ごとの見出し・区分（差あり・揺れ・片方だけ・差なし）と、前・後・差の画像のファイル名が入る。一覧を分けて並べ直すときに使う
  - ページが出した例外とコンソールのエラーも `index.json` に入る（a・b の設定を作る回と撮り直しの回を含む）。エラーは差とは数えない
- 差があっても終了コードは 0。撮れない組があるか、1 組も撮れなかったときは 1、引数の誤りは 2
- 全 103 ページで 17 分ほど（`--par 4`）。一覧は 700 MB ほどになる
  - halo は 1 ページで 1〜5 分かかる。同時に撮るほかのページも遅くなる
- 揺れと差の限界
  - 同じ版どうしで比べても、数ページで揺れが出る。412 px で畳んだところを開いた後に多い
  - 同じ版どうしで、文字のわずかな違いが差として出ることがある（bifurcation の表の添字で 100 画素ほど）
  - 揺れも差と同じく、前・後・差の画像を並べる。見るときは揺れた版を確かめる
- ブラウザは Chrome だけ。見つからなければ環境変数 `CHROME` で指す
- 仕組みは [scripts/shot-diff.ts](scripts/shot-diff.ts)。PNG の読み書きは [scripts/lib/png.ts](scripts/lib/png.ts)

## 部品の見本

共通の部品とサイト共通のクラスを並べたページです。前後の画像比較で、部品の見た目の変化をページの外で見るために使います。公開するサイトには入れません。

- 置き場は [src/gallery/](src/gallery/)
  - 小文字で始まる `.astro` が見本のページ。大文字で始まるもの（`Nav.astro`）は見本の中の部品
  - ページは 4 つ: `parts`（汎用の部品）・`parts/instrument`（楽器の枠）・`parts/input`（音声の入力の枠）・`parts/player`（再生・日時・観測地）
  - 決まった `id` を持つ部品は 1 ページに 1 つしか置けないので、ページを分けている
- 出る場所
  - 開発サーバ（`bun run dev`）では `/tools/parts/` に出る
  - ビルドでは、環境変数 `TOOLS_GALLERY=1` のときだけ出る。サイトマップには入れない
  - 足しているのは [scripts/gallery.ts](scripts/gallery.ts)（Astro のインテグレーション）
- 動き
  - ページと同じ制御（`Choice`・`ParamGroup`・`Toggle`）を [src/gallery/client.ts](src/gallery/client.ts) の `initGallery` で動かす
  - 設定は `localStorage` に読み書きしない（[src/lib/ui/store.ts](src/lib/ui/store.ts) の `noStore`）。ほかのページの保存した設定にも触れない
  - 配色は、サイト全体の保存した配色を読んで同じ配色で開く。切り替えても保存しない（[src/lib/page/site.ts](src/lib/page/site.ts) の `holdTheme`）
    - 前後の画像比較は、この保存した配色で明と暗を当てて撮る
  - 押した状態・警告・無効などの見た目は、見本の `script` で制御を動かして作る。要素が欠けたら例外にする（`$()`）
  - `Busy` は出た後の形にする。撮影はアニメーションを止めるので、そのままでは出る前の透明な形で撮れる
  - 通知（`Toast`）はマークアップだけを置き、出さない。画面の下に固定して本文の行を隠すため
- 漏れの検査: [test/pages/gallery.test.ts](test/pages/gallery.test.ts)
  - `src/components/` の部品が、見本のページから import でたどれて、タグとして置かれているか
  - `src/styles/site.css` のクラスが、見本の HTML に出るか
  - 並べないものは、テストの表（`SKIP_COMPONENTS`・`SKIP_CLASSES`）に理由と一緒に書く。並べるようになったら表から消す。消し忘れるとテストが落ちる
  - 部品やクラスを足したら、見本にも並べる
- 見本のページも [test/pages/markup.test.ts](test/pages/markup.test.ts) で描き、`id` の重複を探す
- 見本だけを変えても、local-checks の範囲は空

## データを作るスクリプト

リポジトリに入れるデータや画像を作るスクリプトは、`package.json` に `data:<名前>` で載せています。引数と出典は、各スクリプトの先頭のコメントにあります。

- 元のファイルを残して使い回すスクリプトは、OS の一時ディレクトリの `nanase-tools-*` に置く。引数で置き場を変えられる
- 複数のスクリプトが使う処理は `scripts/lib/` に置く
- `data:math-font` だけは Python で動く

## 共有の画像

共有したときに出る画像（OGP）と README の冒頭の画像は、カードの図柄から作ります。

| 画像 | 使う所 | 作り直すコマンド | 作り直すとき |
| --- | --- | --- | --- |
| `public/og/<id>.png` | 各ツールのページの共有 | `bun run data:og-pages` | ページを足したとき。図柄とその色（`site.css`）・ページ名・カードの説明・画像の配置を変えたとき |
| `public/og.png` | トップの共有 | `bun run data:og-image` | 並べている図柄か副題を変えたとき |
| `.github/banner.svg` | README の冒頭 | 同上 | 同上 |

`data:og-pages` は、古くなった画像とまだない画像だけを作ります。`--all` を付けると全部を作り直します。

- 選んだ色と作ったときのハッシュを [scripts/og-pages.json](scripts/og-pages.json) に控える。画像と一緒にコミットする
- 画像が古いか足りないか、控えと食い違うと、`bun run test` が落ちる（[test/scripts/og-pages.test.ts](test/scripts/og-pages.test.ts)）
- 文字の折り方や色の選び方のように、HTML に出ない所を変えたら、[scripts/lib/og-page.ts](scripts/lib/og-page.ts) の `VERSION` を上げる
- 画面では共有のメニューの中にだけ、決まった寸法で出る。絵が変わっても配置は変わらないので、local-checks の範囲には入れない

フォントは Google Fonts から取り、PNG は Edge か Chrome のヘッドレスで撮ります。ブラウザは決まった場所から探します（Windows は Edge、macOS は Edge と Chrome、Linux は Edge・Chrome・Chromium）。ほかの場所のブラウザを使うときは、環境変数 `BROWSER` で指定します。

## 取り残しの片付け

開発サーバやヘッドレスのブラウザが残ると、worktree を消せなくなります。`bun run reap` で止めます。

```sh
bun run reap                  # 取り残されたヘッドレスブラウザ
bun run reap -Worktree .      # この worktree の開発サーバなども
bun run reap -DryRun          # 止めずに一覧だけ出す
```

- 止めるのは、使い手の終わったヘッドレスブラウザと、コマンドラインに worktree のパスを含む node・bun・deno
  - ブラウザは、プロファイルが一時フォルダにあるものだけを見る。ふだん使うブラウザには触れない
  - 判定は、Windows は [scripts/reap.ps1](scripts/reap.ps1)、macOS と Linux は [scripts/lib/reap.ts](scripts/lib/reap.ts) にある。止めるものは同じ
  - macOS と Linux では、引数を `--worktree`・`--dry-run` の形でも渡せる
- 開発サーバ（`bun run dev`）は次のときに自分で終わる。仕組みは [scripts/dev-lifetime.ts](scripts/dev-lifetime.ts) にある
  - 起動した端末やコマンドが終わったとき。Windows では親を止めても子が残るので、起動したときの親をたどったプロセスを 5 秒ごとに見る
  - ページの要求も HMR の接続もないまま 60 分が過ぎたとき。分は環境変数 `TOOLS_DEV_IDLE_MIN` で変え、0 なら見ない
- スクリプトからブラウザを動かすときは [scripts/headless.ts](scripts/headless.ts) の `launchHeadless` を使う
  - 例外や Ctrl+C で終わっても、ブラウザを止めてプロファイルを消す

## 旧 URL の転送

旧 URL（`/tools/electric/timer555.html` など）と新 URL の対応は [src/data/redirects.ts](src/data/redirects.ts) にあります。ビルドすると、旧パスに転送のページができます。

本番の転送は Cloudflare の Bulk Redirects で行います。

1. `bun run data:redirects` で `redirects/cloudflare.csv` を作り直す
2. ダッシュボードの Bulk Redirects で、リストへ CSV を取り込む
