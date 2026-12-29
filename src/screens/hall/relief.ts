/**
 * Every basket of two products the prover went through, as a landscape of paper. Each pair of products is a sheet, each basket is
 * one square on it, and a red stack stands wherever one order can take money: the taller, the more it takes. When the rules go up,
 * a yellow tape crosses the room, presses every stack it settles flat, and leaves daylight behind it.
 */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { CONTEXT, DAY, filmPass, HASH, isDue, mustBeQuick, NIGHT, nightBloom, pace, SHADOW, sharpness } from './film';

export interface Sheet { name: string; across: number; down: number; before: Uint32Array; after: Uint32Array }
export interface Basket { sheet: number; x: number; y: number }
export interface Land {
  sheets: Sheet[];
  /** The most any basket loses, and how much is only rounding. */
  top: number; spare: number;
  when: 'before' | 'after';
  /** The sheet to look at from close by. */
  close: number | null;
  pick: Basket | null;
  /** The rules, printed on the tape. */
  rules: string;
}
export interface Relief {
  show: (l: Land) => void;
  size: (w: number, h: number) => void;
  at: (x: number, y: number) => Basket | null;
  lean: (x: number, y: number) => void;
  rest: (on: boolean) => void;
  close: () => void;
}
interface Options { small: boolean; still: boolean; onSlow: () => void; /** Where the picked basket is on the screen now, or null when it is out of sight. */ onSpot: (p: { x: number; y: number } | null) => void }

const SIDE = 3, GAP = 0.62, HIGH = 3.3, THICK = 0.2;
const share = (lost: number, top: number, spare: number) => (lost > spare ? 0.1 + (HIGH - 0.1) * (lost / top) ** 0.62 : 0);

const STACK = `
attribute vec4 cell;    // middle x, middle z, width, depth
attribute vec4 high;    // height before, height after, the neighbors' height before and after
attribute float seed;
uniform float front, grow;
varying vec3 vWorld, vNormal; varying vec2 vTop; varying float vHigh, vNear, vRed, vSeed, vId, vHeld;
${HASH}
void place(out vec3 p) {
  float k = smoothstep(-2., -.42, front - cell.x + (h11(seed * 3.1) - .5) * .5);
  float up = clamp(grow * 2.2 - length(cell.xy - vec2(1., 1.)) * .1 - h11(seed) * .3, 0., 1.); up = 1. - pow(1. - up, 3.);
  float h = mix(high.x * up, high.y, k);
  vNear = mix(high.z * up, high.w, k); vHigh = h; vRed = smoothstep(.015, .09, h); vSeed = seed; vHeld = step(.01, high.x) * step(high.y, .01) * k;
  p = vec3(cell.x + position.x * cell.z, position.y * (h + .035), cell.y + position.z * cell.w);
  vTop = position.xz + .5;
}`;

export function drawRelief(canvas: HTMLCanvasElement, { small, still, onSlow, onSpot }: Options): Relief {
  const renderer = new THREE.WebGLRenderer({ canvas, ...CONTEXT }), keepUp = pace();
  mustBeQuick(renderer);
  let dots = 1, shades = 0, painted = 0;
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(30, 1, 0.5, 120);
  const side = small ? 1024 : 2048;
  const shade = new THREE.WebGLRenderTarget(side, side, { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  const light = new THREE.Vector3(-0.78, 0.5, 0.2).normalize(), sun = new THREE.OrthographicCamera(-11, 11, 7, -7, 1, 60);
  const u = {
    front: { value: -99 }, grow: { value: still ? 1 : 0 }, pick: { value: -1 }, focus: { value: new THREE.Vector3() }, light: { value: light }, eye: { value: new THREE.Vector3() },
    shade: { value: shade.texture }, texel: { value: 1 / side }, sun: { value: new THREE.Matrix4() },
  };
  /** From close by, the other sheets step back into the dark or the haze. */
  const rest_ = 'float aside = focus.z * step(1.98, max(abs(vWorld.x - focus.x), abs(vWorld.z - .14 - focus.y)));';
  const shadow = SHADOW(small ? 5 : 8), dusk = 'float night = smoothstep(-1.4, 1.8, vWorld.x - front);';

  // ---------------------------------------------------------------- the stacks
  const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), geo = new THREE.InstancedBufferGeometry();
  geo.index = box.index; geo.setAttribute('position', box.getAttribute('position')); geo.setAttribute('normal', box.getAttribute('normal')); geo.instanceCount = 0;
  const face = new THREE.ShaderMaterial({ uniforms: u,
    vertexShader: `attribute float id; ${STACK} void main(){ vec3 p; place(p); vWorld = p; vNormal = normal; vId = id; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`,
    fragmentShader: `varying vec3 vWorld, vNormal; varying vec2 vTop; varying float vHigh, vNear, vRed, vSeed, vId, vHeld; uniform vec3 light, eye; uniform float front, pick; uniform vec3 focus; ${HASH} ${shadow}
      void main() {
        ${dusk} vec3 n = normalize(vNormal), look = normalize(eye - vWorld); float cap = step(.5, n.y), y = vWorld.y;
        // A stack is many sheets, and each one sits a little differently.
        float row = y * 30., px = fwidth(row), leaf = h11(floor(row) + vSeed * 13.), seam = smoothstep(.0, .22, fract(row)) * smoothstep(1., .8, fract(row));
        float edge = mix(mix(.70, 1., seam) * (.9 + .16 * leaf), .93, max(cap, smoothstep(.4, 1.3, px)));
        vec3 base = mix(vec3(.87, .885, .895), mix(vec3(.80, .036, .026), vec3(.90, .085, .05), cap * .6), vRed); base = mix(base, vec3(1., .80, .20), vHeld * (1. - vRed) * .86) * edge * (1. + (h11(vSeed * 5.7) - .5) * .16);
        vec2 rim = min(vTop, 1. - vTop) / max(fwidth(vTop), vec2(.0001)); float line = 1. - smoothstep(.6, 1.8, min(rim.x, rim.y));
        base += cap * line * vRed * vec3(.16, .10, .09);
        float s = lit(vWorld + n * .04, 5., .0022), f = max(dot(n, light), 0.);
        // How much of the sky a point sees between its neighbors.
        float open_ = mix(smoothstep(-.35, 1., (y + .12) / (vNear + .22)), 1. - clamp((vNear - vHigh) * .5, 0., .62), cap);
        vec3 sky = mix(vec3(.60, .63, .67), vec3(.80, .84, .89), n.y * .5 + .5);
        vec3 day = base * (sky * (.22 + .50 * open_) + vec3(1.16, 1.03, .86) * f * s * .8) + (1. - vRed) * vec3(.20, .012, .008) * min(vNear, 1.) * .6;
        float tip = vRed * smoothstep(.0, 1., y / max(vHigh, .05));
        vec3 dark = base * (vec3(.035, .046, .060) * (.4 + open_) + vec3(.13, .165, .21) * f * s);
        dark += vRed * vec3(1.05, .05, .028) * edge * (.012 + .055 * open_ + tip * tip * mix(.09, .20, cap) + .34 * f * s) + (1. - vRed) * vec3(.20, .012, .006) * min(vNear, 1.4) * .12;
        // The light that travels with the tape.
        float near_ = exp(-pow((vWorld.x - front - .1) * 1.15, 2.)); day += base * near_ * .2 * (1. - vRed); dark += base * near_ * vec3(1.1, .92, .55) * mix(.7, .2, vRed);
        float me = 1. - step(.5, abs(vId - pick)); line = max(cap * line, (1. - cap) * (1. - smoothstep(.6, 1.8, max(rim.x, rim.y)))); day = mix(day, vec3(.03, .04, .05), me * line); dark = mix(dark, vec3(1.4), me * line);
        float haze = 1. - exp(-pow(max(length(eye - vWorld) - length(eye) * .92, 0.) * .055, 1.6)); ${rest_} haze = max(haze, aside * .78); day = mix(day, ${DAY}, haze); dark = mix(dark, ${NIGHT}, haze);
        gl_FragColor = vec4(mix(day, dark, night), 1.);
      }` });
  const stacks = new THREE.Mesh(geo, face); stacks.frustumCulled = false; scene.add(stacks);
  const stackDepth = new THREE.ShaderMaterial({ uniforms: u, vertexShader: `uniform mat4 sun; varying float z; ${STACK} void main(){ vec3 p; place(p); gl_Position = sun * vec4(p, 1.); z = gl_Position.z * .5 + .5; }`, fragmentShader: 'varying float z; void main(){ gl_FragColor = vec4(z, 0., 0., 1.); }' });

  // ---------------------------------------------------------------- the sheets they stand on, each with its name printed on the edge
  const names = document.createElement('canvas'), map = new THREE.CanvasTexture(names); map.anisotropy = 8; map.colorSpace = THREE.SRGBColorSpace;
  const flat = 'varying vec3 vWorld, vNormal; varying vec2 vUv; void main(){ vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.); vWorld = w.xyz; vNormal = normal; vUv = vec2(uv.x, (uv.y + float(gl_InstanceID)) / 16.); gl_Position = projectionMatrix * viewMatrix * w; }';
  const ground = (extra: string, body: string) => `varying vec3 vWorld, vNormal; varying vec2 vUv; uniform vec3 light, eye; uniform float front, grow; uniform vec3 focus; ${extra} ${HASH} ${shadow} void main(){ ${dusk} float away = length(eye - vWorld), haze = 1. - exp(-pow(max(away - length(eye) * .92, 0.) * .055, 1.6)); ${rest_} haze = max(haze, aside * .78); ${body} }`;
  const sheets = new THREE.InstancedMesh(new THREE.BoxGeometry(1, THICK, 1), new THREE.ShaderMaterial({ uniforms: u, vertexShader: flat,
    fragmentShader: ground('', `vec3 n = normalize(vNormal); float s = lit(vWorld + n * .03, 5., .0022), f = max(dot(n, light), 0.), g = h21(floor(vWorld.xz * 90.)) * .02;
      vec2 at = vec2(vUv.x, fract(vUv.y * 16.)); float under = step(.5, n.y) * step(abs(at.x - .5), .45) * step(.122, at.y) * step(at.y, .955);
      vec3 base = vec3(mix(.95, .66, under)) - g, day = base * (vec3(.52, .555, .60) + vec3(1.05, .94, .80) * f * s * .66) * mix(.55, 1., smoothstep(-.2, .02, vWorld.y)), dark = base * (vec3(.034, .044, .058) + vec3(.13, .165, .21) * f * s) + vec3(.010, .0008, .0005) * grow;
      float near_ = exp(-pow((vWorld.x - front - .1) * 1.15, 2.)); day += base * near_ * .3; dark += base * near_ * vec3(1.1, .92, .55) * .6;
      gl_FragColor = vec4(mix(mix(day, ${DAY}, haze), mix(dark, ${NIGHT}, haze), night), 1.);`) }), 15);
  const labels = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ uniforms: { ...u, map: { value: map } }, transparent: true, depthWrite: false, vertexShader: flat,
    fragmentShader: ground('uniform sampler2D map;', `float ink = texture2D(map, vUv).a * .92; gl_FragColor = vec4(mix(vec3(.030, .038, .046), vec3(.30, .34, .38), night), ink * (1. - haze) + 0. * lit(vWorld, 1., 0.) * light.x);`) }), 15);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(160, 160).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ uniforms: u,
    vertexShader: 'varying vec3 vWorld, vNormal; varying vec2 vUv; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vWorld = w.xyz; vNormal = normal; vUv = uv; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: ground('uniform vec2 half_;', `float s = lit(vWorld, 14., .002); vec2 out_ = max(abs(vWorld.xz) - half_, 0.); float close_ = exp(-dot(out_, out_) * .5);
      vec3 day = ${DAY} * mix(.66, 1., s) * (1. - .06 * close_), dark = ${NIGHT} * mix(.55, 1., s) + vec3(.010, .0008, .0005) * close_ * grow;
      float near_ = exp(-pow((vWorld.x - front) * .9, 2.)) * exp(-pow(out_.y * .4, 2.)); day += near_ * .06; dark += near_ * vec3(.10, .08, .045);
      gl_FragColor = vec4(mix(day, dark, night), 1.);`) }));
  floor.position.y = -THICK - 0.01; sheets.frustumCulled = labels.frustumCulled = false; sheets.count = labels.count = 0;
  const sheetFace = sheets.material, sheetDepth = new THREE.ShaderMaterial({ uniforms: u, vertexShader: 'uniform mat4 sun; varying float z; void main(){ gl_Position = sun * modelMatrix * instanceMatrix * vec4(position, 1.); z = gl_Position.z * .5 + .5; }', fragmentShader: 'varying float z; void main(){ gl_FragColor = vec4(z, 0., 0., 1.); }' });
  const half = { value: new THREE.Vector2(8, 5) }; (floor.material as THREE.ShaderMaterial).uniforms = { ...u, half_: half };
  scene.add(floor, sheets, labels);

  // ---------------------------------------------------------------- the tape that presses the stacks flat
  const print = document.createElement('canvas'), words = new THREE.CanvasTexture(print); words.wrapS = THREE.RepeatWrapping; words.anisotropy = 8; words.colorSpace = THREE.SRGBColorSpace;
  const tu = { ...u, map: { value: words }, reach: { value: 0 }, span: { value: 20 }, repeat: { value: 1 } };
  const TAPE = 'uniform float front, reach, span; varying vec3 vWorld; varying vec2 vUv; void band(out vec3 p){ float a = position.x + .5, z = (position.y + .5) * reach - .5; p = vec3(front + (a - .42) * 1.15, .09 + .95 * a * a * a + .02 * sin(z * 40.), -z * span); }';
  const tape = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 12, 60), new THREE.ShaderMaterial({ uniforms: tu, side: THREE.DoubleSide,
    vertexShader: `${TAPE} void main(){ vec3 p; band(p); vWorld = p; vUv = uv; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`,
    fragmentShader: `varying vec3 vWorld; varying vec2 vUv; uniform sampler2D map; uniform float repeat, reach; uniform vec3 light, eye; ${HASH} ${shadow}
      void main(){ vec3 n = normalize(cross(dFdx(vWorld), dFdy(vWorld))); if (dot(n, eye - vWorld) < 0.) n = -n; vec3 ink = texture2D(map, vec2((1. - vUv.y) * reach * repeat, vUv.x)).rgb;
        float s = lit(vWorld + n * .05, 5., .003), f = abs(dot(n, light)); gl_FragColor = vec4(ink * (vec3(.62, .60, .56) + vec3(.62, .57, .48) * f * mix(.5, 1., s)), 1.); }` }));
  const tapeDepth = new THREE.ShaderMaterial({ uniforms: tu, side: THREE.DoubleSide, vertexShader: `uniform mat4 sun; varying float z; ${TAPE} void main(){ vec3 p; band(p); vWorld = p; vUv = uv; gl_Position = sun * vec4(p, 1.); z = gl_Position.z * .5 + .5; }`, fragmentShader: 'varying float z; void main(){ gl_FragColor = vec4(z, 0., 0., 1.); }' });
  tape.frustumCulled = false; tape.visible = false; scene.add(tape);
  const tapeFace = tape.material;

  // ---------------------------------------------------------------- light and film
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: small || devicePixelRatio > 1.4 ? 2 : 4 }));
  composer.addPass(new RenderPass(scene, camera));
  const bloom = nightBloom(), film = filmPass(); bloom.threshold = 1.4; bloom.strength = 0.07; (bloom.highPassUniforms as Record<string, THREE.IUniform>).night!.value = 1;
  composer.addPass(bloom); composer.addPass(film);

  // ---------------------------------------------------------------- what is showing
  let land: Land | null = null, key: Sheet[] | null = null, text = '';
  let mid: [number, number][] = [], starts: number[] = [], peak = 0, lengthX = 8, lengthZ = 5;
  let w = 4, h = 4, frame = 0, then = 0, resting = false, closed = false, dirty = true, time = 0, where = -99;
  let view: number[] | null = null;
  const tilt = { x: 0, y: 0, toX: 0, toY: 0 };

  const build = (l: Land) => {
    const n = Math.min(15, l.sheets.length), across = n > 12 ? 4 : n > 6 ? 3 : n > 2 ? 2 : 1, rows = Math.ceil(n / across), each = SIDE + GAP;
    // The highest stacks stand at the back, in the middle, so that none hides another.
    const free = Array.from({ length: rows }, (_, r) => { const inRow = Math.floor(n / rows) + (rows - 1 - r < n % rows ? 1 : 0); return Array.from({ length: inRow }, (_, c): [number, number] => [(c - (inRow - 1) / 2) * each, (r - (rows - 1) / 2) * each]).sort((a, b) => Math.abs(a[0]) - Math.abs(b[0])); }).flat();
    const tall = l.sheets.slice(0, n).map((s) => s.before.reduce((t, x) => t + share(x, l.top, l.spare), 0) / s.before.length), places: [number, number][] = [];
    tall.map((_, i) => i).sort((a, b) => tall[b]! - tall[a]!).forEach((i, k) => { places[i] = free[k]!; });
    mid = places; lengthX = (across * each - GAP) / 2; lengthZ = (rows * each - GAP) / 2; half.value.set(lengthX, lengthZ);
    const total = l.sheets.slice(0, n).reduce((t, s) => t + s.across * s.down, 0);
    const cell = new Float32Array(total * 4), high = new Float32Array(total * 4), seed = new Float32Array(total), id = new Float32Array(total);
    let k = 0; starts = [];
    const turn = new THREE.Matrix4();
    names.width = 1024; names.height = 16 * 96;
    const g = names.getContext('2d')!; g.clearRect(0, 0, names.width, names.height); g.fillStyle = '#fff'; g.textBaseline = 'middle'; (g as unknown as { fontStretch: string }).fontStretch = 'condensed';
    l.sheets.slice(0, n).forEach((s, i) => {
      const [cx, cz] = places[i]!, dx = SIDE / s.across, dz = SIDE / s.down, thin = Math.min(0.94, 1 - 0.012 / Math.min(dx, dz));
      const b = Array.from(s.before, (x) => share(x, l.top, l.spare)), a = Array.from(s.after, (x) => share(x, l.top, l.spare));
      const around = (v: number[], x: number, y: number) => { let t = 0, c = 0; for (let j = -2; j <= 2; j++) for (let q = -2; q <= 2; q++) { const xx = x + q, yy = y + j; if ((q || j) && xx >= 0 && yy >= 0 && xx < s.across && yy < s.down) t += v[yy * s.across + xx]!; c++; } return t / c; };
      starts.push(k);
      for (let y = 0; y < s.down; y++) for (let x = 0; x < s.across; x++) {
        const at = y * s.across + x;
        cell.set([cx - SIDE / 2 + (x + 0.5) * dx, cz + SIDE / 2 - (y + 0.5) * dz, dx * thin, dz * thin], k * 4);
        high.set([b[at]!, a[at]!, around(b, x, y), around(a, x, y)], k * 4); seed[k] = (k % 977) / 9.7 + 0.13; id[k] = k; k++;
      }
      sheets.setMatrixAt(i, turn.makeScale(SIDE + 0.34, 1, SIDE + 0.62).setPosition(cx, -THICK / 2 - 0.003, cz + 0.14));
      labels.setMatrixAt(i, turn.makeScale(SIDE, 1, SIDE * 96 / 1024).setPosition(cx, 0.004, cz + SIDE / 2 + 0.19));
      g.font = '680 70px Archivo, Arial, sans-serif'; g.fillText(s.name, 4, names.height - (i + 0.5) * 96, 1016);
    });
    geo.setAttribute('cell', new THREE.InstancedBufferAttribute(cell, 4)); geo.setAttribute('high', new THREE.InstancedBufferAttribute(high, 4)); geo.setAttribute('seed', new THREE.InstancedBufferAttribute(seed, 1)); geo.setAttribute('id', new THREE.InstancedBufferAttribute(id, 1));
    geo.instanceCount = total; sheets.count = labels.count = n; sheets.instanceMatrix.needsUpdate = labels.instanceMatrix.needsUpdate = true; map.dispose(); map.needsUpdate = true;
    peak = 0; for (let i = 1; i < total; i++) if (high[i * 4]! > high[peak * 4]!) peak = i;
    const r = Math.hypot(lengthX, lengthZ) + 0.6; sun.left = -r; sun.right = r; sun.top = Math.min(r, lengthZ + 3.4); sun.bottom = -sun.top; sun.near = 1; sun.far = 60;
    sun.position.copy(light).multiplyScalar(30); sun.lookAt(0, 0.6, 0); sun.updateMatrixWorld(); sun.updateProjectionMatrix(); u.sun.value.multiplyMatrices(sun.projectionMatrix, sun.matrixWorldInverse);
    tu.span.value = lengthZ * 2 + 3;
  };
  const printTape = (rules: string) => {
    text = rules; print.height = 128; const g = print.getContext('2d')!, font = () => { g.font = '740 78px Archivo, Arial, sans-serif'; (g as unknown as { fontStretch: string }).fontStretch = 'condensed'; };
    font(); const one = Math.min(4000, Math.ceil(g.measureText(rules).width) + 160); print.width = one; font();
    g.fillStyle = '#ffd02b'; g.fillRect(0, 0, one, 128); g.fillStyle = '#1b1600'; g.textBaseline = 'middle'; g.fillText(rules, 80, 68, one - 160);
    tu.repeat.value = Math.max(1, Math.floor((tu.span.value / 1.35) * (128 / one))); words.dispose(); words.needsUpdate = true;
  };

  /** Where the picture may sit on the screen: left, top, right and bottom, as shares of it. */
  const room = (near: boolean) => (w > 1000 ? (near ? [0.36, 0.2, 0.76, 0.9] : [0.36, 0.26, 1.03, 0.97]) : [near ? 0.06 : -0.02, 0.1, near ? 0.94 : 1.02, 0.94]);
  const DIR = new THREE.Vector3(-0.32, 0.54, 1).normalize();
  /** The nearest place from which everything asked for still fits. */
  const stand = (near: number | null): number[] => {
    const [cx, cz] = near === null ? [0, 0] : mid[near]!, x = near === null ? lengthX : SIDE / 2, z = near === null ? lengthZ : SIDE / 2, y = near === null ? HIGH * 0.55 : HIGH * 0.7;
    const [l, t, r, b] = room(near !== null) as [number, number, number, number];
    camera.fov = 30; camera.clearViewOffset(); camera.aspect = w / h;
    const put = (d: number) => { camera.position.set(cx, 0.5, cz).addScaledVector(DIR, d); camera.lookAt(cx, 0.5, cz); camera.updateProjectionMatrix(); camera.updateMatrixWorld(); };
    let best = 60, sx = 0, sy = 0;
    for (let lo = 5, hi = 70, i = 0; i < 18; i++) {
      const d = (lo + hi) / 2; put(d);
      let x0 = 9, x1 = -9, y0 = 9, y1 = -9;
      for (const a of [-1, 1]) for (const c of [-1, 1]) for (const e of [0, y]) { const q = new THREE.Vector3(cx + a * x, e, cz + c * z).project(camera); x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); }
      if ((x1 - x0) / 2 <= r - l && (y1 - y0) / 2 <= b - t) { hi = d; best = d; sx = (l + r) / 2 - (x0 + x1) / 4 - 0.5; sy = (t + b) / 2 + (y0 + y1) / 4 - 0.5; } else lo = d;
    }
    return [cx, cz, best, sx, sy];
  };
  const near = (a: number, b: number, dt: number, speed: number) => (still ? b : a + (b - a) * (1 - Math.exp(-dt * speed)));

  const step = (dt: number) => {
    if (!land || !mid.length) return false;
    let moving = false; time += dt;
    const go = (a: number, b: number, speed: number, tiny: number) => { const x = near(a, b, dt, speed); if (Math.abs(x - b) > tiny) { moving = true; return x; } return b; };
    if (u.grow.value < 1) { u.grow.value = Math.min(1, u.grow.value + dt / 1.7); moving = true; }
    // The tape crosses at an even speed, so the eye can follow it.
    const from = -lengthX - 13, ends = lengthX + 5, to = land.when === 'after' ? ends : from, at = where;
    if (at < -90 || still) where = to; else if (at !== to) { const by = ((ends - from) * dt) / 2; where = at < to ? Math.min(to, at + by) : Math.max(to, at - by * 1.4); moving = true; }
    const x = where; u.front.value = x <= from ? -99 : x >= ends ? 99 : x; const inside = lengthX + 1.6; tape.visible = Math.abs(x) < inside && land.when === 'after'; tu.reach.value = Math.min(1, Math.max(0, (inside - Math.abs(x)) / 1.3));
    const goal = stand(land.close); view = view ? view.map((v, i) => go(v, goal[i]!, 2.6, 0.003)) : goal;
    const f = u.focus.value, aim = land.close === null ? null : mid[land.close]!; if (aim) { f.x = aim[0]; f.y = aim[1]; } f.z = go(f.z, aim ? 1 : 0, 3, 0.004);
    tilt.x = near(tilt.x, tilt.toX, dt, 2.5); tilt.y = near(tilt.y, tilt.toY, dt, 2.5);
    const [cx, cz, d, sx, sy] = view as [number, number, number, number, number], swing = still ? 0 : Math.sin(time * 0.13) * 0.035 + tilt.x * 0.12, dir = DIR.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), swing); dir.y += still ? 0 : tilt.y * 0.08;
    camera.position.set(cx, 0.5, cz).addScaledVector(dir.normalize(), d); camera.lookAt(cx, 0.5, cz); camera.setViewOffset(w, h, -sx * w, -sy * h, w, h); camera.updateMatrixWorld(); u.eye.value.copy(camera.position);
    film.uniforms.night!.value = 1; film.uniforms.edge!.value = new THREE.Vector3(x, 0, cz).project(camera).x / 2 + 0.5;
    if (x >= ends) film.uniforms.night!.value = 0; if (x <= from) film.uniforms.edge!.value = -9;
    bloom.enabled = x < ends;
    const p = land.pick, k = p ? starts[p.sheet]! + p.y * land.sheets[p.sheet]!.across + p.x : -1; u.pick.value = k;
    // With nothing picked, the tag stands on the highest stack.
    const m = p ? k : land.close === null && land.when === 'before' && u.grow.value === 1 ? peak : -1;
    if (m >= 0 && geo.instanceCount) { const c = geo.getAttribute('cell'), e = geo.getAttribute('high'), q = new THREE.Vector3(c.getX(m), land.when === 'after' ? e.getY(m) : e.getX(m), c.getY(m)).project(camera); onSpot({ x: (q.x / 2 + 0.5) * w, y: (0.5 - q.y / 2) * h }); } else onSpot(null);
    return moving;
  };
  const paint = (busy: boolean) => {
    // Nothing on the table moves by itself, so its shadows are only drawn again when something changes.
    if (busy || dirty || shades++ % 30 === 0) {
      floor.visible = labels.visible = false; sheets.material = sheetDepth; stacks.material = stackDepth; tape.material = tapeDepth;
      renderer.setRenderTarget(shade); renderer.setClearColor(0xffffff, 1); renderer.clear(); renderer.render(scene, camera);
      floor.visible = labels.visible = true; sheets.material = sheetFace; stacks.material = face; tape.material = tapeFace;
    }
    renderer.setRenderTarget(null); composer.render();
  };
  const loop = (t: number) => {
    if (closed || resting) { frame = 0; return; }
    const gap = then ? t - then : 16; then = t;
    const busy = step(Math.min(0.05, gap / 1000));
    const leaning = Math.abs(tilt.x - tilt.toX) + Math.abs(tilt.y - tilt.toY) > 0.02;
    if (dirty || isDue(t, painted, busy || leaning)) { paint(busy); dirty = false; painted = t; }
    const can = keepUp(gap, dots > 0.65);
    if (can === 'stop') { closed = true; frame = 0; onSlow(); return; }
    if (can === 'less' || can === 'back') { dots *= can === 'less' ? 0.78 : 1 / 0.78; size(w, h, true); }
    frame = still && !busy ? 0 : requestAnimationFrame(loop);
  };
  const wake = () => { dirty = true; if (!frame && !closed && !resting) { then = 0; frame = requestAnimationFrame(loop); } };
  function size(nw: number, nh: number, keep = false) { w = Math.max(4, nw); h = Math.max(4, nh); if (!keep) view = null; const ratio = Math.max(0.75, sharpness(w, h, small) * dots); renderer.setPixelRatio(ratio); renderer.setSize(w, h, false); composer.setPixelRatio(ratio); composer.setSize(w, h); wake(); if (land && mid.length) { step(0); paint(true); } }

  return {
    show(l) { land = l; if (l.sheets !== key) { key = l.sheets; build(l); view = null; } if (l.rules !== text) printTape(l.rules); wake(); },
    size,
    at(px, py) {
      if (!land || !geo.instanceCount) return null;
      const d = new THREE.Vector3((px / w) * 2 - 1, 1 - (py / h) * 2, 0.5).unproject(camera).sub(camera.position).normalize(), o = camera.position, c = geo.getAttribute('cell').array, e = geo.getAttribute('high').array, after = land.when === 'after' ? 1 : 0;
      let best = Infinity, hit = -1;
      for (let k = 0; k < geo.instanceCount; k++) {
        const x = c[k * 4]!, z = c[k * 4 + 1]!, a = c[k * 4 + 2]! / 2 + 0.006, b = c[k * 4 + 3]! / 2 + 0.006, y = e[k * 4 + after]! + 0.035;
        const x0 = (x - a - o.x) / d.x, x1 = (x + a - o.x) / d.x, y0 = -o.y / d.y, y1 = (y - o.y) / d.y, z0 = (z - b - o.z) / d.z, z1 = (z + b - o.z) / d.z;
        const enter = Math.max(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1)), leave = Math.min(Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1));
        if (enter <= leave && enter > 0 && enter < best) { best = enter; hit = k; }
      }
      if (hit < 0) return null;
      let sheet = starts.length - 1; while (starts[sheet]! > hit) sheet--;
      const i = hit - starts[sheet]!, wide = land.sheets[sheet]!.across; return { sheet, x: i % wide, y: Math.floor(i / wide) };
    },
    lean(x, y) { tilt.toX = x; tilt.toY = y; },
    rest(on) { resting = on; if (!on) wake(); else { cancelAnimationFrame(frame); frame = 0; } },
    close() { closed = true; cancelAnimationFrame(frame); scene.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose(); (m.material as THREE.Material | undefined)?.dispose(); }); for (const m of [stackDepth, tapeDepth, sheetDepth]) m.dispose(); map.dispose(); words.dispose(); shade.dispose(); composer.dispose(); renderer.dispose(); },
  };
}
