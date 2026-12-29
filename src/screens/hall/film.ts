/** What both 3D pictures share: the same noise, the same soft shadows, and the same last pass over the finished frame. */
import * as THREE from 'three';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

export const HASH = `
float h11(float p){ p = fract(p * .1031); p *= p + 33.33; p *= p + p; return fract(p); }
float h21(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }`;

export const SHADOW = (taps: number) => `
uniform sampler2D shade; uniform mat4 sun; uniform float texel;
float lit(vec3 w, float soft, float bias) {
  vec3 s = (sun * vec4(w, 1.)).xyz * .5 + .5; if (s.x < 0. || s.x > 1. || s.y < 0. || s.y > 1.) return 1.;
  float a = h21(gl_FragCoord.xy) * 6.283, sum = 0.;
  for (int i = 0; i < ${taps}; i++) { float r = sqrt((float(i) + .5) / ${taps}.) * soft; a += 2.39996; sum += step(s.z - bias, texture2D(shade, s.xy + vec2(cos(a), sin(a)) * r * texel).r); }
  return sum / ${taps}.;
}`;

export const DAY = 'vec3(.845, .875, .895)', NIGHT = 'vec3(.010, .014, .020)';

export function nightBloom(): UnrealBloomPass {
  const bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.1, 0.45, 1);
  // By night only what glows red spreads its light. White paper has no light of its own.
  // Its glow is soft, so a quarter of the pixels is plenty.
  const full = bloom.setSize.bind(bloom); bloom.setSize = (w, h) => full(Math.ceil(w / 2), Math.ceil(h / 2));
  const spread = bloom.highPassUniforms as Record<string, THREE.IUniform>; spread.night = { value: 0 };
  bloom.materialHighPassFilter.fragmentShader = `uniform sampler2D tDiffuse; uniform float luminosityThreshold, night; varying vec2 vUv;
    void main(){ vec4 c = texture2D(tDiffuse, vUv); float bright = dot(c.rgb, vec3(.299, .587, .114)), red = max(c.r - max(c.g, c.b) * 1.6, 0.);
      gl_FragColor = c * mix(smoothstep(luminosityThreshold, luminosityThreshold + .2, bright), smoothstep(.12, .7, red), night); }`;
  return bloom;
}

/** `edge` is where day meets night on the screen, from left (0) to right (1), for a picture that holds both. */
export function filmPass(): ShaderPass {
  return new ShaderPass({ uniforms: { tDiffuse: { value: null }, night: { value: 0 }, edge: { value: -9 } },
    vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: `varying vec2 v; uniform sampler2D tDiffuse; uniform float night, edge; ${HASH}
      vec3 curve(vec3 x){ return clamp((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0., 1.); }
      void main(){ vec3 c = texture2D(tDiffuse, v).rgb; float dark = night * smoothstep(edge - .16, edge + .16, v.x);
        c = mix(min(c, 1.35) / (1. + max(c - .8, 0.) * .5), curve(c * 1.15), dark);
        c = pow(clamp(c, 0., 1.), vec3(1. / 2.2)) + (h21(gl_FragCoord.xy) - .5) * mix(.016, .026, dark); gl_FragColor = vec4(c, 1.); }` });
}

/** For taking pictures on a computer that draws 3D in software: `?deep` in the address keeps the 3D on however slow it is. */
export const KEEP = new URLSearchParams(location.search).has('deep');
/** Turned off for the whole page once one picture couldn't keep up. */
let able = true;
/** Software drawing would freeze the page, so the browser is asked to say no instead. */
export const CONTEXT = { antialias: false, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: !KEEP } as const;

/** Some browsers say yes and draw in software all the same. Throws when this device should get the flat drawing. */
export function mustBeQuick(renderer: THREE.WebGLRenderer): void {
  const gl = renderer.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info');
  if (KEEP || (able && !/swiftshader|llvmpipe|software|basic render/i.test(String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER))))) return;
  renderer.dispose();
  throw new Error('3D would be too slow here');
}

/** The sharpest a picture may be: twice the page's own pixels, and never more of them than a laptop can shade in time. */
export const sharpness = (w: number, h: number, small: boolean) => Math.min(devicePixelRatio, small ? 1.75 : 2, Math.max(1, Math.sqrt((small ? 1.4e6 : 3.2e6) / (w * h))));

let scrolled = -1e4;
addEventListener('scroll', () => { scrolled = performance.now(); }, { passive: true, capture: true });
/** At most 60 pictures a second, half that when nothing but the paper moves, and none of those while the page itself is moving. */
export function isDue(t: number, painted: number, busy: boolean): boolean {
  const scrolling = performance.now() - scrolled < 150;
  return t - painted > (busy && !scrolling ? 13 : busy || !scrolling ? 30 : Infinity);
}

/**
 * Watches the time between frames. `less` asks for a lighter picture and `stop` for the flat drawing. `back` says the last step
 * down changed nothing: some devices show 30 pictures a second to save power, and fewer pixels would only blur them.
 */
export function pace(): (gap: number, canShrink: boolean) => 'fine' | 'less' | 'back' | 'stop' {
  let frames = 0, mean = 0, crawl = 0, was = 0, settled = false;
  return (gap, canShrink) => {
    if (KEEP || ++frames < 4) return 'fine';
    crawl = gap > 250 ? crawl + 1 : Math.max(0, crawl - 0.4);
    if (crawl >= 4) { able = false; return 'stop'; }
    if (gap > 1000) return 'fine';
    mean = frames === 4 ? gap : mean * 0.9 + gap * 0.1;
    if (frames < 26 || mean < 24) return 'fine';
    const slow = mean; frames = 0;
    if (was && slow > was * 0.88 && slow < 45) { settled = true; was = 0; return 'back'; }
    if (canShrink && !settled) { was = slow; return 'less'; }
    if (slow < 60) return 'fine';
    able = false;
    return 'stop';
  };
}
