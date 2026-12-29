/**
 * Every order the Shopper tried, hung up as a paper receipt in one long room. The red end of a strip is money the store lost on
 * that order. All of it comes from the engine: this file only decides how light falls on it.
 */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import type { Wall } from '../wall-types';
import { CONTEXT, DAY, filmPass, HASH, isDue, mustBeQuick, NIGHT, nightBloom, pace, SHADOW, sharpness } from './film';
import { hang, paperWidth, placeFor, shapeOf, STRAY, strayShare, TOP, VIEWS, type Hung, type Place, type Shot, type View } from './layout';
import { print, type Slip } from './slip';

/** A rule as it stands in the room: holding, on trial, or turned down and falling. */
export interface Tape { text: string; state: 'up' | 'down' }

export interface Showing {
  /** The rules that hang now, each a yellow tape across the room. */
  tapes?: Tape[];
  wall: Wall | null;
  /** What each order takes now. */
  lost: Uint32Array | null;
  /** How many orders have been tried so far. */
  tried: number;
  night: boolean;
  shot: Shot;
  slip: Slip | null;
  /** The money one more order takes, one that is not among the rest: the prover's find. */
  stray?: number;
  /** Changes when a proof holds: the light then crosses the whole room once. */
  proven?: number;
}
export interface Picture {
  show: (s: Showing) => void;
  size: (w: number, h: number) => void;
  /** The order hanging under this point of the picture. */
  at: (x: number, y: number) => number | null;
  /** The camera leans a little toward the pointer, from -0.5 to 0.5 each way. */
  lean: (x: number, y: number) => void;
  /** Stops drawing while nobody can see it. */
  rest: (on: boolean) => void;
  close: () => void;
}

const MOST = 20_001;
/** Each step down is lighter to draw: pixels, how often the shadows are drawn again (while things move, and while they don't), folds in the paper. */
const LEVELS = [{ dots: 1, busy: 2, quiet: 4, folds: 10 }, { dots: 0.78, busy: 3, quiet: 8, folds: 7 }, { dots: 0.62, busy: 6, quiet: 16, folds: 5 }] as const;

const STRIP = `
attribute vec4 spot;      // x, z, seed, how far from its peak (0 to 1)
attribute vec3 money;     // taken before the last change, taken after it, and when this order was tried (0 to 1)
uniform float time, turn, sway, wide, tried;
varying vec3 vWorld, vNormal; varying vec2 vUv; varying float vLoss, vLong, vSeed, vRim, vFair;
${HASH}
void place(out vec3 p, out vec3 n) {
  float seed = spot.z;
  float late = clamp(turn * 1.7 - spot.w * .5 - h11(seed * 7.1) * .2, 0., 1.);
  float go = late * late * (3. - 2. * late);
  float here = smoothstep(0., .02, tried * 1.021 - money.z);
  float fair = (.75 + .5 * h11(seed * 3.7)) * here;
  float before = money.x > 0. ? .15 + 4.6 * pow(money.x, 1.35) : 0., after = money.y > 0. ? .15 + 4.6 * pow(money.y, 1.35) : 0.;
  float extra = mix(before, after, go) * here, len = fair + extra;
  float v = 1. - (position.y + .5);
  // The paper hangs straight, and its end remembers the roll it came from.
  float side = h11(seed * 13.) < .5 ? -1. : 1.;
  float curl = side * (.2 + 1.5 * h11(seed * 5.3)) / (.7 + len * .55);
  vec2 q = vec2(0.); float a = 0., part = len * v / 6.;
  for (int i = 0; i < 6; i++) {
    float s = (float(i) + .5) / 6. * v;
    a = curl * pow(s, 6.) + sway * (.05 + .05 * s) * sin(time * .55 + s * 2.6 + seed * 6.3 + spot.x * .7) * s;
    q += part * vec2(sin(a), -cos(a));
  }
  float face = atan(spot.y, spot.x) + (h11(seed * 9.7) - .5) * 1.5;
  vec3 out_ = vec3(cos(face), 0., sin(face)), across = vec3(-out_.z, 0., out_.x);
  p = vec3(spot.x, ${TOP.toFixed(1)} + .22 * sin(spot.x * .35 + 1.) * cos(spot.y * .4) + (h11(seed * 2.3) - .5) * .12, spot.y) + across * position.x * wide * step(.001, here) + out_ * q.x + vec3(0., q.y, 0.);
  n = normalize(out_ * cos(a) + vec3(0., sin(a), 0.));
  vLoss = extra; vLong = len; vSeed = seed; vRim = spot.w; vFair = fair; vUv = vec2(position.x + .5, v);
}`;

/** Daylight from tall windows on the left: broad slanted bands that reach in between the strips. */
const PANES = `
float panes(vec3 w) { float c = w.x * .30 + w.y * .52 - w.z * .16; return smoothstep(.10, .34, abs(fract(c * .36 + .30) - .5)) * smoothstep(-12., -5., w.z); }`;
const ease = (x: number) => x * x * (3 - 2 * x);

export function draw3d(canvas: HTMLCanvasElement, { small, still, onSlow }: { small: boolean; still: boolean; onSlow: () => void }): Picture {
  const renderer = new THREE.WebGLRenderer({ canvas, ...CONTEXT }), keepUp = pace();
  mustBeQuick(renderer);
  let level = 0;
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // the last pass turns it into screen colors
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(42, 1, 0.1, 80);
  const side = small ? 1024 : 2048;
  const shade = new THREE.WebGLRenderTarget(side, side, { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  const light = new THREE.Vector3(-0.74, 0.3, 0.6).normalize();
  const sun = new THREE.OrthographicCamera(-15, 15, 8, -8, 1, 60);
  sun.position.copy(light).multiplyScalar(30); sun.lookAt(0, 0.4, 0); sun.updateMatrixWorld(); sun.updateProjectionMatrix();
  const u = {
    time: { value: 3 }, turn: { value: 1 }, sway: { value: still ? 0 : 1 }, wide: { value: 0.088 }, tried: { value: 0 }, night: { value: 0 }, sweep: { value: -99 }, calm: { value: 0 },
    light: { value: light }, shade: { value: shade.texture }, texel: { value: 1 / side }, eye: { value: new THREE.Vector3() },
    sun: { value: new THREE.Matrix4().multiplyMatrices(sun.projectionMatrix, sun.matrixWorldInverse) },
  };
  const shadow = SHADOW(small ? 5 : 7) + PANES;

  // ---------------------------------------------------------------- the strips
  const geo = new THREE.InstancedBufferGeometry(), sheets = LEVELS.map((l) => new THREE.PlaneGeometry(1, 1, 1, l.folds));
  const fold = () => { const plane = sheets[level]!; geo.index = plane.index; geo.setAttribute('position', plane.getAttribute('position')); };
  fold();
  const spot = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4), cash = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 3), 3);
  geo.setAttribute('spot', spot); geo.setAttribute('money', cash); geo.instanceCount = 0;
  const paper = new THREE.ShaderMaterial({
    uniforms: u, side: THREE.DoubleSide,
    vertexShader: `${STRIP} void main(){ vec3 p, n; place(p, n); vWorld = p; vNormal = n; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`,
    fragmentShader: `
      varying vec3 vWorld, vNormal; varying vec2 vUv; varying float vLoss, vLong, vSeed, vRim, vFair;
      uniform vec3 light, eye; uniform float night, wide, sweep, calm;
      ${HASH} ${shadow}
      void main() {
        vec3 n = normalize(vNormal), look = normalize(eye - vWorld); if (dot(n, look) < 0.) n = -n;
        float along = vUv.y * vLong, red = step(.0001, vLoss) * smoothstep(-.10, .22, along - vFair);
        // Printed lines. Far away they melt into gray by themselves.
        float row = along * 26., line = floor(row), px = fwidth(row);
        float ink = step(.32, fract(row)) * step(fract(row), .72) * step(.1, vUv.x) * step(vUv.x, .3 + .6 * h11(line * 3.1 + vSeed * 91.)) * step(.18, h11(line * 1.7 + vSeed * 17.));
        ink = mix(ink, .2, smoothstep(.35, 1.1, px)) * step(.08, along);
        vec3 stock = mix(vec3(.90, .915, .92), vec3(.86, .045, .03), red);
        vec3 base = mix(stock, stock * mix(vec3(.25, .28, .32), vec3(.42, .2, .2), red), ink * mix(mix(.34, .62, red), .62, night));
        float facing = dot(n, light), open_ = lit(vWorld + n * .03, 9., .004);
        float front = max(facing, 0.), through = max(-facing, 0.);
        float below = smoothstep(${(TOP + 1.2).toFixed(1)}, ${(TOP - 1.3).toFixed(1)}, vWorld.y + .25 * vRim);
        float room = mix(.34, 1., clamp(below * .75 + vRim * vRim * .35, 0., 1.));
        vec3 sky = mix(vec3(.62, .66, .70), vec3(.86, .90, .95), n.y * .5 + .5) * room + red * vec3(.42, .03, .02) * room;
        vec3 day = base * (sky * .56 + vec3(1.55, 1.38, 1.12) * (front * 1.15 + through * .6) * open_) + base * through * open_ * vec3(.30, .22, .15);
        // With nothing left to hide, daylight comes through the whole room.
        float wrap_ = .5 + .5 * facing; day += base * calm * (vec3(.72, .66, .56) * wrap_ * wrap_ * wrap_ * (.45 + .55 * below) + vec3(.13, .14, .16));
        float pane = panes(vWorld); day = day * mix(.86, 1.04, pane) + base * pane * (1. - calm) * mix(1., .72, red) * vec3(1.10, .93, .68) * (.12 + .88 * wrap_ * wrap_) * (.35 + .65 * below) * .62;
        day += pow(max(dot(reflect(-light, n), look), 0.), 24.) * .10 * open_;
        // At night the only light in the room is the money leaving it.
        float tip = smoothstep(0., 1., (along - vFair) / max(vLoss, .3));
        vec3 dark = base * vec3(.030, .040, .052) * (.6 + room) + base * vec3(.10, .13, .17) * front * open_ * .75;
        dark += red * vec3(1.05, .055, .03) * (.10 + .30 * front * open_ + tip * tip * .75) * (1. - ink * .75);
        // The light of a proof that holds.
        float band = exp(-pow((vWorld.x + vWorld.z * .3 - sweep) * .55, 2.)); day += base * band * vec3(.75, .68, .50); dark += base * band * vec3(1.1, .95, .65);
        float away = length(eye - vWorld), haze = 1. - exp(-pow(max(away - 9., 0.) * .062, 1.7));
        day = mix(day, vec3(.86, .885, .90), haze); dark = mix(dark, ${NIGHT}, haze * .8);
        gl_FragColor = vec4(mix(day, dark, night), 1.);
      }`,
  });
  const strips = new THREE.Mesh(geo, paper); strips.frustumCulled = false; scene.add(strips);
  const depth = new THREE.ShaderMaterial({ uniforms: u, side: THREE.DoubleSide,
    vertexShader: `uniform mat4 sun; varying float z; ${STRIP} void main(){ vec3 p, n; place(p, n); gl_Position = sun * vec4(p, 1.); z = gl_Position.z * .5 + .5; }`,
    fragmentShader: 'varying float z; void main(){ gl_FragColor = vec4(z, 0., 0., 1.); }' });

  // ---------------------------------------------------------------- the floor
  const glow = { value: 0 };
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(120, 120), new THREE.ShaderMaterial({ uniforms: { ...u, glow },
    vertexShader: 'varying vec3 w; void main(){ w = (modelMatrix * vec4(position, 1.)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.); }',
    fragmentShader: `varying vec3 w; uniform float night, glow, sweep; uniform vec3 eye; ${HASH} ${shadow}
      void main(){ float s = lit(w, 46., .003), d = length(w.xz - vec2(3., 1.)), away = length(w - eye);
        vec3 day = vec3(.80, .835, .86) * mix(.62, 1., s) * (1. - .10 * exp(-d * d * .035)) + vec3(.16, .015, .01) * exp(-d * d * .05) * .5 * glow;
        day = mix(day, ${DAY}, smoothstep(9., 30., away - 6.));
        vec3 dark = vec3(.012, .017, .024) + vec3(.40, .026, .012) * exp(-d * d * .05) * .16 * glow; dark = mix(dark, ${NIGHT}, smoothstep(8., 26., away - 6.));
        float band = exp(-pow((w.x + w.z * .3 - sweep) * .45, 2.)); day += band * .10; dark += band * vec3(.10, .09, .06);
        gl_FragColor = vec4(mix(day, dark, night), 1.); }` }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -4.6; scene.add(floor);

  // ---------------------------------------------------------------- the rules, as printed tape
  const BAND = `uniform float sag, fall, pull, tall, tilt; uniform vec3 at; varying vec2 vUv; varying vec3 vWorld, vNormal;
    void band(out vec3 p, out vec3 n) {
      float x = position.x, edge = x * x * 4.;
      // One end lets go when a rule is turned down, and the tape swings down after it.
      float drop = fall * fall * (4.5 + 5. * (x + .5));
      p = vec3((x + .5) * 34. * pull - 17., -sag * (1. - edge) + position.y * tall + x * tilt - drop, .10 * sin(x * 19. + at.z * 3.)) + at;
      float lean = .22 * sin(x * 13. + at.z * 5.) + fall * 1.2 * sin(x * 9.); p.z += position.y * tall * lean; n = normalize(vec3(.06 * cos(x * 19.), -lean, 1.)); }`;
  const tapeGeo = new THREE.PlaneGeometry(1, 1, small ? 60 : 120, 2);
  interface Strip3 { text: string; mesh: THREE.Mesh; face: THREE.ShaderMaterial; depth: THREE.ShaderMaterial; going: boolean; /** Put away, not torn down. */ away: boolean; map: THREE.Texture; own: Record<'sag' | 'fall' | 'pull' | 'tall' | 'tilt', { value: number }> & { at: { value: THREE.Vector3 } } }
  const tapes: Strip3[] = [];
  const tapeOf = (text: string, i: number): Strip3 => {
    const c = document.createElement('canvas'), g = c.getContext('2d')!, font = () => { g.font = '720 62px Archivo, Arial, sans-serif'; (g as unknown as { fontStretch: string }).fontStretch = 'condensed'; };
    c.height = 96; font(); const gap = 150, one = Math.min(4000, Math.ceil(g.measureText(text).width) + gap); c.width = one;
    g.fillStyle = '#ffd02b'; g.fillRect(0, 0, one, 96); font(); g.fillStyle = '#1b1600'; g.textBaseline = 'middle'; g.fillText(text, gap / 2, 51, one - gap);
    const m = new THREE.CanvasTexture(c); m.wrapS = THREE.RepeatWrapping; m.anisotropy = 8; m.colorSpace = THREE.SRGBColorSpace;
    const own = { sag: { value: 0.2 + 0.05 * (i % 3) }, fall: { value: 0 }, pull: { value: still ? 1 : 0 }, tall: { value: 0.46 }, tilt: { value: [-0.6, -0.74, -0.52, -0.68][i % 4]! }, at: { value: new THREE.Vector3() } };
    const uniforms = { ...u, ...own, map: { value: m }, repeat: { value: (34 / 0.46) * (96 / one) } };
    const face = new THREE.ShaderMaterial({ uniforms, side: THREE.DoubleSide, vertexShader: `${BAND} void main(){ vec3 p, n; band(p, n); vWorld = p; vNormal = n; vUv = uv; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`,
      fragmentShader: `varying vec2 vUv; varying vec3 vWorld, vNormal; uniform sampler2D map; uniform vec3 light, eye; uniform float repeat, night, sweep, pull; ${HASH} ${shadow}
        void main(){ vec3 n = normalize(vNormal), look = normalize(eye - vWorld); vec3 ink = texture2D(map, vec2(vUv.x * pull * repeat, vUv.y)).rgb; float s = lit(vWorld + n * .05, 7., .004), f = max(dot(n, light), 0.);
          float shine = pow(max(dot(reflect(-light, n), look), 0.), 30.);
          vec3 day = ink * (vec3(.52, .55, .60) + vec3(.85, .80, .70) * f * mix(.35, 1., s)) + shine * .25 * s, dark = ink * (vec3(.42, .40, .38) + .45 * f * mix(.5, 1., s)) + shine * .12;
          float band = exp(-pow((vWorld.x + vWorld.z * .3 - sweep) * .55, 2.)); day += ink * band * .5; dark += ink * band * .8;
          float haze = 1. - exp(-pow(max(length(eye - vWorld) - 10., 0.) * .05, 1.7));
          gl_FragColor = vec4(mix(mix(day, vec3(.86, .885, .90), haze), mix(dark, ${NIGHT}, haze * .7), night), 1.); }` });
    const depthOf = new THREE.ShaderMaterial({ uniforms, side: THREE.DoubleSide, vertexShader: `uniform mat4 sun; varying float z; ${BAND} void main(){ vec3 p, n; band(p, n); vUv = uv; vWorld = p; vNormal = n; gl_Position = sun * vec4(p, 1.); z = gl_Position.z * .5 + .5; }`, fragmentShader: 'varying float z; void main(){ gl_FragColor = vec4(z, 0., 0., 1.); }' });
    const mesh = new THREE.Mesh(tapeGeo, face); mesh.frustumCulled = false; scene.add(mesh);
    return { text, mesh, face, depth: depthOf, going: false, away: false, map: m, own };
  };
  // One tape is always there, far out of sight. It keeps the tape's shaders ready, so the first rule goes up without a hitch.
  const spare = tapeOf('.', 0); spare.own.at.value.set(0, -60, 0);
  const setTapes = (list: Tape[]) => {
    const up = list.filter((t) => t.state === 'up').map((t) => t.text), falling = new Set(list.filter((t) => t.state === 'down').map((t) => t.text));
    for (const t of tapes) if (!up.includes(t.text) || falling.has(t.text)) { if (!t.going) t.away = !falling.has(t.text); t.going = true; }
    for (const text of up) if (!tapes.some((t) => t.text === text && !t.going)) tapes.push(tapeOf(text, tapes.length));
  };
  const moveTapes = (dt: number) => {
    let moving = false;
    // The newest hangs in front. The older ones hang further back, each a clear line above it as the camera sees them.
    const held = tapes.filter((t) => !t.going), wide = shapeOf(w, h) === 'wide', eye = VIEWS[wide ? 'wide' : 'tall'][want?.shot ?? 'front'], low = wide && want?.shot === 'done' ? -0.42 : 0.95;
    held.forEach((t, i) => {
      const k = held.length - 1 - i, z = 6.2 - k * 0.7, far = (eye[2] - z) / (eye[2] - 6.2), to = [k % 2 ? 0.7 : -0.4, eye[1] + (low - eye[1] + k * (low < 0 ? 0.5 : 0.57)) * far, z] as const, a = t.own.at.value;
      if (!a.z) a.set(...to);
      const nx = [near(a.x, to[0], dt, 3), near(a.y, to[1], dt, 3), near(a.z, to[2], dt, 3)] as const; if (Math.abs(nx[2] - to[2]) > 0.004) moving = true; a.set(...nx);
      t.own.pull.value = near(t.own.pull.value, 1, dt, 5); if (t.own.pull.value < 0.997) moving = true; else t.own.pull.value = 1;
    });
    for (let i = tapes.length - 1; i >= 0; i--) { const t = tapes[i]!; if (!t.going) continue; if (t.away && !still) { moving = true; t.own.pull.value = near(t.own.pull.value, 0, dt, 8); if (t.own.pull.value > 0.03) continue; t.own.fall.value = 2; } t.own.fall.value += dt / 0.75; moving = true; if (still || t.own.fall.value > 1.25) { scene.remove(t.mesh); t.face.dispose(); t.depth.dispose(); t.map.dispose(); tapes.splice(i, 1); } }
    return moving;
  };

  // ---------------------------------------------------------------- the receipt in front
  const sheet = document.createElement('canvas'), map = new THREE.CanvasTexture(sheet);
  map.anisotropy = 8; map.minFilter = THREE.LinearMipmapLinearFilter; map.colorSpace = THREE.SRGBColorSpace;
  const su = { ...u, map: { value: map }, high: { value: 1 }, across: { value: 0.5 } };
  const BEND = `uniform float high, across, time, sway;
    void curve(float v, out vec2 q, out float a) { q = vec2(0.); a = 0.; for (int i = 0; i < 24; i++) { float s = (float(i) + .5) / 24. * v;
      a = -.10 + .30 * sin(s * 4.2 + .5) * s + 2.6 * pow(s, 10.) + sway * .03 * sin(time * .5 + s * 3.) * s; q += high * v / 24. * vec2(sin(a), -cos(a)); } }`;
  const vert = (end: string, extra = '') => `varying vec3 vWorld, vNormal; varying vec2 vUv; ${extra} ${BEND}
    void main(){ vec2 q; float a; curve(1. - uv.y, q, a); float roll = position.x * .30; vec3 p = vec3(position.x * across, q.y, q.x - roll * position.x * across * 1.2), n = normalize(vec3(-roll, sin(a), cos(a)));
      vWorld = (modelMatrix * vec4(p, 1.)).xyz; vNormal = normalize(mat3(modelMatrix) * n); vUv = uv; ${end} }`;
  const TEETH = 'float tooth = abs(fract(vUv.x * 26.) - .5) * .011; if (vUv.y < tooth || vUv.y > 1. - tooth) discard;';
  const slipFace = new THREE.ShaderMaterial({ uniforms: su, side: THREE.DoubleSide, vertexShader: vert('gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.);'),
    fragmentShader: `varying vec3 vWorld, vNormal; varying vec2 vUv; uniform sampler2D map; uniform vec3 light, eye; uniform float night; ${HASH} ${shadow}
      float grain(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h21(i), h21(i + vec2(1., 0.)), f.x), mix(h21(i + vec2(0., 1.)), h21(i + 1.), f.x), f.y); }
      void main(){ ${TEETH}
        vec3 look = normalize(eye - vWorld), n = normalize(vNormal); bool back = dot(n, look) < 0.; if (back) n = -n;
        vec3 ink = texture2D(map, vUv).rgb; if (back) ink = vec3(.90);
        float g = grain(vUv * vec2(420., 1100.)) * .5 + grain(vUv * vec2(90., 700.)) * .5; ink *= .965 + .06 * g; n = normalize(n + (g - .5) * .05);
        float f = dot(n, light), s = lit(vWorld + n * .05, 7., .004);
        vec3 day = ink * (mix(vec3(.60, .64, .69), vec3(.84, .88, .93), n.y * .5 + .5) * .50 + vec3(1.12, 1.04, .94) * (max(f, 0.) * .72 + max(-f, 0.) * .4) * mix(.45, 1., s));
        day += pow(max(dot(reflect(-light, n), look), 0.), 18.) * .07 * s;
        float red = smoothstep(.12, .4, ink.r - ink.g);
        vec3 dark = ink * vec3(.50, .52, .55) * (.5 + .75 * max(f, 0.) + .15 * n.y) + red * vec3(.16, .01, .006);
        gl_FragColor = vec4(mix(day, dark, night), 1.); }` });
  const slipDepth = new THREE.ShaderMaterial({ uniforms: su, side: THREE.DoubleSide, vertexShader: vert('gl_Position = sun * vec4(vWorld, 1.); z = gl_Position.z * .5 + .5;', 'uniform mat4 sun; varying float z;'), fragmentShader: `varying vec2 vUv; varying float z; void main(){ ${TEETH} gl_FragColor = vec4(z, 0., 0., 1.); }` });
  const slip = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 16, 90), slipFace); slip.frustumCulled = false; slip.visible = false; scene.add(slip);

  // ---------------------------------------------------------------- light and film
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: small || devicePixelRatio > 1.4 ? 2 : 4 }));
  composer.addPass(new RenderPass(scene, camera));
  const bloom = nightBloom(), spread = bloom.highPassUniforms as Record<string, THREE.IUniform>, film = filmPass();
  composer.addPass(bloom);
  composer.addPass(film);

  // ---------------------------------------------------------------- what is showing
  let want: Showing | null = null, hung: Hung | null = null, slot = new Uint32Array(0), wall: Wall | null = null, goal: Uint32Array | null = null, stray = 0;
  let dirty = true, w = 4, h = 4, frame = 0, resting = false, closed = false, then = 0, fresh = true, painted = 0;
  const now = { view: null as View | null, place: null as Place | null, pan: [0, 0, 0, 0, 0, 0, 0], haul: [0, 0, 0, 0, 0], drop: 0, sweep: 99, key: '', printed: 1, feed: 0, count: 0 };
  const lean = { x: 0, y: 0, toX: 0, toY: 0 };
  let slipKey = '', leaving = false, warm = false;

  const fill = (from: Uint32Array | null, to: Uint32Array) => {
    if (!hung) return;
    const n = hung.order.length;
    hung.order.forEach((o, k) => { cash.setXYZ(slot[k]!, (from ? from[o]! : 0) / hung!.top, to[o]! / hung!.top, o / n); });
    const one = strayShare((want?.stray ?? 0) / hung.top);
    spot.setXYZW(n, ...STRAY, 0); cash.setXYZ(n, strayShare(stray / hung.top), one, one || stray ? -1 : 3); stray = want?.stray ?? 0;
    geo.instanceCount = n + 1; cash.needsUpdate = spot.needsUpdate = true;
  };
  const near = (a: number, b: number, dt: number, speed = 3.4) => (still ? b : a + (b - a) * (1 - Math.exp(-dt * speed)));

  const step = (dt: number) => {
    if (!want) return false;
    const shape = shapeOf(w, h), to = VIEWS[shape][want.shot], at = placeFor(shape, want.shot, h);
    let moving = moveTapes(dt);
    // The camera and the paper start slowly as well as stop slowly, so a new part of the run never begins with a jerk.
    const slide = (a: number[], speed: number[], b: readonly number[], pull: number) => b.map((v, i) => {
      if (still) return v;
      const off = a[i]! - v, push = speed[i]! + pull * off, fade = Math.exp(-pull * dt); speed[i] = (speed[i]! - pull * push * dt) * fade;
      const x = v + (off + push * dt) * fade; if (Math.abs(x - v) > 0.002 || Math.abs(speed[i]!) > 0.01) moving = true; return x;
    });
    now.view = now.view && !fresh ? slide(now.view, now.pan, to, 5.5) as View : [...to];
    now.place = now.place && !fresh ? slide(now.place, now.haul, at, 7.5) as Place : [...at];
    u.night.value = near(u.night.value, want.night ? 1 : 0, dt, 4); if (Math.abs(u.night.value - (want.night ? 1 : 0)) > 0.004) moving = true; else u.night.value = want.night ? 1 : 0;
    if (u.turn.value < 1) { u.turn.value = still ? 1 : Math.min(1, u.turn.value + dt / 0.8); moving = true; }
    const share = wall ? want.tried / Math.max(1, wall.lost.length) : 0;
    u.tried.value = near(u.tried.value, share, dt, share < u.tried.value ? 7 : 6); if (Math.abs(share - u.tried.value) > 0.0005) moving = true; else u.tried.value = share;
    if (now.sweep < 26) { now.sweep += dt * 27; moving = true; } u.sweep.value = now.sweep;
    const [x, y, z, tx, ty, tz, fov] = now.view;
    const t = u.time.value, drift = still ? 0 : 1;
    lean.x = near(lean.x, lean.toX, dt, 2.5); lean.y = near(lean.y, lean.toY, dt, 2.5);
    camera.position.set(x + (Math.sin(t * 0.11) * 0.22 + lean.x) * drift, y + (Math.sin(t * 0.083) * 0.09 - lean.y) * drift, z); camera.fov = fov; camera.lookAt(tx, ty, tz); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    u.eye.value.copy(camera.position);
    // The receipt comes down from above and goes back up the same way.
    const goalDrop = want.slip && !leaving ? 1 : 0;
    now.drop = near(now.drop, goalDrop, dt, goalDrop ? 5 : 8); if (Math.abs(now.drop - goalDrop) > 0.002) moving = true;
    if (leaving && now.drop < 0.03) { leaving = false; reprint(); }
    slip.visible = now.drop > 0.01 && sheet.width > 0 && Boolean(slipKey);
    if (slip.visible) {
      const [px, low, , off, face] = now.place;
      const ray = (a: number, b: number) => { const d = new THREE.Vector3(a * 2 - 1, 1 - b * 2, 0.5).unproject(camera).sub(camera.position); return d.multiplyScalar(off / -d.z).add(camera.position); };
      // The paper always has the same width on screen. A long one runs off the top, and feeds up as it prints.
      const ratioOf = sheet.height / sheet.width, wideAt = paperWidth(shape, want.shot, now.place, ratioOf, w, h), highPx = Math.min(wideAt * ratioOf, h * 1.75), share = highPx / h;
      const over = Math.max(0, share - low + 0.04), feed = Math.min(over, Math.max(0, (1 - now.printed) * share - (low < 0.75 ? 0.12 : 0.2)));
      now.feed = near(now.feed, feed, dt, 6); if (Math.abs(now.feed - feed) > 0.002) moving = true;
      const lowNow = low + now.feed - (1 - ease(Math.min(1, now.drop))) * (share + 0.3);
      const bottom = ray(px, lowNow), top = ray(px, lowNow - share), high = top.y - bottom.y;
      su.high.value = high; su.across.value = high / ratioOf; slip.position.set(bottom.x, bottom.y + high * 0.985, bottom.z); slip.rotation.y = face;
    }
    u.calm.value = near(u.calm.value, goal && !redOf(goal) ? 1 : 0, dt, 1.6);
    glow.value = near(glow.value, goal && redOf(goal) ? 1 : 0, dt);
    bloom.enabled = u.night.value > 0.02 || !warm; bloom.strength = u.night.value * 0.13; bloom.threshold = 1.1; spread.night!.value = u.night.value; film.uniforms.night!.value = u.night.value;
    fresh = false;
    return moving;
  };
  let redFor: Uint32Array | null = null, redIs = false;
  const redOf = (l: Uint32Array) => { if (l !== redFor) { redFor = l; redIs = l.some((x) => x > 0); } return redIs; };

  let shades = 0;
  const paint = (busy: boolean) => {
    renderer.setClearColor(new THREE.Color(0.845, 0.875, 0.895).lerp(new THREE.Color(0.01, 0.014, 0.02), u.night.value), 1);
    const back = renderer.getClearColor(new THREE.Color()).clone();
    // Shadows are soft, so they can be a frame or two behind.
    if (dirty || shades++ % LEVELS[level]![busy ? 'busy' : 'quiet'] === 0) {
    floor.visible = false; strips.material = depth; slip.material = slipDepth; spare.mesh.material = spare.depth; for (const t of tapes) t.mesh.material = t.depth;
    renderer.setRenderTarget(shade); renderer.setClearColor(0xffffff, 1); renderer.clear(); renderer.render(scene, camera);
    floor.visible = true; strips.material = paper; slip.material = slipFace; spare.mesh.material = spare.face; for (const t of tapes) t.mesh.material = t.face;
    }
    renderer.setRenderTarget(null); renderer.setClearColor(back, 1);
    composer.render();
    // The first picture runs every step once, the night's glow too, so nothing has to be set up in the middle of a run.
    if (hung) warm = true;
  };
  const reprint = () => {
    const s = want?.slip;
    if (!s) { slipKey = ''; return; }
    const was = [sheet.width, sheet.height].join();
    now.printed = print(s, sheet).upTo;
    if (was !== [sheet.width, sheet.height].join()) map.dispose();
    map.needsUpdate = true; if (slipKey !== s.id) { now.drop = still ? 1 : 0; now.feed = 0; } slipKey = s.id;
  };

  const loop = (t: number) => {
    if (closed || resting) { frame = 0; return; }
    const gap = then ? t - then : 16, dt = Math.min(0.05, gap / 1000); then = t;
    const busy = step(dt); if (!still) u.time.value += dt;
    const leaning = Math.abs(lean.x - lean.toX) + Math.abs(lean.y - lean.toY) > 0.02;
    if (dirty || isDue(t, painted, busy || leaning)) { paint(busy); dirty = false; painted = t; }
    // A device that can't keep up gets a lighter picture, and in the end the flat drawing.
    const can = keepUp(gap, level < LEVELS.length - 1);
    if (can === 'stop') { closed = true; frame = 0; onSlow(); return; }
    if (can === 'less' || can === 'back') { level += can === 'less' ? 1 : -1; fold(); size(w, h); }
    frame = still && !busy ? 0 : requestAnimationFrame(loop);
  };
  const wake = () => { dirty = true; if (!frame && !closed && !resting) { then = 0; frame = requestAnimationFrame(loop); } };
  function size(nw: number, nh: number) {
    w = Math.max(4, nw); h = Math.max(4, nh);
    const ratio = Math.max(0.75, sharpness(w, h, small) * LEVELS[level]!.dots);
    renderer.setPixelRatio(ratio); renderer.setSize(w, h, false); composer.setPixelRatio(ratio); composer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); wake();
    // A new size wipes the picture, so it is drawn again before anyone can see the gap.
    if (want && !closed) { step(0); paint(true); dirty = false; }
  }

  return {
    show(s) {
      const before = want; want = s;
      if (s.wall !== wall) {
        wall = s.wall; hung = wall ? hang(wall) : null; goal = null; geo.instanceCount = 0; u.tried.value = 0;
        // The nearest paper is drawn first, so what it hides costs nothing.
        slot = new Uint32Array(hung?.spots.length ?? 0); [...slot.keys()].sort((a, b) => hung!.spots[b]!.z - hung!.spots[a]!.z).forEach((k, i) => { slot[k] = i; });
        hung?.spots.forEach((p, k) => spot.setXYZW(slot[k]!, p.x, p.z, p.seed, p.far));
      }
      if (hung && s.lost && (s.lost !== goal || s.stray !== before?.stray)) { fill(goal, s.lost); u.turn.value = goal && !still ? 0 : 1; if (!goal && !still) u.turn.value = 0; goal = s.lost; }
      setTapes(s.tapes ?? []);
      if (s.proven && s.proven !== before?.proven) now.sweep = still ? 99 : -22;
      if (s.slip?.id !== before?.slip?.id || !slipKey) { if (slipKey && now.drop > 0.03 && !still) leaving = true; else reprint(); } else if (s.slip && s.slip.step !== before?.slip?.step && !leaving) reprint();
      wake();
    },
    size,
    at(x, y) {
      if (!hung || !goal) return null;
      const p = new THREE.Vector3(); let best = -1, close = 26 ** 2;
      const deep = new THREE.Vector3();
      hung.spots.forEach((s, k) => {
        const o = hung!.order[k]!, share = goal![o]! / hung!.top, low = TOP - 1 - (share ? 0.15 + 4.6 * share ** 1.35 : 0);
        for (const v of [low + 0.15, (TOP + low) / 2]) {
          p.set(s.x, v, s.z); deep.copy(p).project(camera);
          const d = ((deep.x + 1) / 2 * w - x) ** 2 + ((1 - deep.y) / 2 * h - y) ** 2 + camera.position.distanceToSquared(p) * 0.6;
          if (d < close) { close = d; best = o; }
        }
      });
      return best < 0 ? null : best;
    },
    lean(x, y) { lean.toX = x * 1.7; lean.toY = y * 0.7; },
    rest(on) { resting = on; if (!on) wake(); },
    close() { closed = true; cancelAnimationFrame(frame); geo.dispose(); sheets.forEach((g) => g.dispose()); shade.dispose(); map.dispose(); composer.dispose(); renderer.dispose(); },
  };
}
