// Interface: loading screen, map, place menu, switches, help, credits. The interface agent owns this file and ui.css.
// Everything hangs off one dark strip that runs out from the round map, the way the avenues run out from the circle.
import type { App } from './main.ts'; import { settings } from './settings.ts';

const KEYS: [string[], string][] = [
  [['W', 'A', 'S', 'D'], 'Walk. The arrow keys work too'], [['Mouse'], 'Look around. Click the view first'], [['Shift'], 'Go faster while held'], [['F'], 'Switch between walking and flying'],
  [['E', 'Space'], 'Rise while flying'], [['Q', 'C'], 'Sink while flying'], [['Esc'], 'Free the mouse, or close a panel'], [['M'], 'Enlarge the map'], [['P'], 'Open the place menu'], [['H'], 'Open this help'],
];
const a = (href: string, text: string) => `<a href="${href}" target="_blank" rel="noopener">${text}</a>`;
const CREDITS = `
  <h3>Map and city data</h3>
  <p>City data: ${a('https://opendata.dc.gov/', 'Open Data DC / DC OCTO')}, ${a('https://creativecommons.org/licenses/by/4.0/', 'CC BY 4.0')}. Buildings, streets, sidewalks, street trees and lamps, adapted for this model.</p>
  <p>© ${a('https://www.openstreetmap.org/copyright', 'OpenStreetMap contributors')}, ${a('https://opendatacommons.org/licenses/odbl/1-0/', 'ODbL')}. Paths, crossings, park trees and building details.</p>
  <p>Ground height: ${a('https://www.usgs.gov/3d-elevation-program', 'USGS 3D Elevation Program')}, public domain.</p>
  <h3>Textures</h3>
  <p>${a('https://polyhaven.com/', 'Poly Haven')}, ${a('https://creativecommons.org/publicdomain/zero/1.0/', 'CC0 1.0')}: ${a('https://polyhaven.com/a/asphalt_04', 'Asphalt 04')}, ${a('https://polyhaven.com/a/fine_grained_wood', 'Fine Grained Wood')}.</p>
  <p>${a('https://ambientcg.com/', 'ambientCG')} (Lennart Demes), ${a('https://creativecommons.org/publicdomain/zero/1.0/', 'CC0 1.0')}: ${a('https://ambientcg.com/view?id=Grass004', 'Grass 004')}, ${a('https://ambientcg.com/view?id=Ground048', 'Ground 048')}, ${a('https://ambientcg.com/view?id=Concrete042A', 'Concrete 042A')}, ${a('https://ambientcg.com/view?id=Plaster001', 'Plaster 001')}.</p>
  <p>Brick, stone, slate and the other textures were generated for this project.</p>
  <h3>Software</h3>
  <p>${a('https://threejs.org/', 'three.js')}, MIT License.</p>`;
const MAP_ICON = '<svg viewBox="0 0 16 16" aria-hidden="true"><path class="grow" d="M9.5 2H14v4.5M14 2 9 7M6.5 14H2V9.5M2 14l5-5"/><path class="shrink" d="M13.5 7H9V2.5M9 7l5-5M2.5 9H7v4.5M7 9l-5 5"/></svg>';
const pair = (group: string, label: string, options: [string, string][]) => `<div class="pair" role="group" aria-label="${label}">${options.map(([v, t]) => `<button type="button" data-set="${group}" data-value="${v}">${t}</button>`).join('')}</div>`;
const remember = { get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private window: the hint simply shows again */ } } };

export function createUI(app: App, root: HTMLElement) {
  if (!settings.ui) { root.textContent = ''; return { progress(_f: number, _label: string) {}, ready() {}, update() {} }; }
  const loading = root.querySelector<HTMLElement>('.loading')!; const spokes = [...loading.querySelectorAll('.spokes path')], state = loading.querySelector('.loading-state')!, bar = loading.querySelector<HTMLElement>('.loading-bar')!; let shown = 0, started = false;
  const progress = (f: number, label: string) => { if (started) return; shown = Math.max(shown, Math.min(1, f)); const pc = Math.round(shown * 100); state.textContent = label; bar.setAttribute('aria-valuenow', String(pc)); (bar.firstElementChild as HTMLElement).style.transform = `scaleX(${shown})`; spokes.forEach((s, i) => s.classList.toggle('on', (i + 0.5) / spokes.length <= shown)); };

  const ready = () => {
    started = true; loading.classList.add('done'); loading.setAttribute('aria-hidden', 'true'); setTimeout(() => loading.remove(), 700);
    const places = app.manifest.landmarks, box = document.createElement('div'); box.className = 'chrome'; box.innerHTML = `
      <div class="map"><button type="button" class="map-face" aria-label="Map. Click a spot to jump there. With the keyboard, move the cross with the arrow keys and press Enter."><span class="map-drawing"></span><span class="you"><i></i></span><svg class="map-pins" aria-hidden="true"></svg><span class="here"></span><span class="cross"></span></button><span class="north" aria-hidden="true">N</span><button type="button" class="map-size" aria-expanded="false" aria-label="Enlarge map" title="Enlarge map (M)">${MAP_ICON}</button></div>
      <div class="strip" role="toolbar" aria-label="View controls">
        <div class="drop drop-places"><button type="button" data-panel="places" aria-expanded="false" aria-controls="panel-places" title="Places (P)">Places</button><section class="panel" id="panel-places" aria-label="Places" hidden><ol>${places.map((l, i) => `<li><button type="button" data-place="${l.id}"><b>${i + 1}</b>${l.name}</button></li>`).join('')}</ol></section></div>
        ${pair('mode', 'Movement', [['walk', 'Walk'], ['fly', 'Fly']])}${pair('light', 'Time of day', [['midday', 'Midday'], ['golden', 'Golden hour']])}
        <div class="labelled"><span aria-hidden="true">Quality</span>${pair('quality', 'Quality. Changing it reloads the view', [['high', 'High'], ['lite', 'Lite']])}</div>
        <button type="button" data-act="unstick" title="Move to the nearest open spot">Get unstuck</button>
        <div class="drop"><button type="button" data-panel="help" aria-expanded="false" aria-controls="panel-help" title="Controls help (H)">Help</button><section class="panel panel-help" id="panel-help" aria-label="Controls help" hidden><header><h2>Controls</h2><button type="button" data-close>Close</button></header><dl>${KEYS.map(([k, t]) => `<div><dt>${k.map(q => `<kbd>${q}</kbd>`).join('')}</dt><dd>${t}</dd></div>`).join('')}</dl><p>Click the map to jump anywhere on it.</p></section></div>
        <div class="drop"><button type="button" data-panel="credits" aria-expanded="false" aria-controls="panel-credits">Credits</button><section class="panel panel-credits" id="panel-credits" aria-label="Credits" hidden><header><h2>Credits</h2><button type="button" data-close>Close</button></header>${CREDITS}</section></div>
      </div>
      <div class="notes"><div class="hint" hidden><p>Click the view to look around. <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> to walk, <kbd>F</kbd> to fly, <kbd>Esc</kbd> to free the mouse.</p><button type="button" data-act="hint">Got it</button></div><p class="toast" role="status"></p></div>`;
    root.append(box);
    const $ = <T extends HTMLElement = HTMLElement>(s: string) => box.querySelector<T>(s)!; const map = $('.map'), face = $('.map-face'), sizer = $('.map-size'), you = $('.you'), here = $('.here'), arrow = $('.you i'), cross = $('.cross'), toast = $('.toast'), hint = $('.hint');
    const say = (t: string, ms = 2600) => { toast.textContent = t; toast.classList.add('on'); clearTimeout(timer); timer = setTimeout(() => toast.classList.remove('on'), ms); }; let timer: ReturnType<typeof setTimeout> | undefined;
    const toView = () => app.canvas.focus({ preventScroll: true }); const free = () => { if (document.pointerLockElement) document.exitPointerLock(); };
    const marks = () => { for (const b of box.querySelectorAll<HTMLElement>('[data-set]')) { const now = b.dataset.set === 'mode' ? app.player.mode : b.dataset.set === 'light' ? settings.light : settings.quality; b.setAttribute('aria-pressed', String(now === b.dataset.value)); } };

    const light = (id: string) => { for (const p of box.querySelectorAll<SVGElement>('.m-pin')) p.classList.toggle('on', p.dataset.landmark === id); };
    // One panel, or the large map, is open at a time.
    let openPanel = ''; const show = (name: string, back = false) => {
      const was = openPanel; openPanel = name === was ? '' : name; if (openPanel) { free(); endHint(); }
      for (const b of box.querySelectorAll<HTMLElement>('[data-panel]')) { const on = b.dataset.panel === openPanel; b.setAttribute('aria-expanded', String(on)); document.getElementById('panel-' + b.dataset.panel)!.hidden = !on; }
      if (openPanel !== 'places') light(''); const big = openPanel === 'map'; box.classList.toggle('big-map', big); sizer.setAttribute('aria-expanded', String(big)); sizer.setAttribute('aria-label', big ? 'Shrink map' : 'Enlarge map'); sizer.title = (big ? 'Shrink' : 'Enlarge') + ' map (M)';
      if (!openPanel && back) (was === 'map' ? sizer : $(`[data-panel="${was}"]`)).focus();
    };
    const close = () => { if (openPanel) show(openPanel); };

    // Map. The drawing is in scene metres, so positions are a plain scale and shift.
    let view: { x: number; z: number; w: number } | null = null, area = [-250, -250, 250, 250], cursor: [number, number] | null = null; const entry = app.manifest.files.find(f => f.role === 'map');
    if (entry) void fetch('assets/' + entry.file).then(r => { if (!r.ok) throw new Error('map ' + r.status); return r.text(); }).then(t => { $('.map-drawing').innerHTML = t; const s = $('.map-drawing svg') as unknown as SVGSVGElement, u = Number(s.dataset.units), v = s.viewBox.baseVal; s.setAttribute('aria-hidden', 'true'); const top = $('.map-pins'); top.setAttribute('viewBox', s.getAttribute('viewBox')!); top.append(...s.querySelectorAll('.m-pin')); /* numbers stay readable over the facing cone */ area = s.dataset.area!.split(' ').map(Number); view = { x: v.x / u, z: v.y / u, w: v.width / u }; map.classList.add('drawn'); last.x = NaN; }).catch(e => console.error('the map could not load', e));
    const moveCross = (x: number, z: number) => { cursor = [x, z]; cross.style.transform = `translate(${(((x - view!.x) / view!.w) * 100).toFixed(2)}%, ${(((z - view!.z) / view!.w) * 100).toFixed(2)}%)`; };
    const jump = (x: number, z: number) => { const [x0, z0, x1, z1] = area; app.jump(Math.max(x0 + 2, Math.min(x1 - 2, x)), Math.max(z0 + 2, Math.min(z1 - 2, z))); if (openPanel) close(); toView(); };
    face.addEventListener('click', e => { if (!view) return; if (e.detail === 0) { if (cursor) jump(...cursor); return; } const r = face.getBoundingClientRect(), u = (e.clientX - r.left) / r.width, v = (e.clientY - r.top) / r.height; if (Math.hypot(u - 0.5, v - 0.5) > 0.5) return; jump(view.x + u * view.w, view.z + v * view.w); });
    face.addEventListener('focus', () => { if (view) moveCross(app.player.x, app.player.z); });
    face.addEventListener('keydown', e => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!d || !view || !cursor) return; e.preventDefault(); const s = e.shiftKey ? 30 : 8, [x0, z0, x1, z1] = area; moveCross(Math.max(x0, Math.min(x1, cursor[0] + d[0] * s)), Math.max(z0, Math.min(z1, cursor[1] + d[1] * s))); });

    const place = (id: string) => { const c = SPOTS[id] ?? app.cameras.find(q => q.id === id + '-1'); if (c) app.jump(c.pos[0], c.pos[2], c.look); close(); toView(); };
    const unstick = () => { const p = app.player, [x0, z0, x1, z1] = area; p.x = Math.max(x0 + 2, Math.min(x1 - 2, p.x)); p.z = Math.max(z0 + 2, Math.min(z1 - 2, p.z)); p.pitch = Math.max(-0.3, Math.min(0.3, p.pitch)); if (p.unstick()) say('Moved to the nearest open spot'); else { place(places[0].id); say(`Moved to ${places[0].name}`); } };
    box.addEventListener('click', e => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button'); if (!b || b === face) return; const mouse = e.detail > 0, d = b.dataset; // after a mouse click the keys go straight back to walking; keyboard users keep their place
      if (b === sizer) show('map'); else if (d.panel) show(d.panel); else if ('close' in d) show(openPanel, !mouse); else if (d.place) { place(d.place); return; }
      else if (d.set === 'mode') { if (app.player.mode !== d.value) app.toggleFly(); } else if (d.set === 'light') { if (settings.light !== d.value) app.setLight(d.value as 'midday'); marks(); } else if (d.set === 'quality') { if (settings.quality !== d.value) { say('Reloading the view', 20000); app.setQuality(d.value as 'high'); } }
      else if (d.act === 'unstick') unstick(); else if (d.act === 'hint') { endHint(); toView(); return; }
      if (mouse) toView();
    });
    for (const ev of ['pointerover', 'focusin'] as const) $('#panel-places').addEventListener(ev, e => { const id = (e.target as HTMLElement).closest<HTMLElement>('[data-place]')?.dataset.place; if (id) light(id); });
    app.canvas.addEventListener('pointerdown', close);
    addEventListener('keydown', e => { if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return; if (e.code === 'Escape' && openPanel) { show(openPanel, box.contains(document.activeElement)); } else if (e.code === 'KeyM') show('map'); else if (e.code === 'KeyP') show('places'); else if (e.code === 'KeyH') show('help'); });
    let told = false; document.addEventListener('pointerlockchange', () => { const on = !!document.pointerLockElement; box.classList.toggle('looking', on); if (on && !told) { told = true; if (hint.hidden) say('Press Esc to free the mouse'); } });

    // First visit only. It leaves once the person has moved.
    let from: [number, number] | null = null; const endHint = () => { if (hint.hidden) return; hint.hidden = true; from = null; remember.set('dupont-hint', '1'); }; if (!remember.get('dupont-hint')) { hint.hidden = false; from = [app.player.x, app.player.z]; }

    const last = { x: NaN, z: NaN, yaw: NaN, mode: '' }; let outer = app.completeAt > 0; if (!outer) $('.notes').insertAdjacentHTML('beforeend', '<p class="outer">Adding the outer blocks</p>');
    tick = () => {
      const p = app.player; if (p.mode !== last.mode) { last.mode = p.mode; marks(); }
      if (view && !(Math.abs(p.x - last.x) < 0.25 && Math.abs(p.z - last.z) < 0.25)) { last.x = p.x; last.z = p.z; let u = (p.x - view.x) / view.w - 0.5, v = (p.z - view.z) / view.w - 0.5; const r = Math.hypot(u, v); if (r > 0.47) { u *= 0.47 / r; v *= 0.47 / r; } you.style.transform = here.style.transform = `translate(${(u * 100).toFixed(2)}%, ${(v * 100).toFixed(2)}%)`; }
      if (!(Math.abs(p.yaw - last.yaw) < 0.012)) { last.yaw = p.yaw; arrow.style.transform = `rotate(${(-p.yaw).toFixed(3)}rad)`; }
      if (from && Math.hypot(p.x - from[0], p.z - from[1]) > 4) endHint();
      if (!outer && app.completeAt > 0) { outer = true; $('.outer').remove(); }
    };
    marks(); if (document.activeElement === document.body) toView();
  };
  let tick = () => {}; return { progress, ready, update: () => tick() };
}
/** Where to stand for a landmark when its first fixed camera is a poor introduction. A street tree hides Whittemore House from there. */
const SPOTS: Record<string, { pos: number[]; look: number[] }> = { whittemore: { pos: [98, 0, -128], look: [72, 6, -137] } };
export function showFailure(root: HTMLElement, message: string) { root.innerHTML = '<div class="failure" role="alert"><h1>The 3D view could not start</h1><p></p><p>Try the latest Chrome, Edge or Safari with graphics acceleration turned on, then reload.</p></div>'; root.querySelector('p')!.textContent = message; }
