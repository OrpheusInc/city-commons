// Small-scale contact shade for High: window reveals, cornices, curbs, the ground under cars.
// A half-size normal and depth pass, a 12-tap occlusion pass and a 4 x 4 blur run before the main pass. Materials read the
// result through `contact` and apply it to skylight only, so sunlit surfaces stay clean and the main pass keeps its antialiasing.
import * as THREE from 'three/webgpu'; import * as TSL from 'three/tsl'; import { contact } from './materials.ts';
type N = any; const { Fn, If, Loop, abs, clamp, cos, dot, float, floor, max, mix, modelViewMatrix, normalView, positionLocal, screenCoordinate, sin, smoothstep, texture, uniform, uv, vec2, vec3, vec4 } = TSL as N;
const RADIUS = 1.6, TAPS = 12, REACH = 160;
export class Contact {
  private geo = new THREE.RenderTarget(8, 8, { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); private raw = new THREE.RenderTarget(8, 8, { type: THREE.UnsignedByteType, format: THREE.RedFormat, depthBuffer: false });
  private mat = new THREE.NodeMaterial(); private ao: THREE.QuadMesh; private blur: THREE.QuadMesh; private proj = uniform(new THREE.Vector2()); private size = uniform(new THREE.Vector2()); private v = new THREE.Vector2(); private clear = new THREE.Color(); /** The view cut off at REACH metres, where this shade has faded out. */ private near = new THREE.PerspectiveCamera();
  /** Objects left out of the pass, such as leaves. */ skip: THREE.Object3D[] = [];
  constructor() {
    // Only faces turned to the viewer, as in the main pass, and only the depth of the position: both halve what the graphics chip keeps of every corner in this pass. See-through and two-sided things are in `skip`.
    this.mat.fragmentNode = vec4(normalView, modelViewMatrix.mul(vec4(positionLocal, 1)).z.negate().toVarying()); this.mat.fog = false; this.mat.blending = THREE.NoBlending;
    const at = (q: N): N => texture(this.geo.texture, q).level(0), view = (q: N, z: N): N => vec3(q.x.mul(2).sub(1).mul(this.proj.x).mul(z), float(1).sub(q.y.mul(2)).mul(this.proj.y).mul(z), z.negate());
    const a = new THREE.NodeMaterial(); a.fragmentNode = Fn(() => {
      const q = uv(), g = at(q).toVar(), z = g.w, out = float(1).toVar();
      If(z.greaterThan(0.05).and(z.lessThan(REACH)), () => {
        const p = view(q, z).toVar(), n = g.xyz.normalize().toVar(), c = floor(screenCoordinate.xy).mod(4), turn = c.x.add(c.y.mul(4)).mul(0.618034).fract().toVar(), reach = clamp(float(RADIUS * 0.5).div(z.mul(this.proj.y)), 0, 0.16), sum = float(0).toVar();
        Loop(TAPS, ({ i }: N) => { const k = float(i).add(turn).add(0.3).div(TAPS), ang = float(i).mul(2.39996).add(turn.mul(6.2832)), o = vec2(cos(ang), sin(ang)).mul(k.mul(reach)).mul(vec2(this.proj.y.div(this.proj.x), 1)), s = q.add(o), w = at(s).w; const d = view(s, w).sub(p), dd = dot(d, d); sum.addAssign(max(dot(d, n).sub(z.mul(0.0025).add(0.012)), 0).div(dd.add(0.0009).sqrt()).mul(smoothstep(RADIUS * RADIUS, 0, dd)).mul(w.greaterThan(0.05).select(1, 0))); });
        out.assign(mix(clamp(float(1).sub(sum.mul(2.3 / TAPS)), 0.35, 1), 1, smoothstep(100, REACH, z)));
      }); return vec4(out, 0, 0, 1);
    })(); this.ao = new THREE.QuadMesh(a);
    const b = new THREE.NodeMaterial(); b.fragmentNode = Fn(() => { const q = uv(), z = at(q).w, sum = float(0).toVar(), ws = float(1e-4).toVar(); for (let y = -2; y < 2; y++) for (let x = -2; x < 2; x++) { const s = q.add(vec2(x + 0.5, y + 0.5).div(this.size).mul(1)), w = float(1).sub(clamp(abs(at(s).w.sub(z)).div(z.mul(0.02).add(0.05)), 0, 1)); sum.addAssign(texture(this.raw.texture, s).level(0).r.mul(w)); ws.addAssign(w); } return vec4(ws.greaterThan(0.01).select(sum.div(ws), 1), 0, 0, 1); })(); this.blur = new THREE.QuadMesh(b);
  }
  render(r: THREE.WebGPURenderer, scene: THREE.Scene, cam: THREE.PerspectiveCamera) {
    r.getDrawingBufferSize(this.v); const w = Math.ceil(this.v.x / 2), h = Math.ceil(this.v.y / 2); if (this.geo.width !== w || this.geo.height !== h) { this.geo.setSize(w, h); this.raw.setSize(w, h); contact.setSize(w, h); this.size.value.set(w, h); } const e = cam.projectionMatrix.elements; this.proj.value.set(1 / e[0], 1 / e[5]);
    const n = this.near; n.fov = cam.fov; n.aspect = cam.aspect; n.near = cam.near; n.far = REACH; n.updateProjectionMatrix(); n.matrixWorld.copy(cam.matrixWorld); n.matrixWorldInverse.copy(cam.matrixWorldInverse); n.matrixAutoUpdate = n.matrixWorldAutoUpdate = false;
    const old = r.getRenderTarget(), bg = scene.backgroundNode, fog = scene.fogNode, alpha = r.getClearAlpha(); r.getClearColor(this.clear as N); scene.backgroundNode = null; scene.fogNode = null; scene.overrideMaterial = this.mat; for (const o of this.skip) o.visible = false; r.setClearColor(0x000000, 0); r.setRenderTarget(this.geo); r.render(scene, n);
    for (const o of this.skip) o.visible = true; scene.overrideMaterial = null; scene.backgroundNode = bg; scene.fogNode = fog; r.setRenderTarget(this.raw); this.ao.render(r); r.setRenderTarget(contact); this.blur.render(r); r.setRenderTarget(old); r.setClearColor(this.clear, alpha);
  }
}
