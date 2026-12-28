/** The same room without 3D graphics: same places, same camera, drawn once per change with a plain canvas. */
import type { Picture, Showing } from './scene';
import { extraLength, fairLength, hang, paperWidth, placeFor, shapeOf, TOP, VIEWS, type Hung, type View } from './layout';
import { print } from './slip';
import type { Wall } from '../wall-types';

type RGB = [number, number, number];
const mix = (a: RGB, b: RGB, t: number): string => `rgb(${a.map((v, i) => Math.round(v + (b[i]! - v) * t)).join(' ')})`;
const DAY: RGB = [236, 240, 243], NIGHT: RGB = [17, 21, 27];

/** Turns a place in the room into a place on the picture. */
function lens([x, y, z, tx, ty, tz, fov]: View, w: number, h: number) {
  const unit = (v: number[]) => { const l = Math.hypot(...v); return v.map((a) => a / l); };
  const cross = (a: number[], b: number[]) => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
  const f = unit([tx - x, ty - y, tz - z]), r = unit(cross(f, [0, 1, 0])), up = cross(r, f), k = h / 2 / Math.tan((fov * Math.PI) / 360);
  return (px: number, py: number, pz: number): [number, number, number] => {
    const d = [px - x, py - y, pz - z], dot = (a: number[]) => d[0]! * a[0]! + d[1]! * a[1]! + d[2]! * a[2]!, away = dot(f);
    return [w / 2 + (dot(r) / away) * k, h / 2 - (dot(up) / away) * k, away];
  };
}

export function drawFlat(canvas: HTMLCanvasElement): Picture {
  const g = canvas.getContext('2d')!, sheet = document.createElement('canvas');
  let want: Showing | null = null, wall: Wall | null = null, hung: Hung | null = null, deep: number[] = [], w = 4, h = 4, due = 0;
  const view = () => VIEWS[shapeOf(w, h)][want!.shot];
  const draw = () => {
    due = 0;
    if (!want) return;
    const dpr = Math.min(2, devicePixelRatio), ground = want.night ? NIGHT : DAY;
    canvas.width = w * dpr; canvas.height = h * dpr; g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = mix(ground, ground, 0); g.fillRect(0, 0, w, h);
    const at = lens(view(), w, h), k = h / 2 / Math.tan((view()[6] * Math.PI) / 360);
    const strip = (x: number, z: number, seed: number, share: number) => {
      const [sx, sy, away] = at(x, TOP, z), fair = fairLength(seed), extra = extraLength(share);
      if (away < 1) return;
      const wide = (0.05 + 0.04 * Math.abs(Math.sin(seed * 9))) / away * k, one = k / away, haze = 1 - Math.exp(-((Math.max(away - 8, 0) * 0.075) ** 1.6));
      if (sx < -wide || sx > w + wide) return;
      const shine = 0.35 + 0.65 * Math.abs(Math.sin(seed * 5.1)), white: RGB = want!.night ? [70 * shine, 82 * shine, 96 * shine] : [150 + 100 * shine, 158 + 94 * shine, 166 + 88 * shine];
      const lean = Math.sin(seed * 13) * 0.05 * one;
      const piece = (from: number, to: number, c: RGB) => { g.fillStyle = mix(c, ground, haze); g.beginPath(); g.moveTo(sx, sy + from * one); g.lineTo(sx + wide, sy + from * one); g.lineTo(sx + wide + lean * (to - from), sy + to * one); g.lineTo(sx + lean * (to - from), sy + to * one); g.fill(); };
      piece(0, fair, white);
      if (extra) piece(fair, fair + extra, want!.night ? [235, 70 * shine, 45 * shine] : [140 + 95 * shine, 22 + 30 * shine, 20 + 22 * shine]);
    };
    if (hung && want.lost) for (const i of deep) { const o = hung.order[i]!; if (o < want.tried) strip(hung.spots[i]!.x, hung.spots[i]!.z, hung.spots[i]!.seed, want.lost[o]! / hung.top); }
    if (hung && want.stray) strip(-1.7, 5.6, 71.3, Math.min(1.12, want.stray / hung.top));
    (want.tapes ?? []).filter((t) => t.state === 'up').reverse().forEach((t, i, all) => {
      // The oldest first, so the newest is in front. Each keeps a row of its own, so all of them can be read.
      const back = all.length - 1 - i, [x0, base0, d0] = at(-15, 0.95, 6.2), [x1, base1] = at(15, 0.95, 6.2), high = Math.min((0.46 * k) / d0, h * 0.075), mid = h * (shapeOf(w, h) === 'wide' ? 0.36 : 0.4) - back * high * 1.14, tilt = (base1 - base0) / 2, y0 = mid - tilt, y1 = mid + tilt;
      g.save(); g.translate(x0, y0); g.rotate(Math.atan2(y1 - y0, x1 - x0)); g.fillStyle = want!.night ? '#d9ac1e' : '#ffd02b'; g.fillRect(-60, -high / 2, x1 - x0 + 120, high);
      g.fillStyle = '#1b1600'; g.font = `720 ${high * 0.62}px Archivo, Arial, sans-serif`; g.textBaseline = 'middle'; for (let x = high; x < x1 - x0; x += g.measureText(t.text).width + high * 1.5) g.fillText(t.text, x, high * 0.04); g.restore();
    });
    if (want.slip) {
      print(want.slip, sheet);
      const shape = shapeOf(w, h), at = placeFor(shape, want.shot, h), [px, low] = at, long = sheet.height / sheet.width, across = paperWidth(shape, want.shot, at, long, w, h), high = across * long;
      g.save(); g.shadowColor = 'rgb(10 20 30 / .35)'; g.shadowBlur = 40; g.shadowOffsetY = 18; g.transform(1, -0.035, 0, 1, px * w - across / 2, low * h - high + 8); g.drawImage(sheet, 0, 0, across, high); g.restore();
    }
  };
  const soon = () => { if (!due) due = requestAnimationFrame(draw); };
  return {
    show(s) {
      want = s;
      if (s.wall !== wall) { wall = s.wall; hung = wall ? hang(wall) : null; deep = hung ? hung.spots.map((_, i) => i).sort((a, b) => hung!.spots[a]!.z - hung!.spots[b]!.z) : []; }
      soon();
    },
    size(a, b) { w = a; h = b; soon(); },
    at(x, y) {
      if (!hung || !want?.lost) return null;
      const see = lens(view(), w, h); let best: number | null = null, close = 24 ** 2;
      hung.spots.forEach((s, i) => { const o = hung!.order[i]!, [a, b] = see(s.x, TOP - fairLength(s.seed) - extraLength(want!.lost![o]! / hung!.top) + 0.15, s.z), d = (a - x) ** 2 + (b - y) ** 2; if (d < close) { close = d; best = o; } });
      return best;
    },
    lean() {}, rest() {}, close() { cancelAnimationFrame(due); },
  };
}
