// Use the 17.35s winter login recording and the windmill study.
// Coordinates are in a 1280x720 guide. Discard the entire UI area before sampling.
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { removeReeds } from './midrath-reeds.mjs';
import { feather } from './midrath-feather.mjs';
const [clip, ground, perch] = process.argv.slice(2);
if (!clip || !ground || !perch) throw new Error('Pass the winter, ground and bird recordings');
const dir = resolve(import.meta.dirname, '../assets/midrath/winter');
mkdirSync(dir, { recursive: true });
const run = (args, input) => execFileSync('ffmpeg', ['-v', 'error', ...args], { maxBuffer: 90 << 20, input });
const clamp = (t) => Math.min(1, Math.max(0, t));
function ease(t) {
  t = clamp(t);
  return t * t * (3 - 2 * t);
}
function tile(part, w, h, quality, paint) {
  const raw = Buffer.alloc(w * h * 4);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const rgba = paint(i, j);
      if (!rgba || rgba[3] <= 0) continue;
      const index = (j * w + i) * 4;
      for (let c = 0; c < 4; c++) raw[index + c] = Math.round(255 * clamp(c === 3 ? rgba[c] : rgba[c] / 255));
    }
  if (part === 'Rest') {
    const alternate = run([
      '-ss',
      '0.5',
      '-i',
      perch,
      '-vf',
      'crop=1728:1280:0:672,scale=864:640',
      '-frames:v',
      '1',
      '-pix_fmt',
      'rgb24',
      '-f',
      'rawvideo',
      '-',
    ]);
    removeReeds(raw, w, alternate, ease);
  }
  feather(raw, w, h, part === 'Rest' ? 1.22 : part === 'Reeds' ? 1.65 : 0.88);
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
      // The widest possible visible margin starts at 47.46 guide units.
      // Keep three units of bleed for filtering and rim illumination.
      ...(part === 'Rest' ? ['-vf', 'crop=1854:1020:66:0'] : []),
      '-frames:v',
      '1',
      '-c:v',
      'libwebp',
      '-quality',
      String(quality),
      '-compression_level',
      '6',
      '-y',
      resolve(dir, 'Midrath-Winter-' + part + '.webp'),
    ],
    raw
  );
}
const w = 1263,
  h = 987,
  stride = w * h * 3;
const film = run([
  '-i',
  clip,
  '-vf',
  'fps=1,scale=1920:1080,format=rgb24,crop=1263:987:0:0,drawbox=x=1080:y=0:w=183:h=618:color=black:t=fill,drawbox=x=0:y=963:w=1263:h=24:color=black:t=fill',
  '-frames:v',
  '16',
  '-pix_fmt',
  'rgb24',
  '-f',
  'rawvideo',
  '-',
]);
if (film.length !== stride * 16) throw new Error('Need a fixed camera for at least 16 s');
function sample(i, j) {
  if (i >= 1254 || j >= 963 || (i >= 1080 && j < 618)) throw new Error('Outside winter plate');
  const offset = (j * w + i) * 3;
  let k = offset + 4 * stride;
  // Snow-covered stems are brighter and less saturated than the coat. Use a
  // darker observation only where a moving blade actually crosses the plate.
  const x = i / 1.5,
    y = j / 1.5;
  // At 2.5 seconds the tallest blade has cleared the complete silhouette.
  if (x >= 284 && x < 335 && y < 285) k = offset + 2 * stride;
  if ((x < 369 || (x > 396 && x < 576 && y > 327)) && y > 237) {
    let lo = 999,
      second = 999,
      best = k,
      backup = k;
    for (let n = offset; n < film.length; n += stride) {
      const lum = film[n + 1];
      if (lum < lo) {
        second = lo;
        backup = best;
        lo = lum;
        best = n;
      } else if (lum < second) {
        second = lum;
        backup = n;
      }
    }
    if (film[k + 1] - second > 13 && film[k + 2] > film[k] - 3) k = backup;
  }
  return [film[k], film[k + 1], film[k + 2]];
}
function trace(x, points) {
  for (let i = 1; i < points.length; i++) {
    const [x1, y1] = points[i];
    if (x > x1) continue;
    const [x0, y0] = points[i - 1];
    return y0 + ((x - x0) / (x1 - x0)) * (y1 - y0);
  }
  return 720;
}
const edge = [
  [0, 242],
  [83, 250],
  [169, 266],
  [274, 285],
  [287, 286],
  [295, 177],
  [296, 161],
  [309, 148],
  [326, 148],
  [318, 208],
  [319, 292],
  [339, 295],
  [346, 282],
  [382, 253],
  [390, 222],
  [406, 222],
  [450, 202],
  [421, 231],
  [447, 225],
  [466, 249],
  [474, 284],
  [477, 371],
  [483, 399],
  [498, 396],
  [509, 392],
  [518, 391],
  [530, 392],
  [550, 401],
  [571, 440],
  [594, 477],
  [608, 483],
  [619, 481],
  [633, 501],
  [698, 508],
  [756, 516],
  [837, 523],
];
// Continue the actual ice-covered rock behind the form. The two sides are
// aligned by distance below the lip, not by screen y. No form pixels are read.
const right = run([
  '-ss',
  '4.5',
  '-i',
  clip,
  '-vf',
  'scale=1920:1080,crop=270:210:1650:750',
  '-frames:v',
  '1',
  '-pix_fmt',
  'rgb24',
  '-f',
  'rawvideo',
  '-',
]);
const lip = (x) =>
  trace(x, [
    [600, 496],
    [633, 501],
    [698, 508],
    [756, 516],
    [807, 521],
    [852, 526],
    [930, 538],
    [988, 545],
    [1100, 553],
    [1170, 559],
    [1281, 565],
  ]);
function shelf(x, y) {
  const offset = y - lip(x);
  if (offset < 0) return;
  const d = offset + 1.1 * Math.sin(0.052 * x) * ease((x - 756) / 60);
  const wave = Math.sin(d * 0.27) * 1.5 + Math.sin(d * 0.13) * 2.5;
  const leftX = x <= 796 ? x : 692 + Math.abs(104 - ((x - 796) % 208)) + wave * ease((x - 796) / 35);
  const rightX = x > 1110 ? x : 1110 + Math.abs(146 - Math.abs(146 - ((1110 - x) % 292))) + wave;
  const t = ease((x - 826 + Math.cos(d * 0.083) * 23) / 223);
  const pixel = [0, 0, 0, ease((offset + 0.42) / 1.32)];
  for (let ch = 0; ch < 3; ch++) {
    let a = 0,
      b = 0;
    if (t < 1) {
      const sx = Math.round(leftX * 1.5),
        sy = Math.min(960, Math.round((lip(leftX) + d) * 1.5));
      a = film[4 * stride + (sy * w + sx) * 3 + ch];
    }
    if (t > 0) {
      const sx = Math.min(269, Math.round((rightX - 1100) * 1.5));
      const sy = Math.min(209, Math.round((lip(rightX) - 500 + d) * 1.5));
      b = right[(sy * 270 + sx) * 3 + ch];
    }
    pixel[ch] = (a * (1 - t) + b * t) * [1.43, 1.49, 1.46][ch] + 4 + ch;
  }
  return pixel;
}
// In the newer recording at 1.5 s no ice grass crosses the headdress.
// Trace the exterior in native pixels so neither bright fabric nor the gold
// highlights can be mistaken for a gap. The background stays outside the mask.
const hood = run([
  '-ss',
  '1.5',
  '-i',
  perch,
  '-vf',
  'crop=840:1008:828:396',
  '-frames:v',
  '1',
  '-pix_fmt',
  'rgb24',
  '-f',
  'rawvideo',
  '-',
]);
// The 1.5s frame has visible breath. Replace only the coat behind that
// cloud with the clear inhalation, keeping the outline and jaw undisturbed.
const inhale = run([
  '-ss',
  '0.84',
  '-i',
  perch,
  '-vf',
  'crop=840:1008:828:396',
  '-frames:v',
  '1',
  '-pix_fmt',
  'rgb24',
  '-f',
  'rawvideo',
  '-',
]);
for (let y = 421; y < 618; y++)
  for (let x = 390; x < 602; x++) {
    const t = ease((y - 431) / 35) * ease((601 - y) / 44) * ease((x - 402) / 38) * ease((591 - x) / 40);
    const p = ((y + 132) * 840 + x) * 3;
    for (let k = p; k < p + 3; k++) hood[k] = Math.round(hood[k] + t * (inhale[k] - hood[k]));
  }
const outline = [
  [0, 323],
  [10, 335],
  [17, 317],
  [27, 298],
  [40, 286],
  [52, 290],
  [51, 258],
  [60, 223],
  [60, 200],
  [55, 171],
  [59, 148],
  [60, 120],
  [67, 65],
  [67, 31],
  [58, 3],
  [56, -23],
  [64, -43],
  [80, -60],
  [92, -66],
  [102, -76],
  [113, -78],
  [130, -72],
  [144, -57],
  [149, -41],
  [134, -12],
  [129, 6],
  [116, 32],
  [106, 68],
  [95, 139],
  [101, 182],
  [101, 222],
  [94, 248],
  [94, 290],
  [100, 322],
  [106, 320],
  [117, 322],
  [121, 334],
  [119, 353],
  [155, 359],
  [161, 354],
  [166, 355],
  [171, 365],
  [185, 365],
  [192, 341],
  [207, 323],
  [223, 310],
  [247, 300],
  [269, 277],
  [292, 257],
  [307, 246],
  [318, 231],
  [337, 211],
  [340, 199],
  [329, 198],
  [330, 189],
  [339, 182],
  [341, 170],
  [345, 168],
  [350, 174],
  [353, 169],
  [365, 167],
  [359, 161],
  [358, 150],
  [365, 141],
  [374, 136],
  [386, 139],
  [396, 137],
  [402, 146],
  [411, 143],
  [402, 154],
  [437, 133],
  [518, 74],
  [425, 171],
  [441, 163],
  [461, 160],
  [479, 161],
  [499, 165],
  [518, 152],
  [505, 167],
  [521, 173],
  [535, 190],
  [550, 213],
  [565, 239],
  [574, 266],
  [580, 299],
  [606, 281],
  [579, 309],
  [578, 315],
  [583, 311],
  [572, 325],
  [575, 330],
  [578, 332],
  [575, 350],
  [678, 277],
  [574, 370],
  [578, 380],
  [576, 390],
  [569, 396],
  [575, 404],
  [575, 409],
  [565, 406],
  [558, 404],
  [557, 412],
  [548, 415],
  [543, 431],
  [536, 440],
  [555, 455],
  [566, 479],
  [581, 523],
  [599, 558],
  [596, 573],
  [601, 584],
  [599, 593],
  [604, 605],
  [603, 630],
  [595, 613],
  [592, 595],
  [587, 597],
  [586, 633],
  [582, 658],
  [571, 690],
  [554, 726],
  [530, 757],
  [529, 767],
  [551, 758],
  [580, 709],
  [604, 676],
  [625, 664],
  [644, 665],
  [724, 644],
  [840, 700],
  [840, 876],
  [0, 876],
];
const gap = [
  [544, 558],
  [551, 577],
  [554, 604],
  [551, 621],
  [541, 585],
];
const aperture = [
  [33, 332],
  [38, 317],
  [51, 310],
  [46, 347],
  [38, 340],
];
const matte = new Uint8Array(840 * 1008);
for (const polygon of [outline, gap, aperture])
  for (let y = -132; y < 876; y++) {
    const cuts = [];
    for (let i = 0; i < polygon.length; i++) {
      const [x0, y0] = polygon[i],
        [x1, y1] = polygon[(i + 1) % polygon.length];
      if (y0 <= y === y1 <= y) continue;
      cuts.push(Math.round(x0 + ((x1 - x0) * (y - y0)) / (y1 - y0)));
    }
    cuts.sort((a, b) => a - b);
    for (let i = 0; i < cuts.length; i += 2)
      matte.fill(polygon === outline ? 1 : 0, (y + 132) * 840 + cuts[i], (y + 132) * 840 + cuts[i + 1]);
  }
function upperBody(i, j, old) {
  const x = i * 2 - 828,
    y = (j + 195) * 2 - 528;
  if (x < 0 || y < -132 || x > 761 || y >= 835) return old;
  const right = 745 - 95 * ease((y - 442) / 92);
  // Avoid mixing old matte holes back into the cape and shoulder.
  const left = ease(x / 16) * (1 - ease((y - 374) / 36) * ease((170 - x) / 63));
  const lower = ease((835 - y) / 76);
  // Do not retain the intercepted bright tip across the sleeve.
  const grass =
    x > 433 && x < 491 && y > 684 ? ease((y - 684) / 15) * ease((491 - x) / 18) * ease((x - 433) / 15) : 0;
  const weight = left * ease((right - x) / 23) * lower * (1 - grass);
  if (!weight) return old;
  let r = 0,
    g = 0,
    b = 0,
    n = 0;
  const start = 840 * (y + 132) + x;
  for (const p of [start, start + 1, start + 840, start + 841]) {
    if (!matte[p]) continue;
    r += hood[3 * p];
    g += hood[3 * p + 1];
    b += hood[3 * p + 2];
    n++;
  }
  const a = n * 0.25 * weight,
    keep = old[3] * (1 - weight),
    alpha = a + keep;
  if (!alpha) return [0, 0, 0, 0];
  const rgb = [r * 1.18 + 3 * n, g * 1.17 + 4 * n, b * 1.16 + 5 * n];
  return [...rgb.map((v, k) => (v * 0.25 * weight + old[k] * keep) / alpha), alpha];
}

function loginSurface(i, j) {
  const x = i / 1.5,
    y = j / 1.5 + 130;
  if (x >= 701) return shelf(x, Math.min(y, 622 + Math.max(0, y - 622) * 0.48));
  if (y >= 622) j = 738 + Math.floor((j - 738) * 0.48);
  const [r, g, b] = sample(i, j + 195);
  let a = ease((y - trace(x, edge) + 1) / 3);
  // The bright stem used to punch a translucent line through the shoulder.
  // Above the stone lip use the hood trace, below it the surface is solid.
  if (x > 282 && x < 507 && y < 403 && (x >= 328 || y < 307)) {
    const matte = ease((119 - g) / 45);
    a *= matte + (1 - matte) * ease((y - 385) / 35);
    if (x > 414 && x < 467 && y < 233) a = ease((93 - g) / 37);
    if (x > 451 && x < 505 && y > 264 && y < 325 && r > g * 1.31) a = 1;
    if (x > 451 && x < 496 && y > 347 && g > 83) a *= ease((108 - g) / 20);
    if (x > 284 && x < 336 && y < 277) a *= ease((99 - g) / 33);
    if (x > 428 && x < 461 && y > 223 && y < 246 && g < 99) a = ease((102 - g) / 30);
  }
  // Keep the leg and knee only. The perched bird now comes from the separate
  // action plate, so there is no baked-in second pose when its head moves.
  if (x >= 480 && x < 546 && y < 403) {
    const lip = trace(x, edge);
    const sourceY = Math.round(Math.max(402, y) * 1.5);
    const knee = sample(i, sourceY);
    const k = 1 - ease((y - lip) / 7);
    const trim = [r, g, b].map((c, h) => c + (knee[h] - c) * k);
    return [trim[0] * 1.43 + 4, trim[1] * 1.49 + 5, trim[2] * 1.46 + 6, a];
  }
  // Keep the traced gold trim and grass-covered knee opaque inside the silhouette.
  if (x >= 524 && x < 620 && y < trace(x, edge) + 2) a *= ease((82 - g) / 28);
  if (y > 395 && y < 431 && x > 442 && x < 471) a *= ease((92 - g) / 49);
  return [r * 1.43 + 4, g * 1.49 + 5, b * 1.46 + 6, a];
}
// The camera in the separate windmill shot sees the same snow-covered slab
// further down. Use this for the lower edge instead of stretching the last row.
const stone = run([
  '-ss',
  '4',
  '-i',
  ground,
  '-vf',
  'crop=624:428:2016:1728,format=gray',
  '-frames:v',
  '1',
  '-f',
  'rawvideo',
  '-',
]);
tile('Rest', 1920, 1020, 83, (i, j) => {
  const x = i / 1.5,
    y = j / 1.5 + 130;
  const approach = ease((x - 547) / 159);
  const top = 612 - approach * 49 + Math.max(0, x - 720) * 0.044 + 4 * Math.sin(x * 0.044);
  const u = ease((y - top) / (26 + approach * 24));
  const plate = y < 640 ? upperBody(i, j, loginSurface(i, j)) : [0, 0, 0, 1];
  if (!plate) return;
  if (u <= 0) return plate;
  const sx = Math.floor((x * 0.8 + 20 * Math.sin(y * 0.016) + 872) % 624);
  const sy = Math.floor(Math.min(427, Math.max(0, 1.42 * (y - 525) + 14 * Math.sin(x * 0.017))));
  const noise = stone[sy * 624 + sx];
  const value = (0.39 + 0.61 * approach) * (0.65 + 0.35 * ease((x - 590) / 80)) * (15 + noise * 0.37);
  const rgb = [value * 0.87, value, value * 1.22];
  const rock = [...rgb.map((v, k) => plate[k] + (v - plate[k]) * u), plate[3]];
  return rock;
});
// Snowy purple flower and upright stems at the right, below the logo.
const sprig = run([
  '-ss',
  '4',
  '-i',
  clip,
  '-vf',
  'scale=1920:1080,crop=286:192:1634:634',
  '-frames:v',
  '1',
  '-pix_fmt',
  'rgb24',
  '-f',
  'rawvideo',
  '-',
]);
tile('Thistles', 286, 192, 82, (i, j) => {
  const [r, g, b] = sprig.subarray((j * 286 + i) * 3, (j * 286 + i + 1) * 3);
  const alpha = ease((b - 67) / 42) * ease(i / 24) * ease((192 - j) / 60) * ease(j / 25);
  return [r * 1.4, g * 1.54, b * 1.53, alpha];
});
// Directly trace individual near-camera ice grass from the winter guide.
// Keep blades inside the independent gust bands at x=259 and 403.
const reeds = [
  [
    [168, 248, 0.22],
    [151, 298, 3],
    [117, 397, 6],
    [66, 483, 8],
    [51, 654, 5],
  ],
  [
    [61, 341, 0.24],
    [91, 423, 4],
    [105, 494, 2.5],
    [99, 655, 4],
  ],
  [
    [220, 278, 0.18],
    [236, 375, 1.4],
    [249, 524, 2.6],
    [238, 652, 2],
  ],
  [
    [29, 0, 0.15],
    [71, 110, 8],
    [150, 254, 6],
    [188, 356, 4],
    [234, 655, 4],
  ],
  [
    [0, 79, 1],
    [108, 193, 2],
    [184, 268, 3],
    [216, 338, 5],
    [250, 654, 4],
  ],
  [
    [292, 123, 0.2],
    [284, 239, 2.3],
    [286, 314, 3.4],
    [318, 550, 7],
    [315, 650, 5],
  ],
  [
    [329, 167, 0.24],
    [340, 256, 5],
    [343, 305, 3],
    [384, 504, 5],
    [372, 655, 7],
  ],
  [
    [153, 378, 0.4],
    [185, 463, 2],
    [245, 598, 4],
    [249, 655, 5],
  ],
  [
    [470, 318, 0.5],
    [514, 390, 7],
    [555, 514, 5],
    [539, 654, 6],
  ],
  [
    [558, 426, 0.4],
    [527, 519, 1.3],
    [490, 653, 3],
  ],
  [
    [423, 326, 0.2],
    [441, 404, 3],
    [452, 541, 3.6],
    [433, 652, 6],
  ],
];
tile('Reeds', 590, 642, 80, (x, y) => {
  let a = 0;
  for (const line of reeds) {
    if (y < line[0][1]) continue;
    for (let i = 1; i < line.length; i++) {
      const [b, t2, v] = line[i];
      if (y > t2) continue;
      const [p, t1, u] = line[i - 1],
        f = (y - t1) / (t2 - t1);
      const dx = Math.abs(x - p - (b - p) * f);
      a = Math.max(a, ease((u + (v - u) * f - dx + 1.7) / 3.4));
      break;
    }
  }
  if (a < 0.001) return;
  const k = (Math.round(y * 1.5) * w + Math.round(x * 1.5)) * 3 + 4 * stride;
  const tone = film[k + 1] * 0.58 + 92;
  return [tone * 0.89, tone, tone * 1.16, a * 0.8 * ease((642 - y) / 39) * ease(y / 24)];
});
// Cloud lighting now uses a separate, deterministic atmospheric bake.
// See scripts/midrath-clouds/bake.mjs. The cloud video is a visual reference.
