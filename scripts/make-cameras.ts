// Writes cameras.json and route.json from plan positions. Frozen after step 2: do not rerun with different numbers.
import { writeFileSync } from 'node:fs'; import { loadContext } from '../pipeline/lib/context.ts'; const c = loadContext(); const r = (v: number) => Math.round(v * 100) / 100;
// id, group, title, [x, z, eye above ground], [x, z, height above ground looked at], vertical fov
const C: [string, string, string, number[], number[], number][] = [
  ['fountain-1', 'landmark', 'Dupont Circle fountain from the south', [4, 22, 1.65], [-3.75, 5.3, 2.6], 50],
  ['fountain-2', 'landmark', 'Dupont Circle fountain, close', [-13.5, 0.5, 1.65], [-3.75, 5.3, 2.7], 55],
  ['patterson-1', 'landmark', 'Patterson Mansion from the park edge', [47, -3, 1.65], [83, -20, 9.5], 58],
  ['patterson-2', 'landmark', 'Patterson Mansion from P Street', [107, 12.3, 1.65], [84, -18, 10], 65],
  ['dupont-building-1', 'landmark', 'Dupont Circle Building from the circle', [1, 52, 1.65], [21, 118, 19], 58],
  ['dupont-building-2', 'landmark', 'Dupont Circle Building from Connecticut Avenue', [60, 106.5, 1.65], [24, 130, 15], 70],
  ['whittemore-1', 'landmark', 'Whittemore House from New Hampshire Avenue', [95, -113, 1.65], [66, -137, 6], 55],
  ['whittemore-2', 'landmark', 'Whittemore House from Q Street', [99.5, -151.5, 1.65], [68, -140, 6], 55],
  ['metro-q-1', 'landmark', 'Q Street Metro entrance', [-121, -150, 1.65], [-105, -138, -1], 60],
  ['metro-q-2', 'landmark', 'Q Street Metro entrance from the south', [-103, -118, 1.65], [-106, -140, 0], 62],
  ['street-q', 'street', 'Q Street, northwest tile, looking west', [-145.5, -153.3, 1.65], [-215, -174, 6], 60],
  ['street-p', 'street', 'P Street looking west', [-139, 11.2, 1.65], [-230, 10, 6], 60],
  ['street-mass', 'street', 'Massachusetts Avenue looking west', [-128, -49, 1.65], [-210, -93, 7], 60],
  ['street-conn', 'street', 'Connecticut Avenue storefronts north of the circle', [-49.6, -131, 1.65], [-82, -92, 5], 62],
  ['street-nh', 'street', 'New Hampshire Avenue looking northeast', [62, -82, 1.65], [120, -130, 8], 60],
  ['street-19', 'street', '19th Street rowhouses, looking north', [-9, -176, 1.65], [-33, -222, 6], 60],
  ['circle-1', 'circle', 'Inside the circle, looking northeast', [-38, 36, 1.65], [30, -40, 7], 62],
  ['circle-2', 'circle', 'The circle road and park from the west', [-72, -12, 1.65], [0, 8, 5], 62],
  ['air-1', 'air', 'Dupont Circle from the south', [10, 235, 120], [-4, 0, 0], 50],
  ['air-2', 'air', 'Dupont Circle from the northeast', [190, -190, 95], [-20, 10, 0], 50],
];
const cams = C.map(([id, group, title, p, l, fov]) => ({ id, group, title, pos: [p[0], r((p[2] > 20 ? 0 : c.surfaceY(p[0], p[1])) + p[2]), p[1]], look: [l[0], r((p[2] > 20 ? 0 : c.surfaceY(l[0], l[1]) < -4 ? 0 : c.surfaceY(l[0], l[1])) + l[2]), l[1]], fov }));
for (const q of cams) { const n = c.near(q.pos[0], q.pos[2], 0.4); if (n.length && q.group !== 'air') console.log('camera inside a building:', q.id, n[0].id); for (const t of [...c.area.trees, ...c.area.parkTrees]) if (Math.hypot(t.x - q.pos[0], t.z - q.pos[2]) < 2.5) console.log('tree close to', q.id, Math.hypot(t.x - q.pos[0], t.z - q.pos[2]).toFixed(1)); }
writeFileSync('contracts/cameras.json', JSON.stringify(cams, null, 1));
// t, x, z, height above ground, yaw (degrees, 0 north, positive left), pitch
const K = [[0, -38, 36, 1.65, -42, 2], [6, -24, 22, 1.65, -50, 3], [12, -14, 14, 1.65, -80, 5], [18, -22, -6, 1.65, -30, 4], [24, -40, -30, 1.65, 20, 4], [30, -62, -62, 1.65, 25, 5], [36, -84, -100, 1.65, 30, 5], [42, -112, -152, 1.65, 70, 5], [48, -150, -154, 1.65, 85, 5], [53, -180, -153, 2.5, 60, 4], [57, -190, -160, 30, -60, -10], [62, -150, -190, 60, -110, -20], [68, -20, -200, 70, -170, -25], [74, 120, -120, 50, -230, -22], [79, 150, 40, 45, -270, -18], [84, 60, 150, 40, -320, -15], [90, 0, 60, 14, -360, -5]].map(([t, x, z, h, yaw, pitch]) => ({ t, x, z, h, yaw, pitch }));
writeFileSync('contracts/route.json', JSON.stringify(K, null, 1));
