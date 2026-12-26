import { fx, P, r1, TAU } from '../draw';

export const loop = 6;

/* カセットテープ: 左の元の音の波がカセットを通り、頭打ちになって右へ出る */
const Y = 23,
  SHELL = 'M39 7H81A3 3 0 0 1 84 10V38A3 3 0 0 1 81 41H39A3 3 0 0 1 36 38V10A3 3 0 0 1 39 7Z';
const wave = (x: number): number => 0.75 * Math.sin((TAU * x) / 24) + 0.42 * Math.sin((TAU * x) / 12 + 0.7);
function hub(x: number, w: number): string {
  let s = `<circle class="hd" cx="${x}" cy="${Y}" r="4.4"/><circle class="c" cx="${x}" cy="${Y}" r="4.4"/>`;
  for (let i = 0; i < 3; i++) {
    const c = Math.cos(w + (i * TAU) / 3),
      n = Math.sin(w + (i * TAU) / 3);
    s += P('c', `M${r1(x + 1.6 * c)} ${r1(Y + 1.6 * n)}L${r1(x + 4 * c)} ${r1(Y + 4 * n)}`);
  }
  return s;
}
export function art(t: number): string {
  const o = (t / loop) * 72,
    w = (TAU * 2 * t) / loop,
    orig = (x: number): number => Y + 1 - 17 * wave(x - o),
    taped = (x: number): number => Y + 1 - 17 * Math.max(-0.5, Math.min(0.5, wave(x - o)));
  return (
    P('c', fx(orig, 1, 33, 60)) +
    P('c t', fx(orig, 88, 119, 60), ' opacity=".4"') +
    P('a w', fx(taped, 88, 119, 60)) +
    P('hd', SHELL) +
    P('fb', SHELL, ' opacity=".22"') +
    P('b', SHELL) +
    P('fs', 'M41 14H79V32H41Z') +
    `<g opacity=".4"><circle class="ka" cx="50" cy="${Y}" r="7.4"/><circle class="ka" cx="70" cy="${Y}" r="6"/></g>` +
    hub(50, w) +
    hub(70, w) +
    P('b', 'M45 41L47 36H73L75 41') +
    '<circle class="fb" cx="60" cy="38.5" r="1.2"/>'
  );
}
