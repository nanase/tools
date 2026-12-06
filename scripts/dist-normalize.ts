/**
 * dist の HTML を前後で比べるための正規化（比べる側は scripts/dist-diff.ts）。
 * ビルドごとに変わるのは、_astro/ のファイル名の中のハッシュ（`名前.ハッシュ.拡張子`）。
 * ハッシュを、そのファイルの中で現れた順の番号に置き換える。
 * 名前と、どの参照が同じファイルかは残るので、読み込む JS・CSS の構成が変われば差として出る。
 */

/** `_astro/名前.ハッシュ.拡張子`。ハッシュは英数字と _ - の 8 字。名前は点を含んでよい */
const ASSET = /_astro\/([^"'\s<>()?#\\]*?)\.([A-Za-z0-9_-]{8})\.([A-Za-z0-9]+)(?![A-Za-z0-9_-])/g;

/** HTML のハッシュを、現れた順の番号（`.[1].` `.[2].` …）に置き換える */
export function normalizeHtml(html: string): string {
  const order = new Map<string, number>();
  return html.replace(ASSET, (_m, name: string, hash: string, ext: string) => {
    let n = order.get(hash);
    if (n === undefined) {
      n = order.size + 1;
      order.set(hash, n);
    }
    return `_astro/${name}.[${n}].${ext}`;
  });
}

/** 差分を読めるようにする表示用の整形。タグの境と、長い行の `; { } ,` のあとで折る。比べる文字列には使わない */
export function foldForDiff(text: string, width = 160): string {
  return text
    .replace(/></g, '>\n<')
    .split('\n')
    .flatMap((line) => (line.length > width ? line.replace(/([;{},])/g, '$1\n').split('\n') : [line]))
    .join('\n');
}
