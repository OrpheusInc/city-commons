// Turn arrows and the bicycle-lane symbol, drawn as the painted shapes are: stretched along the road and read from the driver's seat.
import type { P2 } from '../../contracts/types.ts';
/** Draws a painted bar from a to b, or a filled convex shape. */
export interface Pen { bar: (a: P2, b: P2, w: number) => void; fill: (p: P2[]) => void }
/** x runs to the driver's right, y ahead, in metres from `o`. */
const frame = (o: P2, t: P2) => (x: number, y: number): P2 => [o[0] + t[0] * y - t[1] * x, o[1] + t[1] * y + t[0] * x];
/** One lane's arrow. `turn` is OpenStreetMap's value for the lane, such as `right` or `through;right`. About 2.7 m long: one stroke of even width that bends into a broad head. */
export function arrow(pen: Pen, o: P2, t: P2, turn: string) {
  const q = frame(o, t), ways = turn.split(';').filter(v => v && v !== 'none'); if (!ways.length) return; const on = ways.some(v => v === 'through'), side = ways.filter(v => v !== 'through'), W = 0.1;
  if (on) { pen.fill([q(-W, 0), q(W, 0), q(W, 1.72), q(-W, 1.72)]); pen.fill([q(-0.36, 1.72), q(0.36, 1.72), q(0, 2.75)]); }
  for (const v of side) { const s = v.includes('left') ? -1 : 1, turnBy = v.startsWith('slight') ? 0.85 : Math.PI / 2, y0 = on ? 0.55 : 1.05, R = 0.44, K = 1.25, n = 4; /** middle of the stroke and its heading; the bend is stretched along the road */ const mid: [number, number, number][] = on ? [] : [[0, 0, 0]]; for (let i = 0; i <= n; i++) { const a = (turnBy * i) / n; mid.push([R * (1 - Math.cos(a)), y0 + R * Math.sin(a) * K, a]); } const e = mid.at(-1)!, c = Math.cos(turnBy), d = Math.sin(turnBy); mid.push([e[0] + d * 0.2, e[1] + c * 0.2 * K, turnBy]);
    const P = (m: [number, number, number], k: number) => q(s * (m[0] + Math.cos(m[2]) * k), m[1] - Math.sin(m[2]) * k); for (let i = 1; i < mid.length; i++) pen.fill([P(mid[i - 1], -W), P(mid[i - 1], W), P(mid[i], W), P(mid[i], -W)]); const h = mid.at(-1)!; pen.fill([P(h, -0.46), P(h, 0.46), q(s * (h[0] + d * 0.62), h[1] + c * 0.62 * K)]); }
}
/** A bicycle with a helmeted rider, 1 m wide and 1.9 m long, and a straight arrow ahead of it. */
export function bicycle(pen: Pen, o: P2, t: P2) {
  const K = 1.75, f = frame(o, t), q = (x: number, y: number) => f(x, y * K), line = (v: [number, number][], w = 0.07) => { for (let i = 1; i < v.length; i++) pen.bar(q(...v[i - 1]), q(...v[i]), w); };
  for (const x of [-0.3, 0.3]) line(Array.from({ length: 11 }, (_, i): [number, number] => [x + Math.cos((i * Math.PI) / 5) * 0.185, 0.2 + Math.sin((i * Math.PI) / 5) * 0.185]), 0.06);
  line([[-0.3, 0.2], [-0.13, 0.5], [0.19, 0.5], [0.3, 0.2]]); line([[-0.13, 0.5], [-0.02, 0.2], [0.19, 0.5]], 0.06); line([[0.19, 0.48], [0.2, 0.62], [0.31, 0.62]], 0.06);
  line([[-0.15, 0.62], [0.02, 0.9], [0.23, 0.7]], 0.1); line([[-0.15, 0.62], [0.06, 0.44], [0, 0.2]], 0.09); pen.fill(Array.from({ length: 8 }, (_, i) => q(0.11 + Math.cos((i * Math.PI) / 4) * 0.095, 1.03 + Math.sin((i * Math.PI) / 4) * 0.085)));
  const a = (x: number, y: number) => f(x, y + 2.75); pen.bar(a(0, 0), a(0, 1.1), 0.12); pen.fill([a(-0.26, 1.04), a(0.26, 1.04), a(0, 1.8)]);
}
