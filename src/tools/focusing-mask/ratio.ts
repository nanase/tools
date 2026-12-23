/** 画面の画素密度が変わったとき（ブラウザの拡大、別の画面への移動）に fn を呼ぶ */
export function onRatioChange(fn: () => void): void {
  const watch = () =>
    matchMedia(`(resolution: ${devicePixelRatio}dppx)`).addEventListener(
      'change',
      () => {
        watch();
        fn();
      },
      { once: true },
    );
  watch();
}
