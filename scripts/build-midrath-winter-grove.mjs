// New fixed-camera windmill panorama. On a 1440x810 guide, extract
// x=208..1440 and y=163.2..643.2. Do not keep the player or the HUD.
import { execFileSync } from 'node:child_process';
import { feather } from './midrath-feather.mjs';
import { resolve } from 'node:path';
const clip = process.argv[2];
if (!clip) throw new Error('Pass the complete windmill recording');
const W = 1540,
  H = 600,
  S = W * H;
const src = execFileSync(
  'ffmpeg',
  [
    '-v',
    'error',
    '-i',
    clip,
    '-vf',
    'fps=1,scale=1800:1012,crop=1540:600:260:204,format=gray',
    '-frames:v',
    '14',
    '-f',
    'rawvideo',
    '-',
  ],
  { maxBuffer: 16 << 20 }
);
if (src.length !== S * 14) throw new Error('Need at least 14 seconds');
const tile = Buffer.alloc(S * 4),
  column = new Uint8Array(14);
const clamp = (x) => Math.max(0, Math.min(1, x));
const ease = (x) => {
  const t = clamp(x);
  return t * t * (3 - 2 * t);
};
const mix = (a, b, u) => a + (b - a) * u;
const trace = (points, x) => {
  for (let i = 1; i < points.length; i++) {
    const [b, v] = points[i];
    if (x > b) continue;
    const [a, u] = points[i - 1];
    return mix(u, v, (x - a) / (b - a));
  }
  return points.at(-1)[1];
};
const tops = [
  [208, 437],
  [358, 439],
  [394, 422],
  [460, 404],
  [510, 395],
  [566, 438],
  [590, 423],
  [619, 399],
  [643, 367],
  [691, 331],
  [734, 286],
  [754, 263],
  [783, 263],
  [829, 338],
  [855, 333],
  [904, 279],
  [934, 272],
  [950, 329],
  [981, 306],
  [1007, 321],
  [1016, 298],
  [1039, 266],
  [1046, 267],
  [1054, 294],
  [1084, 272],
  [1114, 262],
  [1150, 231],
  [1207, 231],
  [1234, 247],
  [1265, 227],
  [1310, 224],
  [1324, 268],
  [1362, 248],
  [1395, 268],
  [1440, 260],
];
// The specular face of the roof is as bright as the sky. Follow its
// measured silhouette, independently of the leaf transparency below.
const roof = [
  [1010, 307],
  [1019, 302],
  [1026, 297],
  [1031, 291],
  [1034, 285],
  [1036, 279],
  [1036.5, 273],
  [1038, 269.4],
  [1041, 269.4],
  [1043, 273],
  [1044, 281],
  [1046, 288],
  [1050, 294],
  [1056, 299],
  [1064, 303],
];
for (let i = 0; i < W; i++) {
  const x = 208 + i * 0.8,
    top = trace(tops, x);
  const sky = trace(
    [
      [208, 87],
      [380, 100],
      [510, 110],
      [620, 119],
      [695, 133],
      [750, 136],
      [850, 138],
      [945, 143],
      [999, 134],
      [1020, 119],
      [1053, 132],
      [1112, 141],
      [1190, 140],
      [1270, 124],
      [1320, 133],
      [1440, 133],
    ],
    x
  );
  for (let j = 0; j < H; j++) {
    const y = 163.2 + 0.8 * j,
      idx = j * W + i;
    if (y < Math.min(top - 12, 407)) continue;
    let g = src[idx + 2 * S];
    // The hub is fixed. Reject the dark sails using a temporal percentile.
    if (Math.hypot((x - 1008.75) / 0.69, y - 315.4) < 82) {
      for (let k = 0; k < 14; k++) column[k] = src[k * S + idx];
      g = column.sort()[9];
    }
    if (Math.hypot(x - 720, y - 405) < 6) g = src[idx + 18 + 2 * S];
    // Continue the meadow over the player and the near rock. Retain the
    // middle-distance flower and the real grass all the way across the hill.
    const fill = ease((y - (475 + Math.max(0, x - 460) * 0.18)) / 31) * ease((1010 - x) / 153);
    if (fill > 0) {
      const rx = 965 + Math.abs(193 - ((x + 118) % 386));
      const ry = 444 + (y - 461) * 0.54 + 6 * Math.sin(0.025 * x);
      const sample = src[2 * S + Math.round((rx - 208) * 1.25) + W * Math.round((ry - 163.2) * 1.25)];
      g = mix(g, sample, fill);
    }
    const localSky = sky - 12 * ease((y - 320) / 103);
    const matte = ease((localSky - g - 6) / 39);
    // Smooth the transition to open water instead of following the
    // nearly vertical cut of the last trunk into the distant shoreline.
    const base = mix(top, 393, ease((x - 576) / 36) * ease((702 - x) / 48));
    const depth = ease((y - base - 36) / 54);
    let a = mix(matte, 1, depth) * ease((y - top + 12) / 16);
    const sea = (1 - ease((x - 612) / 54)) * (1 - ease((x - 349) / 64) * ease((615 - x) / 73));
    a = mix(a, 0.76 * ease((y - 408) / 54) + 0.24 * ease((y - 458) / 24), sea);
    // Expose sky between fine branches and let the denser lower trunks
    // merge into the field. Keep the eaves, roof glints and walls opaque.
    const cap =
      x >= 1010 && x <= 1064 ? ease((y - trace(roof, x) + 1.1) / 1.65) * (1 - ease((y - 305) / 3)) : 0;
    const wall = ease((y - 302) / 3) * ease((x - 1016) / 2) * ease((1063 - x) / 2);
    const solid = Math.max(cap, wall);
    const crown = ease((x - 619) / 27) * (1 - ease((y - (x < 1050 ? 355 : 309)) / 84));
    const shrub = ease((x - 352) / 55) * ease((607 - x) / 48) * ease((484 - y) / 72);
    const foliage = Math.max(crown, shrub) * (1 - solid);
    const gap = ease((g - localSky * 0.54) / 42);
    a *= 1 - foliage * (0.15 + 0.29 * gap + 0.12 * (1 - depth));
    a = Math.max(a, solid);
    const bare = g - (1 - matte) * (1 - depth) * Math.max(0, localSky - 69) * (1 - sea) * (1 - solid);
    // The recorded sun leaves a white streak on the right roof face
    // and the foot of the tower. Compress that hard glint before relighting.
    const rimX = 1060 + 19 * ease((y - 363) / 49);
    const rim = ease((y - 318) / 42) * ease((417 - y) / 13) * ease((13 - Math.abs(x - rimX)) / 9);
    const glint = Math.max(cap * ease((x - 1036) / 10), rim);
    const v = clamp((bare - 40 - 0.78 * glint * Math.max(0, bare - 68)) / 128);
    const i4 = idx * 4;
    tile[i4] = 18 + v * 194;
    tile[i4 + 1] = 21 + v * 206;
    tile[i4 + 2] = 26 + v * 215;
    const mist =
      Math.max(sea, 0.44 * ease((x - 535) / 80) * ease((709 - x) / 80)) * (1 - ease((y - 448) / 42));
    for (let k = 0; k < 3; k++) tile[i4 + k] = mix(tile[i4 + k], 115 + 14 * k, mist * 0.62);
    tile[i4 + 3] = Math.round(255 * a);
  }
}
// A bright roof must survive as a solid surface even when its tone
// matches the sky. Check the filled silhouette after feathering.
feather(tile, W, H, 1.24, 0.32);
for (let i = 0; i < W; i++) {
  const x = 208 + i * 0.8;
  if (x < 1017 || x > 1060) continue;
  for (
    let j = Math.ceil((Math.max(trace(roof, x - 2), trace(roof, x + 2)) + 2 - 163.2) / 0.8);
    163.2 + j * 0.8 <= 304;
    j++
  )
    if (tile[(j * W + i) * 4 + 3] < 240) throw new Error('Hole in winter mill roof at ' + x);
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
    W + 'x' + H,
    '-i',
    '-',
    '-vf',
    'scale=1232:480:flags=lanczos',
    '-frames:v',
    '1',
    '-c:v',
    'libwebp',
    '-quality',
    '67',
    '-compression_level',
    '6',
    '-y',
    resolve(import.meta.dirname, '../assets/midrath/winter/Midrath-Winter-Grove.webp'),
  ],
  { input: tile }
);
