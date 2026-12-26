# 式の書体の出典とライセンス

`lm-math-web.woff2` は Latin Modern Math を絞って作ったフォントです。リポジトリの MIT ライセンスではなく、元のフォントの GUST Font License が付きます。

| 項目 | 内容 |
| --- | --- |
| 元のフォント | Latin Modern Math 1.959（B. Jackowski, P. Strzelczyk, P. Pianowski） |
| 入手先 | [CTAN の lm-math](https://ctan.org/pkg/lm-math) |
| ライセンス | GUST Font License（LaTeX Project Public License 1.3c 以降）。全文は [GUST-FONT-LICENSE.txt](GUST-FONT-LICENSE.txt) |
| 作り方 | [scripts/math-font.py](../../../scripts/math-font.py) |

## 元のフォントから変えた点

- 使う文字の範囲だけを残した
- 添字用の字形（`ssty`）と `dtls` の置き換えを外した
- 斜体のイタリック補正を字幅へ移した
- GUST Font License の頼みに従い、書体名を LM Math Web に変えた

# 発音記号の書体の出典とライセンス

`voice-ipa.woff2` は、声のしくみのページ（`/voice/`）で国際音声記号を表示するフォントです。Noto Sans を絞って作りました。リポジトリの MIT ライセンスではなく、元のフォントの SIL Open Font License が付きます。

| 項目 | 内容 |
| --- | --- |
| 元のフォント | Noto Sans 2.015（The Noto Project Authors） |
| 入手先 | [notofonts/latin-greek-cyrillic](https://github.com/notofonts/latin-greek-cyrillic) |
| ライセンス | SIL Open Font License 1.1。全文は [NOTO-SANS-OFL.txt](NOTO-SANS-OFL.txt) |
| 作り方 | fontTools の `pyftsubset` で、`src/tools/voice/ipa.ts` が使う文字だけを残した |

## 元のフォントから変えた点

- 使う文字だけを残した
- 合字と記号の位置合わせ（`ccmp`・`mark`・`mkmk`・`kern`）のほかの機能を外した
- 書体名を Voice IPA に変えた。元のライセンスに予約された名前（Reserved Font Name）の宣言はないが、Noto は Google の商標なので名前を残さない
