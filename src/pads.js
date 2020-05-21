// The pad field: 1,750 physical pads that can form a landscape, a timeline or a picture.
// This is the shared brand piece. Any of Sean's sites can import createPads() and
// give it their own formation.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

export const COLS = 50;
export const ROWS = 35;
export const COUNT = COLS * ROWS; // 1,750

export const PALETTE = {
  petrol: '#0b4f57',
  pad: '#075660',
  padHigh: '#1fa39c',
  marigold: '#ffac08',
  gold: '#ffbe1f',
  foam: '#d8f1ea',
};

const C = Object.fromEntries(Object.entries(PALETTE).map(([k, v]) => [k, new THREE.Color(v)]));

export function createPads(canvas, { reduced = false, onPress } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 0.86;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  scene.background = C.petrol.clone();
  scene.fog = new THREE.Fog(C.petrol.clone(), 46, 92);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.3;

  const camera = new THREE.PerspectiveCamera(32, 1, 1, 700);

  const sun = new THREE.DirectionalLight('#ffe9c4', 3.4);
  sun.position.set(-30, 21, -20);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -36, right: 36, top: 36, bottom: -36, near: 1, far: 90 });
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.03;
  scene.add(sun);
  const rim = new THREE.DirectionalLight('#3fd0cf', 0.7);
  rim.position.set(24, 10, 18);
  scene.add(rim);

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(400, 400),
    new THREE.MeshStandardMaterial({ color: C.petrol, roughness: 1, envMapIntensity: 0.2 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -3.6;
  floor.receiveShadow = true;
  scene.add(floor);

  // One rounded pad, drawn 1,750 times. Glow is per pad, so only lit pads feed the bloom.
  const geo = new RoundedBoxGeometry(0.84, 0.9, 0.84, 3, 0.15);
  const glowAttr = new THREE.InstancedBufferAttribute(new Float32Array(COUNT), 1).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aGlow', glowAttr);
  const mat = new THREE.MeshPhysicalMaterial({ roughness: 0.42, clearcoat: 0.6, clearcoatRoughness: 0.32 });
  mat.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aGlow; varying float vGlow;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = aGlow;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vGlow;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vGlow;');
  };
  const mesh = new THREE.InstancedMesh(geo, mat, COUNT);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  for (let i = 0; i < COUNT; i++) mesh.setColorAt(i, C.pad);
  mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
  scene.add(mesh);

  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.55, 0.75, 0.82);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  // Simulation state. p = position, v = velocity, t = target.
  const px = new Float32Array(COUNT), py = new Float32Array(COUNT), pz = new Float32Array(COUNT);
  const vx = new Float32Array(COUNT), vy = new Float32Array(COUNT), vz = new Float32Array(COUNT);
  const tx = new Float32Array(COUNT), ty = new Float32Array(COUNT), tz = new Float32Array(COUNT);
  const lit = new Float32Array(COUNT), tLit = new Float32Array(COUNT);
  const delay = new Float32Array(COUNT);
  const hit = new Float32Array(COUNT);
  const seed = Float32Array.from({ length: COUNT }, () => Math.random());
  const homeX = (i) => (i % COLS) - (COLS - 1) / 2;
  const homeZ = (i) => Math.floor(i / COLS) - (ROWS - 1) / 2;
  for (let i = 0; i < COUNT; i++) {
    px[i] = tx[i] = homeX(i);
    pz[i] = tz[i] = homeZ(i);
    py[i] = reduced ? 0 : -3 - Math.random() * 5;
  }

  let formation = null;
  let wave = 1, waveT = 1;
  let speed = 1, spark = 0, phase = 0, sparkPhase = 0, sheenX = 0;
  const ripples = [];
  const cam = { pos: new THREE.Vector3(0, 13, 34), look: new THREE.Vector3(0, 0, 2), tp: new THREE.Vector3(), tl: new THREE.Vector3(), first: true };
  const view = { x: 0, y: 0, tx: 0, ty: 0, ox: 0, oy: 0, tox: 0, toy: 0 };
  let pointerCell = null;

  // A formation is { place(i) -> {x,y,z,lit}, wave, speed, spark, touch, camera(aspect) -> {pos, look, shift} }
  // wave = height of the swell, speed = how fast it moves, spark = how many idle pads glow, touch = pull of the cursor.
  function setFormation(f, { stagger = 0.5 } = {}) {
    const moved = formation !== f;
    formation = f;
    waveT = f.wave ?? 0;
    for (let i = 0; i < COUNT; i++) {
      const r = f.place(i);
      tx[i] = r.x; ty[i] = r.y; tz[i] = r.z; tLit[i] = r.lit ?? 0;
      delay[i] = reduced || !moved ? 0 : (0.5 + 0.5 * Math.sin(homeX(i) * 0.21 + homeZ(i) * 0.13)) * stagger;
      if (reduced) { px[i] = tx[i]; py[i] = ty[i]; pz[i] = tz[i]; lit[i] = tLit[i]; }
    }
    aim();
    wake();
  }

  function aim() {
    if (!formation) return;
    const c = formation.camera(camera.aspect);
    cam.tp.set(...c.pos); cam.tl.set(...c.look);
    view.tox = c.shift?.[0] ?? 0; view.toy = c.shift?.[1] ?? 0;
    if (cam.first || reduced) { cam.pos.copy(cam.tp); cam.look.copy(cam.tl); view.ox = view.tox; view.oy = view.toy; cam.first = false; }
  }

  function ripple(x, z, power = 1) { if (!reduced) ripples.push({ x, z, t: 0, power }); if (ripples.length > 8) ripples.shift(); wake(); }

  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  function pick(clientX, clientY) {
    const r = canvas.getBoundingClientRect();
    ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    mesh.computeBoundingSphere();
    const direct = ray.intersectObject(mesh, false)[0]?.instanceId;
    if (direct != null) return direct;
    // Landed in the gap between pads: take the nearest one, like a finger would.
    if (!ray.ray.intersectPlane(plane, hitPoint)) return null;
    let best = null, near = 2.2;
    for (let i = 0; i < COUNT; i++) {
      const q = Math.hypot(px[i] - hitPoint.x, pz[i] - hitPoint.z);
      if (q < near) { near = q; best = i; }
    }
    return best;
  }
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hitPoint = new THREE.Vector3();
  function pointer(clientX, clientY) {
    const r = canvas.getBoundingClientRect();
    view.tx = ((clientX - r.left) / r.width) * 2 - 1;
    view.ty = ((clientY - r.top) / r.height) * 2 - 1;
    ndc.set(view.tx, -view.ty);
    ray.setFromCamera(ndc, camera);
    pointerCell = ray.ray.intersectPlane(plane, hitPoint) ? { x: hitPoint.x, z: hitPoint.z } : null;
    wake();
  }
  function press(clientX, clientY) {
    const i = pick(clientX, clientY);
    if (i == null) return false;
    onPress?.(i, { x: px[i], z: pz[i] });
    return true;
  }

  const proj = new THREE.Vector3();
  function project(x, y, z) {
    proj.set(x, y, z).project(camera);
    return { x: (proj.x * 0.5 + 0.5) * canvas.clientWidth, y: (-proj.y * 0.5 + 0.5) * canvas.clientHeight };
  }

  let quality = 1;
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    const dpr = Math.min(devicePixelRatio || 1, 1.75) * quality;
    renderer.setPixelRatio(dpr); renderer.setSize(w, h, false);
    composer.setPixelRatio(dpr); composer.setSize(w, h);
    camera.aspect = w / h;
    aim(); wake();
  }

  const m = new THREE.Matrix4(), col = new THREE.Color();
  const ma = mesh.instanceMatrix.array;
  function step(dt) {
    wave += (waveT - wave) * Math.min(1, dt * 2.5);
    speed += ((formation?.speed ?? 1) - speed) * Math.min(1, dt * 2.5);
    spark += ((formation?.spark ?? 0) - spark) * Math.min(1, dt * 2);
    phase += dt * speed; sparkPhase += dt * 0.022;
    // A slow band of light runs up to the peak of the timeline, then starts again.
    sheenX = formation?.sheen && !reduced ? sheenX + dt * 13 : 0;
    if (sheenX > 75) sheenX = 0;
    const tower = !!formation?.tower;
    const touch = formation?.touch ?? 1;
    for (const r of ripples) r.t += dt;
    while (ripples.length && ripples[0].t > 3) ripples.shift();
    const k = 70, d = 11.5;
    for (let i = 0; i < COUNT; i++) {
      if (delay[i] > 0) { delay[i] -= dt; }
      const go = delay[i] <= 0;
      let y = ty[i];
      if (wave > 0.002) {
        const x = px[i], z = pz[i];
        y += wave * (Math.sin(x * 0.2 + phase * 0.75) * 0.62 + Math.sin(z * 0.27 - phase * 0.55 + x * 0.07) * 0.6 + Math.sin((x + z) * 0.11 + phase * 0.35) * 0.7);
      }
      for (const r of ripples) {
        const dist = Math.hypot(px[i] - r.x, pz[i] - r.z), front = r.t * 15, q = dist - front;
        if (q > -7 && q < 1.5) y += Math.sin(q * 1.15) * Math.exp(-dist * 0.085) * Math.exp(-r.t * 1.1) * 1.5 * r.power;
      }
      if (pointerCell) {
        const dx = px[i] - pointerCell.x, dz = pz[i] - pointerCell.z, e = dx * dx + dz * dz;
        if (e < 18) y += Math.exp(-e * 0.24) * 0.8 * touch;
      }
      hit[i] *= Math.exp(-dt * 3);
      if (reduced) py[i] = y;
      else {
        vy[i] += ((y - py[i]) * k - vy[i] * d) * dt; py[i] += vy[i] * dt;
        if (go) {
          vx[i] += ((tx[i] - px[i]) * 34 - vx[i] * 10.5) * dt; px[i] += vx[i] * dt;
          vz[i] += ((tz[i] - pz[i]) * 34 - vz[i] * 10.5) * dt; pz[i] += vz[i] * dt;
        }
      }
      if (go) lit[i] += (tLit[i] - lit[i]) * (reduced ? 1 : Math.min(1, dt * 6));

      // Raised pads on the timeline are solid to the floor, so they read as towers.
      const tall = tower ? Math.max(0, py[i] + 0.25) : 0;
      m.makeScale(1, 1 + tall / 0.9, 1).setPosition(px[i], py[i] - tall / 2, pz[i]);
      m.toArray(ma, i * 16);

      // In the open field a few pads glow and fade, slowly, like windows at night.
      let busy = 0;
      if (spark > 0.01 && seed[i] > 0.9) { const ph = (sparkPhase + seed[i] * 97) % 1; if (ph < 0.2) busy = Math.sin((ph / 0.2) * Math.PI) ** 2 * spark; }
      const crest = THREE.MathUtils.clamp((py[i] + 1.1) * 0.34, 0, 1) ** 1.5 * wave;
      col.copy(C.pad).lerp(C.padHigh, crest);
      const on = Math.max(lit[i], busy);
      if (on > 0.003) col.lerp(C.marigold, Math.min(1, on));
      if (on > 1) col.lerp(C.gold, Math.min(1, (on - 1) * 5));
      mesh.instanceColor.array.set([col.r, col.g, col.b], i * 3);
      glowAttr.array[i] = lit[i] * 0.62 + busy * 0.25 + hit[i] * 1.5;
      if (sheenX && lit[i] > 0.45) { const q = (px[i] - sheenX + 34) / 2.4; glowAttr.array[i] += Math.exp(-q * q) * 0.22 * lit[i]; }
    }
    mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = glowAttr.needsUpdate = true;

    const e = reduced ? 1 : 1 - Math.exp(-dt * 2.6);
    cam.pos.lerp(cam.tp, e); cam.look.lerp(cam.tl, e);
    view.ox += (view.tox - view.ox) * e; view.oy += (view.toy - view.oy) * e;
    if (!reduced) { view.x += (view.tx - view.x) * dt * 2.5; view.y += (view.ty - view.y) * dt * 2.5; }
    const sway = formation?.sway ?? 1;
    camera.position.set(cam.pos.x + view.x * 1.8 * sway, cam.pos.y - view.y * 1 * sway, cam.pos.z);
    camera.lookAt(cam.look);
    // Shift the picture sideways so text and pads can share the screen.
    const dist = cam.pos.distanceTo(cam.look);
    scene.fog.near = dist * 1.12; scene.fog.far = dist * 2.3;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    camera.setViewOffset(w, h, -view.ox * w, -view.oy * h, w, h);
  }

  let raf = 0, last = 0, visible = true, slow = 0, frames = 0;
  const listeners = new Set();
  function frame(now) {
    raf = 0;
    const dt = Math.min(0.033, (now - last) / 1000 || 0.016);
    const real = now - last; last = now;
    step(dt);
    if (quality > 0.5) composer.render(); else renderer.render(scene, camera);
    for (const fn of listeners) fn(dt);
    // Step quality down on machines that cannot hold a smooth rate.
    if (++frames > 40 && real < 400) {
      slow = slow * 0.95 + (real > 30 ? 1 : 0) * 0.05;
      if (slow > 0.6 && quality > 0.5) { quality = quality === 1 ? 0.7 : 0.5; slow = 0; frames = 0; resize(); }
    }
    if (!reduced && visible) raf = requestAnimationFrame(frame);
  }
  function wake() { if (!raf && visible) { last = performance.now(); raf = requestAnimationFrame(frame); } }
  document.addEventListener('visibilitychange', () => { visible = !document.hidden; if (visible) wake(); });
  new ResizeObserver(resize).observe(canvas);
  resize();

  return {
    setFormation, ripple, press, pointer, project, wake,
    leave: () => { pointerCell = null; view.tx = view.ty = 0; },
    onFrame: (fn) => listeners.add(fn),
    light: (i, v) => { tLit[i] = v; },
    bump: (i, v) => { vy[i] += v; hit[i] = 0.5; },
    get quality() { return quality; },
  };
}
