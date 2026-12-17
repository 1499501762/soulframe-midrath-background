// Build a sky-free landscape from the 18.46 s fixed-camera 4K SDR windmill shot.
// The world guide is 1440 x 810. Only the horizon is read, excluding compass and player.
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
const clip = process.argv[2];
if (process.argv.includes('--winter'))
  throw new Error('Use build-midrath-winter-grove.mjs with the complete windmill recording');
const dir = resolve(import.meta.dirname, '../assets/midrath');
mkdirSync(dir, { recursive: true });
if (!clip) throw new Error('Pass the windmill recording as the first argument');
const width = 1920,
  height = 1120,
  stride = width * height;
const samples = execFileSync(
  'ffmpeg',
  [
    '-loglevel',
    'error',
    '-i',
    clip,
    '-vf',
    'fps=1,scale=2304:1296,crop=1920:1120:384:160,format=gray',
    '-frames:v',
    '15',
    '-f',
    'rawvideo',
    '-',
  ],
  { maxBuffer: 40 << 20 }
);
if (samples.length !== stride * 15) throw new Error('Need 15 seconds of the fixed camera');
const clamp = (x) => Math.max(0, Math.min(1, x));
const smooth = (t) => {
  t = clamp(t);
  return t * t * (3 - 2 * t);
};
const curve = (x, points) => {
  const i = points.findIndex((p) => p[0] >= x);
  if (i < 0) return points.at(-1)[1];
  if (!i) return points[0][1];
  const [a, b] = points[i - 1],
    [c, d] = points[i];
  return b + ((d - b) * (x - a)) / (c - a);
};
const tops = [
  [240, 345],
  [320, 350],
  [350, 327],
  [405, 345],
  [478, 360],
  [515, 309],
  [535, 292],
  [562, 255],
  [586, 249],
  [609, 218],
  [630, 190],
  [666, 191],
  [701, 255],
  [728, 265],
  [742, 247],
  [790, 210],
  [812, 208],
  [832, 254],
  [846, 243],
  [874, 243],
  [888, 239],
  [903, 207],
  [912, 206],
  [920, 223],
  [955, 200],
  [980, 174],
  [1030, 172],
  [1060, 175],
  [1115, 168],
  [1139, 168],
  [1145, 200],
  [1180, 188],
  [1215, 205],
  [1242, 188],
  [1328, 181],
  [1350, 193],
  [1370, 151],
  [1415, 130],
  [1439, 78],
];
const sky = [
  [240, 99],
  [350, 111],
  [480, 123],
  [560, 134],
  [625, 137],
  [700, 149],
  [790, 155],
  [841, 158],
  [885, 153],
  [915, 150],
  [970, 157],
  [1040, 156],
  [1090, 132],
  [1140, 147],
  [1200, 155],
  [1290, 149],
  [1370, 137],
  [1440, 130],
];
const out = Buffer.alloc(stride * 4);
const readings = new Uint8Array(15);
for (let i = 0; i < width; i++) {
  const x = 240 + i / 1.6;
  const top = curve(x, tops),
    glow = curve(x, sky);
  for (let j = 0; j < height; j++) {
    const y = 100 + j / 1.6,
      index = i + j * width;
    if (y < top - 12) continue;
    // Extend the empty shelf at the right across the area occupied by the player.
    const rock = smooth((y - 467) / 72) * smooth((845 - x) / 105);
    const rx = 772 + Math.abs(((x + 68) % 410) - 205);
    const ry = Math.min(797, y + 40);
    const slab = samples[Math.round((ry - 100) * 1.6) * width + Math.round((rx - 240) * 1.6) + 4 * stride];
    let g = samples[index + 4 * stride] * (1 - rock) + rock * slab;
    // At each position around the hub use the brighter median observation.
    // Spokes occupy each pixel briefly, unlike the tower and foliage.
    if (Math.hypot((x - 880.5) / 0.72, y - 254) < 83) {
      for (let f = 0; f < 15; f++) readings[f] = samples[f * stride + index];
      g = readings.sort()[10];
    }
    if (Math.hypot(x - 720, y - 405) < 6) g = samples[index + 4 * stride + 24];
    const depth = smooth((y - top - 34) / 51);
    const matte = smooth((glow - g - 9) / 38);
    const alpha = (matte + (1 - matte) * depth) * smooth((y - top + 12) / 14);
    const forest = smooth((y - 315) / 82);
    const level = clamp((g - 42 - 13 * forest) / (106 + 56 * smooth((y - 460) / 120)));
    const brightness = level * (0.72 + 0.28 * Math.max(matte, depth));
    // Remove the winter blue cast before the page adds its time-of-day lighting.
    const k = index * 4;
    out[k] = 21 + brightness * (209 + forest * 22);
    out[k + 1] = 25 + brightness * 205;
    out[k + 2] = 28 + brightness * 182;
    out[k + 3] = 255 * alpha;
  }
}
execFileSync(
  'ffmpeg',
  [
    '-v',
    'error',
    '-f',
    'rawvideo',
    '-pixel_format',
    'rgba',
    '-video_size',
    '1920x1120',
    '-i',
    '-',
    '-vf',
    'scale=1296:756:flags=lanczos',
    '-frames:v',
    '1',
    '-c:v',
    'libwebp',
    '-quality',
    '68',
    '-compression_level',
    '6',
    '-y',
    resolve(dir, 'Midrath-Grove.webp'),
  ],
  { input: out }
);
