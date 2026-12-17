// Fixed-camera 3840x2160 recordings. Sample the perched bird, exhalation and rotor.
// The first 11.4s return to the initial pose. A 48px cell includes feather tips
// and the pin. Draw the original action without decoding video on the client.
import { execFileSync } from 'node:child_process';
import { feather } from './midrath-feather.mjs';
import { resolve } from 'node:path';
const [perch, mill] = process.argv.slice(2);
if (!perch || !mill) throw new Error('Pass the bird and full windmill recordings');
const run = (args, input) => execFileSync('ffmpeg', ['-v', 'error', ...args], { input, maxBuffer: 64 << 20 });
const clamp = (x) => Math.max(0, Math.min(1, x));
const smooth = (x) => {
  x = clamp(x);
  return x * x * (3 - 2 * x);
};
const n = 114,
  cell = 48,
  w = 12 * cell + 64,
  h = 10 * cell + 3 * 64;
const pixels = Buffer.alloc(w * h * 4);
const frames = run([
  '-i',
  perch,
  '-vf',
  'fps=10,crop=240:198:1428:1014',
  '-frames:v',
  String(n),
  '-pix_fmt',
  'rgb24',
  '-f',
  'rawvideo',
  '-',
]);
if (frames.length !== 240 * 198 * 3 * n) throw new Error('Missing bird frames');
for (let f = 0; f < n; f++) {
  const offset = f * 240 * 198 * 3;
  const at = (x, y) => offset + (x + 240 * y) * 3;
  // Anchor all poses to the same point on the curved knee armour.
  const levels = [];
  for (let x = 123; x < 143; x++) {
    let y = 148;
    while (y < 167 && frames[at(x, y) + 1] > 54) y++;
    levels.push(y);
  }
  const dy = levels.sort((a, b) => a - b)[10] - 161;
  const mask = new Uint8Array(240 * 198);
  const key = (x, y) => {
    let p = at(x, y + dy);
    return frames[p] - frames[p + 2];
  };
  for (let y = 39; y < 174; y++)
    for (let x = 52; x < 188; x++) {
      if (y < 77 && (x < 94 || x > 156)) continue;
      if (y < 98 && x < 88) continue;
      if (y < 122 && x < 72) continue;
      const foot = 161 + 0.0029 * (x - 128) ** 2;
      if (y > foot + 1) continue;
      if (y > 151 && x > 143) continue;
      const p = at(x, y + dy),
        green = frames[p + 1];
      const red = key(x, y);
      const pin = x > 94 && x < 169 && y < 106;
      const feet = x > 102 && x < 134 && y >= 144;
      const dark = pin || feet || (x >= 139 && y < 132);
      mask[x + y * 240] = +(red > (y < 85 ? 17 : 19) || (dark && green < (feet ? 77 : 59)));
    }
  const start = (f % 12) * cell + Math.floor(f / 12) * cell * w;
  for (let y = 0; y < cell; y++)
    for (let x = 0; x < cell; x++) {
      let r = 0,
        g = 0,
        b = 0,
        a = 0;
      for (let j = 0; j < 3; j++)
        for (let i = 0; i < 3; i++) {
          const sx = x * 3 + i + 48,
            sy = y * 3 + j + 30,
            pos = sy * 240 + sx,
            p = at(sx, sy + dy);
          let hit = 0;
          for (let v = -2; v <= 2; v++) for (let u = -2; u <= 2; u++) hit += mask[pos + u + v * 240];
          const alpha = smooth((hit + mask[pos] * 7 - 3) / 17);
          r += frames[p] * alpha;
          g += frames[p + 1] * alpha;
          b += frames[p + 2] * alpha;
          a += alpha;
        }
      if (a < 0.72) continue;
      const k = 4 * (start + x + w * y);
      pixels[k] = Math.min(255, (r * 1.64) / a + 6);
      pixels[k + 1] = Math.min(255, (g * 1.6) / a + 5);
      pixels[k + 2] = Math.min(255, (b * 1.5) / a + 4);
      pixels[k + 3] = (Math.round((a * 7) / 9) * 255) / 7;
    }
}
// At 4.5s the upper vane is silhouetted against the sky. Undo the
// foreshortening and remove the smoke gradient using the sky beside the spar.
const sail = run([
  '-ss',
  '4.5',
  '-i',
  mill,
  '-vf',
  'crop=100:236:2650:610',
  '-frames:v',
  '1',
  '-pix_fmt',
  'gray',
  '-f',
  'rawvideo',
  '-',
]);
const gray = (x, y) =>
  sail[100 * y + Math.floor(x)] * (1 - (x % 1)) + sail[100 * y + Math.floor(x) + 1] * (x % 1);
for (let j = 0; j < 208; j++)
  for (let i = 0; i < 64; i++) {
    const u = i - 10,
      v = j - 202,
      sy = Math.round(230 + v - 0.14 * u);
    if (sy < 31 || sy > 230 || u < -7 || u > 42 || v > 0 || (v > -47 && u > 6)) continue;
    const pole = 40 + 0.017 * v;
    const bg = gray(pole - 7, sy);
    const right = sy < 158 ? gray(pole + 28, sy) : bg;
    const sky = bg + (right - bg) * clamp((u + 8) / 50);
    const amount = clamp((sky - gray(pole + 0.65 * u, sy) - 3) / 74);
    const alpha = amount * smooth((-v - 2) / 4) * smooth((v + 201) / 8);
    if (alpha < 0.04) continue;
    const k = 4 * (576 + i + j * w);
    pixels[k] = 36;
    pixels[k + 1] = 34;
    pixels[k + 2] = 32;
    pixels[k + 3] = (Math.round(alpha * 31) * 255) / 31;
  }
feather(pixels, w, 480, 0.74, 0.13);
// Quantize only after filtering so the feather edges stay soft in the atlas.
for (let i = 3; i < pixels.length; i += 4) pixels[i] = (Math.round((pixels[i] * 31) / 255) * 255) / 31;
// Isolate one exhalation from changes in the luminance of the dark coat.
// The 0.9s inhalation supplies the baseline. Suppress drifting sparks and
// moving cloth at the margins. Keep a transparent gutter between cells.
const mist = run([
  '-i',
  perch,
  '-vf',
  'fps=15,crop=240:192:1224:936,scale=80:64:flags=area,format=gray',
  '-frames:v',
  '39',
  '-f',
  'rawvideo',
  '-',
]);
const stride = 80 * 64;
if (mist.length !== 39 * stride) throw new Error('Missing breath frames');
for (let f = 0; f < 24; f++) {
  const offset = ((480 + 64 * Math.floor(f / 8)) * w + 80 * (f % 8)) * 4;
  const vapor = Buffer.alloc(4 * stride);
  for (let y = 5; y < 59; y++)
    for (let x = 7; x < 72; x++) {
      const k = y * 80 + x;
      const delta = mist[(f + 15) * stride + k] - mist[13 * stride + k];
      const edge =
        smooth((y - 9) / 10) * smooth((59 - y) / 13) * smooth((x - 8) / 16) * smooth((69 - x) / 17);
      const opacity = edge * clamp((delta - 2) / 58) * smooth((f + 1) / 4) * smooth((24 - f) / 6);
      vapor[4 * k + 3] = Math.round(opacity * 255);
    }
  feather(vapor, 80, 64, 2.15);
  for (let k = 0; k < stride; k++) {
    const p = offset + 4 * (Math.floor(k / 80) * w + (k % 80));
    pixels[p] = 173;
    pixels[p + 1] = 215;
    pixels[p + 2] = 238;
    pixels[p + 3] = Math.min(255, Math.round(vapor[4 * k + 3] / 8) * 8);
  }
}
run(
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
    '-c:v',
    'libwebp',
    '-quality',
    '69',
    '-compression_level',
    '6',
    '-y',
    resolve(import.meta.dirname, '../assets/midrath/winter/Midrath-Winter-Motion.webp'),
  ],
  pixels
);
