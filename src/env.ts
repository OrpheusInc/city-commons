// Sun, sky, shadows, haze and exposure.
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { preset, type Cascade, type Light } from './settings.ts'; import { HEIGHT_RANGE, hazeColor, preparePanes, contact, shared, skyColor } from './materials.ts'; import { Contact } from './post.ts'; import { culler } from './loader.ts';
type N = any; // shader nodes are untyped here: the published types reject many valid mixes of uniforms and numbers
const { Break, Fn, If, Loop, abs, agxToneMapping, atan, clamp, cos, dot, exp, float, floor, interleavedGradientNoise, max, mix, mx_fractal_noise_float, mx_noise_float, normalize, normalWorldGeometry, output, positionView, positionWorld, pow, renderGroup, screenCoordinate, shadow: shadowNode, sin, smoothstep, sqrt, step, texture, textureLoad, ivec2, uniform, uv, vec2, vec3, vec4, cameraPosition } = TSL as N;

const MARCH = 56;
// Radiance units: 1 is a white surface square to the midday sun. Azimuth is clockwise from north.
const LIGHT = {
  midday: { az: 165, el: 60, sun: [1.34, 1.24, 1.1], zenith: [0.024, 0.097, 0.37], horizon: [0.5, 0.6, 0.72], glow: [0.55, 0.5, 0.42], ground: [0.285, 0.252, 0.208], cloudLit: [1.05, 1.03, 1.0], cloudDark: [0.36, 0.4, 0.47], density: 0.00007, calm: 0.72, fill: 0.82, exposure: 2.38, lamp: 0.02, indoor: 0.05, grade: [1, 1, 1], sat: 1.2 },
  golden: { az: 265, el: 15, sun: [1.5, 0.87, 0.4], zenith: [0.035, 0.115, 0.34], horizon: [0.56, 0.46, 0.36], glow: [1.3, 0.76, 0.33], ground: [0.135, 0.108, 0.083], cloudLit: [1.2, 0.83, 0.53], cloudDark: [0.25, 0.25, 0.31], density: 0.0001, calm: 0.66, fill: 1.25, exposure: 2.9, lamp: 0.45, indoor: 0.13, grade: [1.05, 1, 0.92], sat: 1.27 },
};

/** Hardware-filtered 5 x 5 texel shadow lookup (Castano). Smooth edges without noise. */
const softShadow = Fn(({ depthTexture, shadowCoord, shadow }: N) => {
  const size = uniform(shadow.mapSize.x).setGroup(renderGroup), at = shadowCoord.xy.mul(size).toVar(), base = floor(at.add(0.5)).toVar(), s = at.x.add(0.5).sub(base.x).toVar(), t = at.y.add(0.5).sub(base.y).toVar(); base.assign(base.sub(0.5).div(size));
  const u = [[float(4).sub(s.mul(3)), float(3).sub(s.mul(2)).div(float(4).sub(s.mul(3))).sub(2)], [float(7), s.add(3).div(7)], [s.mul(3).add(1), s.div(s.mul(3).add(1)).add(2)]], v = [[float(4).sub(t.mul(3)), float(3).sub(t.mul(2)).div(float(4).sub(t.mul(3))).sub(2)], [float(7), t.add(3).div(7)], [t.mul(3).add(1), t.div(t.mul(3).add(1)).add(2)]];
  let sum: N = float(0); for (const [wv, ov] of v) for (const [wu, ou] of u) sum = sum.add(wu.mul(wv).mul(texture(depthTexture, base.add(vec2(ou, ov).div(size))).compare(shadowCoord.z))); return sum.div(144);
});

/** The same with 3 x 3 texels, for the nearest map: leaf shadows keep their shape. */
const crispShadow = Fn(({ depthTexture, shadowCoord, shadow }: N) => {
  const size = uniform(shadow.mapSize.x).setGroup(renderGroup), at = shadowCoord.xy.mul(size).toVar(), base = floor(at.add(0.5)).toVar(), s = at.x.add(0.5).sub(base.x).toVar(), t = at.y.add(0.5).sub(base.y).toVar(); base.assign(base.sub(0.5).div(size));
  const ax = (k: N): N => [[float(3).sub(k.mul(2)), float(2).sub(k).div(float(3).sub(k.mul(2))).sub(1)], [k.mul(2).add(1), k.div(k.mul(2).add(1)).add(1)]]; let sum: N = float(0); for (const [wv, ov] of ax(t)) for (const [wu, ou] of ax(s)) sum = sum.add(wu.mul(wv).mul(texture(depthTexture, base.add(vec2(ou, ov).div(size))).compare(shadowCoord.z))); return sum.div(16);
});

/** Above this height in metres the nearest map stays where it is: from there the next one is fine enough, and in flight it would be redrawn several times a second. */ const HIGH = 30;
/** Cells farther away than this use their simplified version in the second shadow map, whose texels are 10 cm wide, and in the contact pass. Over the 20 fixed views this changes at most 0.2% of the pixels. */ const MID = 25;
/** Depth covered by a shadow map in metres. Stored in 16 bits, so one step is under 3 cm. */ const DEPTH = 1800;
class Lamp extends THREE.Object3D { target = new THREE.Object3D(); castShadow = true; shadow!: THREE.DirectionalLightShadow; color = new THREE.Color(1, 1, 1); intensity = 1; }
/** Nested square shadow maps around the camera. Each is redrawn only after the camera has moved far enough or the scene has changed. */
class CascadeShadow extends THREE.ShadowBaseNode {
  lamps: Lamp[] = []; nodes: N[] = []; centers: N[] = []; last: THREE.Vector3[] = []; right = uniform(new THREE.Vector3(1, 0, 0)).setGroup(renderGroup); up = uniform(new THREE.Vector3(0, 1, 0)).setGroup(renderGroup); redraws = 0;
  constructor(light: THREE.DirectionalLight, private scene: THREE.Scene, private sets: Cascade[], simple: (f: () => void, beyond?: number) => void) {
    super(light);
    for (const c of sets) { const l = new Lamp(), s = new THREE.DirectionalLight().shadow; l.shadow = s; s.mapSize.set(c.size, c.size); const k = s.camera; k.left = k.bottom = -c.range; k.right = k.top = c.range; k.near = 1; k.far = DEPTH; const texel = (2 * c.range) / c.size; s.normalBias = texel * 2.2 + 0.01; s.bias = -(texel * 0.9 + 0.02) / (DEPTH - 1); s.autoUpdate = false; (s as N).filterNode = c === sets[0] && sets.length > 1 ? crispShadow : softShadow; scene.add(l, l.target); const node = shadowNode(l as N, s as N), make = node.setupRenderTarget.bind(node); node.setupRenderTarget = (...a: N[]) => { const t = make(...a); t.depthTexture.type = THREE.UnsignedShortType; return t; }; const draw = node.renderShadow.bind(node); node.renderShadow = (f: N) => { const g = scene.children.filter(o => o.name === 'gate' && o.visible)[1]; if (g) g.visible = false; culler.show(c.step ? 'cast' : 'all'); try { if (c === sets[0]) draw(f); else simple(() => draw(f), c.step ? MID : undefined); } finally { if (g) g.visible = true; culler.show('seen'); if (!c.step) node.getShadowMaterial().dispose(); } }; /* the map of the whole area is drawn once, so its per-object records are let go */ this.lamps.push(l); this.nodes.push(node); this.centers.push(uniform(new THREE.Vector3(1e6, 0, 0)).setGroup(renderGroup)); this.last.push(new THREE.Vector3(1e9, 0, 0)); }
  }
  setup(builder: N): N {
    const last = this.sets.length - 1; return Fn(() => {
      (this as N).setupShadowPosition(builder); const lit = float(1).toVar(), left = float(1).toVar();
      // The tightest map that covers the point wins; a narrow band blends into the next one.
      this.sets.forEach((c, i) => { const d = positionWorld.sub(this.centers[i]), far = max(abs(dot(d, this.right)), abs(dot(d, this.up))), w = smoothstep(c.range * 0.97, c.range * (i === last ? 0.9 : 0.86), far).mul(left).toVar(); If(w.greaterThan(0.001), () => { lit.subAssign(float(1).sub(this.nodes[i]).mul(w)); left.subAssign(w); }); });
      return lit;
    })();
  }
  aim(dir: THREE.Vector3) { const r = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), dir).normalize(); this.right.value.copy(r); this.up.value.crossVectors(dir, r).normalize(); culler.light(this.right.value, this.up.value, Math.max(...this.sets.map(c => (c.step ? c.range : 0)))); this.reset(); }
  /** Redraws the moving maps if what they show has changed: farther away they hold the simplified version, which is always there. */
  touch(b: THREE.Box3) { this.sets.forEach((c, i) => { if (c.step && b.distanceToPoint(this.last[i]) < (this.sets.length > 1 ? MID : c.range * 1.5)) this.last[i].set(1e9, 0, 0); }); }
  reset() { this.last.forEach(l => l.set(1e9, 0, 0)); }
  follow(p: THREE.Vector3, dir: THREE.Vector3) {
    for (let i = 0; i < this.sets.length; i++) {
      const c = this.sets[i], whole = c.step === 0; const at = whole ? new THREE.Vector3() : p; if (this.last[i].distanceTo(at) <= (whole ? 0 : c.step)) continue; if (i === 0 && p.y > HIGH && this.sets.length > 1 && this.last[0].x < 1e8) continue; this.last[i].copy(at);
      // Snap to whole texels so edges stay still when the map moves.
      const r = this.right.value as THREE.Vector3, u = this.up.value as THREE.Vector3, q = (2 * c.range) / c.size, a = Math.round(at.dot(r) / q) * q, b = Math.round(at.dot(u) / q) * q, k = new THREE.Vector3().addScaledVector(r, a).addScaledVector(u, b).addScaledVector(dir, at.dot(dir));
      const l = this.lamps[i]; l.target.position.copy(k); l.position.copy(k).addScaledVector(dir, DEPTH / 2); l.updateMatrixWorld(); l.target.updateMatrixWorld(); this.centers[i].value.copy(k); l.shadow.needsUpdate = true; this.redraws++; if (!whole && i === 0 && this.last[1] && this.last[1].x < 1e8) break; // at most one moving map per frame
    }
  }
}

/** The city beyond the model, seen from the air: roofs and trees fading into the haze, with seven faint, ragged rows of blocks that fade out as the visitor climbs, where the wooded ridge at the edge of the model takes over. Invented, apart from the group of taller buildings at Rosslyn, 2.8 km to the west-southwest. */
const distantCity = Fn(([d, sky]: N) => {
  const full = preset().detail, near = full ? AIR : 0.85 /* Lite draws less ground, under a thicker veil */, flat = d.xz.length(), slope = d.y.div(flat), high = cameraPosition.y, az = atan(d.x, d.z.negate()).toVar(), haze = hazeColor(d).toVar(), c = vec3(sky).toVar(), light = shared.skyFill.mul(0.75).add(shared.sun.mul(0.42)), cells = (x: N, k: number): N => sin(floor(x).mul(12.9898).add(k)).mul(43758.5453).fract();
  If(slope.lessThan(-0.002), () => { const far = high.div(slope.negate()).min(30000), n = mx_noise_float(vec2(az.mul(70), slope.mul(190))).add(mx_noise_float(vec2(az.mul(210), slope.mul(520))).mul(0.5)); c.assign(mix(mix(vec3(0.09, 0.12, 0.07), vec3(0.27, 0.25, 0.22), n.add(0.35).clamp(0, 1)).mul(light), haze, float(1).sub(exp(far.sub(full ? 1390 : 690).max(0).div(-620)).mul(1 - near)))); });
  for (const [away, wide, tall, veil, k] of [[5200, 90, 44, 0.93, 3.1], [3900, 74, 42, 0.91, 9.2], [2900, 62, 40, 0.87, 7.7], [2250, 54, 36, 0.82, 2.9], [1800, 46, 34, 0.76, 1.3], [1500, 40, 32, 0.68, 6.1], [1280, 36, 30, 0.5, 4.4]]) {
    const u = az.mul(away / wide).add(k * 7.3), pick = cells(u, k), up = high.add(slope.mul(away).mul(cells(u, k + 1).mul(0.24).add(0.88))), towers = away === 2900 ? smoothstep(0.13, 0.11, abs(az.add(2.11))).mul(cells(u.mul(1.6), 5.5).mul(62)) : float(0), top = pick.mul(pick).mul(tall - 9).add(9).add(towers), soft = away * 0.0005, tone = mix(vec3(0.2, 0.13, 0.105), vec3(0.36, 0.335, 0.3), cells(u, k + 2).mul(1.5).clamp(0, 1)).mul(cells(u, k + 4).mul(0.4).add(0.65)).mul(light);
    c.assign(mix(c, mix(tone.mul(smoothstep(top.sub(2.5), top.sub(1), up).mul(0.35).add(0.85)), haze, Math.max(veil, full ? 0 : 0.88)), smoothstep(top.add(soft), top.sub(soft), up).mul(smoothstep(-soft, soft, up)).mul(step(0.22, cells(u, k + 6))).mul(smoothstep(70, 25, high))));
  }
  return c;
});

/** Makes a pass wait until an earlier one has finished. Passes otherwise overlap on the graphics chip: the corners of one are worked out while the pixels of the last, or of the last picture, are still being filled, and the driver then holds corner lists for both, about 400 MB more. The triangle has no size and draws nothing, but its corners read a picture that the earlier pass writes, so they cannot start before it is done. */
function gate(reads: N[]): THREE.Mesh { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3)); const m = new THREE.MeshBasicNodeMaterial(); m.name = 'gate'; m.positionNode = vec3(0, reads.reduce((a: N, t: N) => a.add(textureLoad(t, ivec2(0, 0)).x), float(0)).mul(1e-4).sub(1e5), 0); const q = new THREE.Mesh(g, m); q.name = 'gate'; q.castShadow = true; q.frustumCulled = q.visible = false; q.matrixAutoUpdate = false; return q; }

/** Materials of the ground in the simplified files. */ const GROUND = /^(asphalt|sidewalk|grass|soil|curb|paint|brick-paver|concrete)/;
export class Environment {
  sun = new THREE.DirectionalLight(); dir = new THREE.Vector3(); shadows: CascadeShadow; private q = LIGHT.midday; private dirty = true; private first = true; private at = 0; private seen = new WeakSet<THREE.Object3D>(); /** see-through things, left out of the height map */ private clear: THREE.Object3D[] = []; private contact = preset().detail ? new Contact() : null;
  private u = { zenith: uniform(new THREE.Color()), horizon: uniform(new THREE.Color()), glow: uniform(new THREE.Color()), ground: uniform(new THREE.Color()), lit: uniform(new THREE.Color()), dark: uniform(new THREE.Color()), calm: uniform(0.5), golden: uniform(0) };
  private pmrem?: THREE.PMREMGenerator; private envTarget: N = null; private skyQuad: THREE.QuadMesh; private dome = new THREE.Scene(); private heightPass: () => void;
  /** Runs something with the simplified version of every cell in view. Set by main.ts. */ simple = (f: () => void, _beyond?: number) => f();
  constructor(private scene: THREE.Scene, private renderer: THREE.WebGPURenderer) {
    const P = preset(); scene.add(this.sun, this.sun.target); this.sun.castShadow = true; this.shadows = new CascadeShadow(this.sun, scene, P.cascades, (f, b) => this.simple(f, b)); (this.sun.shadow as N).shadowNode = this.shadows; this.sun.shadow.autoUpdate = false;
    (renderer as N).library.addToneMapping(film, THREE.CustomToneMapping); renderer.toneMapping = THREE.CustomToneMapping;
    const m = new THREE.NodeMaterial(); m.fragmentNode = this.paintSky(); this.skyQuad = new THREE.QuadMesh(m);
    const dm = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, fog: false }); dm.colorNode = Fn(() => { const d = normalize(positionWorld), s = min3(skyColor(vec3(d.x, max(d.y, 0), d.z)), 1.6), g = dot(s, vec3(0.2126, 0.7152, 0.0722)); return vec4(mix(this.u.ground, mix(s, vec3(g), this.u.calm), smoothstep(-0.06, 0.04, d.y)), 1); })(); this.dome.add(new THREE.Mesh(new THREE.SphereGeometry(10, 48, 32), dm));
    const d = normalWorldGeometry; scene.backgroundNode = Fn(() => { const s = skyColor(d), sunSpot = smoothstep(0.99988, 0.99996, dot(normalize(d), shared.sunDir)).mul(30), c = mix(s, hazeColor(d), smoothstep(0.025, -0.01, d.y)).toVar(); If(d.y.lessThan(0.05), () => { c.assign(distantCity(normalize(d), c)); }); return vec4(c.add(shared.sun.mul(sunSpot)).mul(interleavedGradientNoise(screenCoordinate.xy).sub(0.5).mul(0.018).add(1)), 1); })() as N;
    const ray = positionWorld.sub(cameraPosition), far = ray.length(), thick = float(1).sub(exp(far.mul(shared.hazeDensity).negate())), edge = smoothstep(P.detail ? 850 : 520, P.detail ? 1390 : 690, far).mul(P.detail ? AIR : 0.85).add(P.detail ? smoothstep(1390, 1800, far).mul(0.26) : 0); scene.fogNode = vec4(mix(output.rgb, hazeColor(ray.div(far)), max(thick, edge)), output.a) as N; void positionView;
    this.heightPass = this.makeHeights();
  }
  /** Gradient sky with forward-scattered glow near the sun and scattered fair-weather clouds. */
  private paintSky(): N {
    const U = this.u; return Fn(() => {
      const a = uv().x.mul(Math.PI * 2), y = pow(uv().y, 2).mul(1.05).sub(0.05).toVar(), r = sqrt(max(float(1).sub(y.mul(y)), 0)), d = vec3(sin(a).mul(r), y, cos(a).mul(r)).toVar(), h = max(y, 0), mu = dot(d, shared.sunDir).toVar();
      // Air mass grows quickly toward the horizon, which whitens the blue.
      const air = exp(h.mul(-5.5)).mul(0.62).add(exp(h.mul(-1.7)).mul(0.38)), col = mix(U.zenith, U.horizon, air).mul(mu.mul(mu).mul(0.16).add(0.92)).toVar(); const away = smoothstep(0.3, -0.9, mu).mul(U.golden); col.assign(mix(col, col.mul(vec3(1.02, 0.95, 0.98)), away));
      const near = max(mu, 0); col.addAssign(U.glow.mul(pow(near, 6).mul(0.12).add(pow(near, 40).mul(0.35)).add(pow(near, 600).mul(1.5))).mul(mix(0.55, 1, air)));
      // High thin streaks, then fair-weather cumulus: a short march through a cloud layer with a flat base, lit by a second march toward the sun.
      const q = d.xz.div(h.add(0.12)).add(vec2(3.1, 7.7)), wisps = smoothstep(0.05, 0.8, mx_fractal_noise_float(q.mul(vec2(0.5, 1.3)), 5, 2.2, 0.55, 1)).mul(0.16); col.assign(mix(col, U.lit.mul(0.95), wisps.mul(smoothstep(0.03, 0.25, h))));
      const BASE = 1.25, TOP = 2.25, form = (p: N, fine: boolean): N => { const up = p.y.sub(BASE).div(TOP - BASE), n = mx_fractal_noise_float(p.mul(vec3(0.62, 0.8, 0.62)).add(vec3(11.7, 0, 4.1)), fine ? 5 : 3, 2.15, 0.52, 1).add(mx_noise_float(p.xz.mul(0.16).add(3.3)).mul(0.5)); return n.sub(up.mul(0.5).add(0.3)).mul(smoothstep(0, 0.16, up)).mul(3.2).clamp(0, 1); };
      If(h.greaterThan(0.07), () => {
        const t0 = float(BASE).div(h), dt = float(TOP - BASE).div(h).div(MARCH).toVar(), t = t0.add(dt.mul(interleavedGradientNoise(screenCoordinate.xy).mul(0.5))).toVar(), clear = float(1).toVar(), under = mx_fractal_noise_float(vec3(d.xz.mul(t0).mul(1.7), 3), 4, 2.2, 0.55, 1).mul(0.55).add(0.95).clamp(0.6, 1.5).toVar(), sum = vec3(0).toVar();
        Loop(MARCH, () => {
          If(clear.lessThan(0.02), () => { Break(); }); const p = d.mul(t), dens = form(p, true).toVar();
          If(dens.greaterThan(0.004), () => {
            const deep = form(p.add(shared.sunDir.mul(0.09)), false).mul(0.09).add(form(p.add(shared.sunDir.mul(0.26)), false).mul(0.2)), up = p.y.sub(BASE).div(TOP - BASE), lit = exp(deep.mul(-11)).mul(0.75).add(exp(deep.mul(-3)).mul(0.3)).add(pow(near, 10).mul(0.3)), step = float(1).sub(exp(dens.mul(dt.min(0.25)).mul(-14)));
            sum.addAssign(mix(U.dark.mul(up.mul(0.7).add(0.85)).mul(under), U.lit, clamp(lit, 0, 1)).mul(step).mul(clear)); clear.mulAssign(float(1).sub(step)); }); t.addAssign(dt);
        });
        const far = smoothstep(0.07, 0.24, h); col.assign(mix(col, sum.add(col.mul(clear)), far));
      });
      return vec4(col, 1);
    })();
  }
  /** Draws the scene from above into a height map, then blurs it. Used for sky visibility, wall dirt and window reflections. */
  private makeHeights() {
    const S = preset().heights, mk = (depth = false) => new THREE.RenderTarget(S, S, { type: THREE.HalfFloatType, format: depth ? THREE.RedFormat : THREE.RGBAFormat, depthBuffer: depth, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }), top = mk(true), bare = mk(true), tmp = mk(); const cam = new THREE.OrthographicCamera(-HEIGHT_RANGE, HEIGHT_RANGE, HEIGHT_RANGE, -HEIGHT_RANGE, 1, 400); cam.position.set(0, 250, 0); cam.up.set(0, 0, -1); cam.lookAt(0, 0, 0); cam.updateMatrixWorld();
    const mat = new THREE.NodeMaterial(); mat.fragmentNode = vec4(positionWorld.y, 0, 0, 1); mat.side = THREE.DoubleSide; mat.fog = false; mat.blending = THREE.NoBlending; const px = (HEIGHT_RANGE * 2) / S;
    // Render target rows run north to south, matching uv = xz / range + 0.5.
    const blur = (axis: THREE.Vector2, src: (o: N) => N) => { const m = new THREE.NodeMaterial(); m.fragmentNode = Fn(() => { let a: N = vec4(0), wa = 0, wb = 0; let s: N = float(0), l: N = float(0), g: N = float(0); for (let i = -7; i <= 7; i++) { const k = i * 2.2, ga = Math.exp(-((k / 2.6) ** 2) / 2), gb = Math.exp(-((k / 8) ** 2) / 2), v = src(vec2(axis.x, axis.y).mul((k / px) / S)); s = s.add(v.x.mul(ga)); l = l.add(v.y.mul(gb)); g = g.add(v.z.mul(ga)); wa += ga; wb += gb; } void a; return vec4(s.div(wa), l.div(wb), g.div(wa), src(vec2(0)).w); })(); return new THREE.QuadMesh(m); };
    const h = blur(new THREE.Vector2(1, 0), o => { const t = texture(top.texture, uv().add(o)).r, b = texture(bare.texture, uv().add(o)).r; return vec4(t, t, b, t); }), v = blur(new THREE.Vector2(0, 1), o => texture(tmp.texture, uv().add(o)));
    return () => {
      const r = this.renderer, s = this.scene, bg = s.backgroundNode, old = r.getRenderTarget(), fog = s.fogNode, cc = new THREE.Color(); r.getClearColor(cc as N); const ca = r.getClearAlpha(); s.backgroundNode = null; s.fogNode = null; s.overrideMaterial = mat; for (const o of this.clear) o.visible = false; r.setClearColor(0x000000, 1); r.setRenderTarget(top); r.render(s, cam); const hid: THREE.Object3D[] = []; const hide = (o: THREE.Object3D) => { if (o.visible) { o.visible = false; hid.push(o); } }; for (const o of s.children) if (o.name.startsWith('far/')) o.traverse(q => { const m = q as THREE.Mesh; if (m.isMesh && !GROUND.test((m.material as THREE.Material).name)) hide(m); }); else if (!/ground/.test(o.name)) hide(o); r.setRenderTarget(bare); r.render(s, cam); for (const o of hid) o.visible = true; for (const o of this.clear) o.visible = true; s.overrideMaterial = null; s.backgroundNode = bg; s.fogNode = fog;
      r.setRenderTarget(tmp); h.render(r); r.setRenderTarget(shared.heights); v.render(r); r.setRenderTarget(old); r.setClearColor(cc, ca); for (const t of [top, bare, tmp, mat]) t.dispose(); // recreated if more geometry arrives
    };
  }
  set(light: Light) {
    const q = (this.q = LIGHT[light]), a = THREE.MathUtils.degToRad(q.az), e = THREE.MathUtils.degToRad(q.el), c = (t: { value: N }, v: number[], k = 1) => t.value.setRGB(v[0] * k, v[1] * k, v[2] * k); this.dir.set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)); shared.sunDir.value.copy(this.dir);
    const U = this.u; c(U.zenith, q.zenith); c(U.horizon, q.horizon); c(U.glow, q.glow); c(U.ground, q.ground); c(U.lit, q.cloudLit); c(U.dark, q.cloudDark); U.calm.value = q.calm; U.golden.value = light === 'golden' ? 1 : 0;
    c(shared.sun, q.sun); c(shared.bounce, q.ground); shared.hazeDensity.value = q.density; shared.lamp.value = q.lamp; shared.indoor.value = q.indoor; const sky = q.zenith.map((z, i) => z * 0.55 + q.horizon[i] * 0.45); c(shared.ambient, sky, 1.15);
    this.sun.color.setRGB(q.sun[0], q.sun[1], q.sun[2]); this.sun.intensity = Math.PI; this.renderer.toneMappingExposure = q.exposure; finish.grade.value.set(q.grade[0], q.grade[1], q.grade[2]); finish.sat.value = q.sat; const grey = (sky[0] + sky[1] + sky[2]) / 3; c(shared.skyFill, sky.map(v => v + (grey - v) * q.calm), q.fill); shared.lean.value = light === 'golden' ? 0.35 : 0.15;
    this.sun.position.copy(this.dir); this.sun.updateMatrixWorld(); this.shadows.aim(this.dir); this.bakeSky();
  }
  private bakeSky() { const r = this.renderer, old = r.getRenderTarget(); r.setRenderTarget(shared.sky); this.skyQuad.render(r); r.setRenderTarget(old); this.pmrem ??= new THREE.PMREMGenerator(r); this.envTarget = this.pmrem.fromScene(this.dome, 0, 0.1, 50, { renderTarget: this.envTarget } as N); this.scene.environment = this.envTarget.texture; this.scene.environmentIntensity = this.q.fill; }
  /** Call when geometry arrives, so static shadows and the height map are redrawn. */
  invalidate() { this.prepare(this.scene); this.dirty = true; this.at = performance.now(); }
  /** Sets up window glass. Runs on a file before it joins the scene, while its buffers can still be read. */
  prepare(root: THREE.Object3D) { root.traverse(o => { const m = o as THREE.Mesh; if (!m.isMesh || this.seen.has(m)) return; this.seen.add(m); const n = (m.material as THREE.Material)?.name ?? ''; if (n === 'leaves' || n === 'metal-dark') this.contact?.skip.push(m); /* thin rails would leave streaks of shade on whatever lies behind them */ if (n === 'glass-clear' || n === 'water-falls') { this.contact?.skip.push(m); this.clear.push(m); } if (!/^glass/.test(n)) return; m.castShadow = n !== 'glass-clear'; preparePanes(m); }); }
  /** Full detail comes and goes: redraws the nearby shadows, and forgets parts that go. */
  changed(b: THREE.Box3) { this.shadows.touch(b); }
  forget(l: THREE.Object3D[]) { const out = new Set(l), keep = (o: THREE.Object3D) => !out.has(o); this.clear = this.clear.filter(keep); if (this.contact) this.contact.skip = this.contact.skip.filter(keep); }
  /** Gates: the contact pass waits for the last picture, everything after it waits for the contact pass, and the main pass also waits for the shadow maps. */
  private gates: THREE.Mesh[] = [];
  private open() {
    const r = this.renderer as N; if (!this.contact || !r.backend.isWebGPUBackend) return; if (!this.gates.length) { const t = r._getFrameBufferTarget(); if (!t) return; this.gates = [gate([t.texture]), gate([contact.texture])]; this.scene.add(...this.gates); }
    const maps = this.shadows.nodes.map(n => n.shadowMap?.depthTexture); if (this.gates.length < 3 && maps.every(Boolean)) { const g = gate(maps); this.gates.push(g); this.scene.add(g); }
  }
  /** True while new geometry waits to be drawn into the shadow and height maps. */
  get busy() { return this.dirty; }
  update(cam: THREE.Camera) { if (this.dirty && (this.first || performance.now() - this.at > 150)) { this.dirty = this.first = false; culler.show('all'); this.simple(() => this.heightPass()); this.shadows.reset(); } this.shadows.follow(cam.position, this.dir); culler.show('near'); this.open(); const [a, b, c] = this.gates; if (a) { a.visible = true; b.visible = false; } if (c) c.visible = false; if (this.contact) this.simple(() => this.contact!.render(this.renderer, this.scene, cam as THREE.PerspectiveCamera), MID); if (a) { a.visible = false; b.visible = true; } if (c) c.visible = true; }
}
/** Share of haze over the farthest built ground, 1.39 km away. distantCity starts from the same share, so the join does not show. */ const AIR = 0.46;
const min3 = (v: N, m: number): N => v.min(vec3(m));

/** Final white balance and colour strength for the current light. */
const finish = { grade: uniform(new THREE.Vector3(1, 1, 1)), sat: uniform(1.16) };
/** AgX with contrast restored on brightness alone, so strong colours are not pushed further, and with leaf greens and brick reds held back as film does. */
const film = Fn(([color, exposure]: N) => {
  const c = (agxToneMapping as N)(color, exposure).toVar(), g = max(dot(c, vec3(0.2126, 0.7152, 0.0722)), 1e-5).toVar(); c.mulAssign(pow(g, 0.5).mul(1.28)); g.assign(dot(c, vec3(0.2126, 0.7152, 0.0722)));
  const green = clamp(c.g.sub(max(c.r, c.b)).div(c.g.add(0.01)).mul(2), 0, 1), red = clamp(c.r.sub(max(c.g, c.b)).div(c.r.add(0.01)).mul(1.4), 0, 1); return clamp(finish.grade.mul(mix(vec3(g), c, finish.sat.sub(green.mul(0.17)).sub(red.mul(0.16)))), 0, 1);
}) as N;
