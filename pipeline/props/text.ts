// Road-sign letters as centre lines: even stroke, round bowls, square ends. Our own drawing on a grid 4 wide and 6 high, y up, so no font is involved.
// M and L take one point, Q a control point and an end point.
const G: Record<string, string> = {
  A: 'M0 0 L2 6 L4 0 M0.72 1.9 L3.28 1.9', B: 'M0 0 L0 6 L2.3 6 Q3.75 6 3.75 4.6 Q3.75 3.2 2.3 3.2 L0 3.2 M2.3 3.2 Q4 3.2 4 1.6 Q4 0 2.3 0 L0 0', C: 'M3.9 4.5 Q3.5 6 2 6 Q0 6 0 4 L0 2 Q0 0 2 0 Q3.5 0 3.9 1.5', D: 'M0 0 L0 6 L1.8 6 Q4 6 4 3.8 L4 2.2 Q4 0 1.8 0 L0 0', E: 'M3.7 6 L0 6 L0 0 L3.7 0 M0 3.1 L3.1 3.1', F: 'M3.7 6 L0 6 L0 0 M0 3.1 L3.1 3.1', G: 'M3.9 4.6 Q3.5 6 2 6 Q0 6 0 4 L0 2 Q0 0 2 0 Q4 0 4 1.9 L4 2.8 L2.2 2.8',
  H: 'M0 0 L0 6 M4 0 L4 6 M0 3.1 L4 3.1', I: 'M0 0 L0 6', J: 'M3.4 6 L3.4 1.8 Q3.4 0 1.7 0 Q0 0 0 1.7', K: 'M0 0 L0 6 M3.9 6 L0 2.1 M1.35 3.45 L4 0', L: 'M0 6 L0 0 L3.6 0', M: 'M0 0 L0 6 L2.2 1.6 L4.4 6 L4.4 0', N: 'M0 0 L0 6 L4 0 L4 6', O: 'M2 0 Q0 0 0 2 L0 4 Q0 6 2 6 Q4 6 4 4 L4 2 Q4 0 2 0 L1.8 0', P: 'M0 0 L0 6 L2.2 6 Q4 6 4 4.35 Q4 2.7 2.2 2.7 L0 2.7', Q: 'M2 0 Q0 0 0 2 L0 4 Q0 6 2 6 Q4 6 4 4 L4 2 Q4 0 2 0 L1.8 0 M2.4 1.6 L4.2 -0.4', R: 'M0 0 L0 6 L2.2 6 Q4 6 4 4.45 Q4 2.9 2.2 2.9 L0 2.9 M2.1 2.9 L4 0',
  S: 'M3.8 4.7 Q3.5 6 2 6 Q0.15 6 0.15 4.55 Q0.15 3.5 2 3.1 Q4 2.7 4 1.5 Q4 0 2 0 Q0.3 0 0 1.4', T: 'M2 0 L2 6 M0 6 L4 6', U: 'M0 6 L0 2 Q0 0 2 0 Q4 0 4 2 L4 6', V: 'M0 6 L2 0 L4 6', W: 'M0 6 L1.2 0 L2.6 5 L4 0 L5.2 6', X: 'M0 0 L4 6 M0 6 L4 0', Y: 'M0 6 L2 2.9 L4 6 M2 2.9 L2 0', Z: 'M0.1 6 L3.9 6 L0 0 L4 0',
  '0': 'M1.9 0 Q0 0 0 2 L0 4 Q0 6 1.9 6 Q3.8 6 3.8 4 L3.8 2 Q3.8 0 1.9 0 L1.7 0', '1': 'M0.1 4.7 L1.4 6 L1.4 0', '2': 'M0.1 4.5 Q0.3 6 2 6 Q3.8 6 3.8 4.5 Q3.8 3.4 2.4 2.1 L0 0 L3.9 0', '3': 'M0.3 6 L3.7 6 L1.8 3.6 Q3.9 3.6 3.9 1.8 Q3.9 0 2 0 Q0.3 0 0 1.4', '4': 'M3 0 L3 6 L0 1.7 L4 1.7', '5': 'M3.6 6 L0.5 6 L0.2 3.2 Q1 3.8 2 3.8 Q3.9 3.8 3.9 1.9 Q3.9 0 2 0 Q0.3 0 0 1.3', '6': 'M3.6 4.9 Q3.2 6 2 6 Q0 6 0 3.6 L0 2 Q0 0 2 0 Q3.9 0 3.9 1.8 Q3.9 3.6 2 3.6 Q0.4 3.6 0 2.2', '7': 'M0 6 L3.8 6 L1.3 0', '8': 'M2 3.2 Q0.3 3.3 0.3 4.6 Q0.3 6 2 6 Q3.7 6 3.7 4.6 Q3.7 3.3 2 3.2 Q0 3 0 1.5 Q0 0 2 0 Q4 0 4 1.5 Q4 3 2 3.2', '9': 'M0.3 1.1 Q0.7 0 1.9 0 Q3.9 0 3.9 2.4 L3.9 4 Q3.9 6 1.9 6 Q0 6 0 4.2 Q0 2.4 1.9 2.4 Q3.5 2.4 3.9 3.8',
  '-': 'M0.3 2.8 L2.3 2.8', ':': 'M0 0.8 L0 1.7 M0 3.6 L0 4.5', '.': 'M0 0 L0 0.9', '/': 'M0 0 L2.8 6',
};
const WIDE: Record<string, number> = { I: 0, '1': 1.4, M: 4.4, W: 5.2, J: 3.4, '-': 2.6, ':': 0, '.': 0, '/': 2.8, ' ': 1.3, L: 3.6, F: 3.6, E: 3.7 }, wide = (c: string) => WIDE[c] ?? 4, GAP = 1.75;
export const textWidth = (s: string, h: number) => ([...s].reduce((w, c) => w + wide(c) + GAP, 0) - GAP) * (h / 6);
/** Centre lines of a word centred on 0, h high. */
export const strokes = (s: string, h: number, squeeze = 1): [number, number][][] => {
  const u = h / 6, o: [number, number][][] = []; let x = (-textWidth(s, h) * squeeze) / 2;
  for (const c of s) {
    const P = (a: number, b: number): [number, number] => [x + a * u * squeeze, (b - 3) * u]; let l: [number, number][] = [], at = [0, 0];
    for (const m of (G[c] ?? '').matchAll(/([MLQ])([-\d. ]+)/g)) { const v = m[2].trim().split(' ').map(Number); if (m[1] === 'M') o.push(l = [P(v[0], v[1])]); else if (m[1] === 'L') l.push(P(v[0], v[1])); else for (let k = 1; k <= 6; k++) { const t = k / 6, a = (1 - t) ** 2, b = 2 * t * (1 - t), e = t * t; l.push(P(a * at[0] + b * v[0] + e * v[2], a * at[1] + b * v[1] + e * v[3])); } at = v.slice(-2); }
    x += (wide(c) + GAP) * u * squeeze;
  }
  return o;
};
