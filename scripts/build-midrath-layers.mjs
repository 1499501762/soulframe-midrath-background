// Rebuild the static scene textures from the 3840×2160 HDR login recording.
// Usage: node scripts/build-midrath-layers.mjs <video.mp4>   (FFmpeg + libwebp)
// Cloud-only: node scripts/build-midrath-layers.mjs --clouds-only [phase] [suffix]
// A suffix (for example 2) writes Midrath-Clouds2.webp for the second time phase.
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const directory = resolve(import.meta.dirname, '../assets/midrath');
const source = process.argv[2];
if (!source) throw new Error('Pass the original HDR clip as the first argument');
mkdirSync(directory, { recursive: true });
const ffmpeg = (args, input) =>
  execFileSync('ffmpeg', ['-v', 'error', ...args], { maxBuffer: 48 << 20, input });
const cloudsOnly = source === '--clouds-only';
const cloudPhase = Number(process.argv[3] || 0);
const cloudSuffix = process.argv[4] || '';
const frame = cloudsOnly
  ? null
  : ffmpeg([
      '-ss',
      '0.15',
      '-i',
      source,
      '-vf',
      'zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=mobius:desat=1.2:peak=5,zscale=t=bt709:m=bt709:r=tv,format=yuv420p,scale=2560:1440',
      '-frames:v',
      '1',
      '-pix_fmt',
      'rgb24',
      '-f',
      'rawvideo',
      '-',
    ]);
const sat = (v) => Math.max(0, Math.min(v, 1));
function smooth(v) {
  v = sat(v);
  return v * v * (3 - 2 * v);
}
function texture(name, w, h, pixel) {
  const buf = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const [r, g, b, a] = pixel(x, y);
      const i = 4 * (x + y * w);
      if (a <= 0) continue;
      buf[i] = Math.round(r);
      buf[i + 1] = Math.round(g);
      buf[i + 2] = Math.round(b);
      buf[i + 3] = Math.round(255 * sat(a));
    }
  ffmpeg(
    [
      '-f',
      'rawvideo',
      '-pixel_format',
      'rgba',
      '-video_size',
      w + 'x' + h,
      '-i',
      '-',
      '-frames:v',
      '1',
      ...(name === 'Thistles' ? ['-vf', 'scale=280:332:flags=lanczos'] : []),
      '-c:v',
      'libwebp',
      '-quality',
      name === 'Rest' ? '88' : '78',
      '-compression_level',
      '6',
      '-y',
      resolve(directory, 'Midrath-' + (name === 'Clouds' && cloudSuffix ? 'Clouds' + cloudSuffix : name) + '.webp'),
    ],
    buf
  );
}
// Coordinates in a 1280×720 guide. Only sample known clear areas, never the sign-in form.
function sample(x, y) {
  if ((x >= 842 && x < 1080) || (x >= 730 && x < 1184 && y < 414) || y >= 658)
    throw new Error('UI exclusion zone');
  const i = 3 * (Math.floor(x * 2) + Math.floor(y * 2) * 2560);
  return [frame[i], frame[i + 1], frame[i + 2]];
}
function profile(points, x) {
  const i = points.findIndex((p) => p[0] >= x);
  if (i <= 0) return points[0][1];
  const [x0, y0] = points[i - 1],
    [x1, y1] = points[i];
  return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
}
const edge = [
  [0, 225],
  [95, 234],
  [120, 205],
  [155, 185],
  [164, 171],
  [179, 190],
  [245, 201],
  [284, 230],
  [292, 238],
  [298, 148],
  [325, 143],
  [330, 250],
  [337, 286],
  [353, 273],
  [384, 247],
  [399, 216],
  [445, 202],
  [476, 244],
  [501, 270],
  [475, 317],
  [481, 391],
  [469, 430],
  [488, 403],
  [513, 358],
  [529, 356],
  [531, 391],
  [545, 393],
  [562, 410],
  [582, 449],
  [604, 466],
  [624, 441],
  [622, 393],
  [629, 398],
  [651, 439],
  [659, 455],
  [678, 454],
  [701, 447],
  [730, 446],
  [778, 445],
  [810, 450],
  [842, 461],
];
if (!cloudsOnly)
  texture('Rest', 1684, 1056, (i, j) => {
    const x = i / 2,
      y = 130 + j / 2;
    if (x >= 730 && y < 414) return [0, 0, 0, 0];
    const [r, g, b] = sample(x, y);
    // Fine high-contrast edges against the bright sky. Feather into the meadow at the rear.
    const horizon = profile(edge, x);
    const key = x < 454 ? 218 : x < 495 ? 174 : x < 575 ? 151 : 119;
    const matte = smooth((key - g) / 39);
    const depth = smooth((y - horizon - 18) / 18);
    let a = smooth((y - horizon + 1) / 2) * (matte + (1 - matte) * depth);
    if (y < 290 && x < 355) a *= smooth((221 - g) / 50);
    if (x > 117 && x < 167 && y < 217) a *= smooth((y - 214 + (x - 120) * 0.4) / 4);
    if (x > 313 && x < 345 && y < 292) a *= smooth((321 - x - (y - 164) * 0.13) / 2);
    if (x > 451 && x < 604 && y < 432) a *= smooth((180 - g) / 32);
    if (x > 783 && y < 546) a *= smooth((822 - x - (y - 501) ** 2 * 0.012) / 3);
    if (x > 273 && x < 294 && y < 266) a *= smooth((y - 224 - (x - 274) * 1.4) / 4);
    if (x >= 602 && x <= 666 && y < 468)
      a *= smooth(
        (y -
          profile(
            [
              [602, 466],
              [619, 449],
              [623, 396],
              [640, 418],
              [650, 446],
              [666, 461],
            ],
            x
          ) +
          1) /
          2
      );
    if (x > 770 && y >= 546) a *= smooth((840 - x) / 62);
    if (x > 601 && x < 677 && y < 470) a *= smooth((128 - g) / 30);
    a *= smooth((842 - x) / 39) * smooth((658 - y) / 24);
    return [r, g, b, a];
  });
if (!cloudsOnly)
  texture('Thistles', 400, 474, (i, j) => {
    const x = 1080 + i / 2,
      y = 421 + j / 2;
    const [r, g, b] = sample(x, y);
    const petal = smooth((r - g - 16) / 42) * smooth((b - g + 15) / 32);
    const stem = smooth((122 - 0.09 * (x - 1080) - g) / 42);
    const a = mix(Math.max(petal, stem), 1, smooth((y - 506) / 56));
    return [r, g, b, a * smooth(i / 67) * smooth(j / 60) * smooth((474 - j) / 50)];
  });

// Periodic fractal noise. Baking it here keeps the browser's hot path down to drawImage.
let seed = 802;
const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
function mix(a, b, u) {
  return a + (b - a) * u;
}
const octaves = Array.from({ length: 8 }, (_, k) => {
  const n = 6 << k,
    m = n,
    map = Float32Array.from({ length: n * m }, rand);
  return (u, v) => {
    const x = u * n,
      y = v * m,
      xi = Math.floor(x),
      yi = Math.floor(y);
    const tx = smooth(x - xi),
      ty = smooth(y - yi);
    const at = (i, j) => map[((i + n) % n) + ((j + m) % m) * n];
    return mix(mix(at(xi, yi), at(xi + 1, yi), tx), mix(at(xi, yi + 1), at(xi + 1, yi + 1), tx), ty);
  };
});
function density(u, v) {
  const du = octaves[2](u, v) * 0.043,
    dv = octaves[3](u, v) * 0.025;
  let f = 0;
  for (let i = 0; i < octaves.length; i++) {
    // Each time phase shears the octaves by a different amount, so the cloud
    // field evolves instead of rigidly translating.
    const uu = u + du + cloudPhase * i * 0.021,
      vv = v + dv + cloudPhase * i * 0.013;
    f += (octaves[i](uu, vv) - 0.5) * 0.585 ** i;
  }
  return f;
}
texture('Clouds', 448, 168, (x, y) => {
  const u = x / 448,
    v = y / 168;
  const f = density(u, v);
  const shadow = density(u - 0.009, v - 0.032);
  const light = Math.round(163 + 79 * sat(0.52 + (f - shadow) * 1.63 - f * 0.55));
  return [light, light, light, smooth((f + 0.183) * 2.17) * smooth(y / 34) * smooth((168 - y) / 43)];
});
