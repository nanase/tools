/** デッキの立体に重ねる名前と、右（狭い画面では下）の拡大図へつなぐ目印 */
import type { Place } from './causes';
import { type Deck, SPOTS, TAGS } from './deck';
import { text } from './paint';

const LINE = 'rgba(242,194,48,.95)';
/** w × h はデッキの図の大きさ。small なら拡大図が下にある */
export function drawLink(
  g: CanvasRenderingContext2D,
  deck: Deck,
  place: Place,
  w: number,
  h: number,
  small: boolean,
): void {
  g.clearRect(0, 0, w, h);
  const [x, y] = deck.at(SPOTS[place]),
    c = small ? g.createLinearGradient(0, y, 0, h) : g.createLinearGradient(x, 0, w, 0);
  c.addColorStop(0, 'rgba(242,194,48,.24)');
  c.addColorStop(1, 'rgba(242,194,48,.05)');
  g.fillStyle = c;
  g.beginPath();
  if (small) {
    g.moveTo(x - 8, y + 4);
    g.lineTo(w * 0.06, h);
    g.lineTo(w * 0.94, h);
    g.lineTo(x + 8, y + 4);
  } else {
    g.moveTo(x + 4, y - 8);
    g.lineTo(w, h * 0.08);
    g.lineTo(w, h * 0.92);
    g.lineTo(x + 4, y + 8);
  }
  g.fill();
  g.strokeStyle = LINE;
  g.lineWidth = 2;
  g.beginPath();
  g.arc(x, y, 9, 0, 7);
  g.stroke();
  if (small) return;
  for (const t of TAGS) {
    if (!t.on.includes(place)) continue;
    const [a, b] = deck.at(t.p);
    g.strokeStyle = 'rgba(230,232,228,.8)';
    g.lineWidth = 1.2;
    g.beginPath();
    g.moveTo(a, b);
    g.lineTo(a + t.dx, b + t.dy - Math.sign(t.dy) * 9);
    g.stroke();
    text(g, t.s, a + t.dx, b + t.dy, { align: 'center' });
  }
}
