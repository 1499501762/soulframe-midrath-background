// Fixed-camera 3840x2160 recordings. Sample the perched bird, exhalation and rotor.
// The first 11.4s return to the initial pose. Bird cells are rebuilt at 96px
// from the 4K source; the outgoing 48px alpha can be supplied as a coarse
// trimap/ROI prior while remastering. Draw the original action without
// decoding video on the client.
import { execFileSync } from 'node:child_process';
import { feather } from './midrath-feather.mjs';
import { resolve } from 'node:path';
import sharp from 'sharp';
const [perch, mill, priorPath] = process.argv.slice(2);
if (!perch || !mill) throw new Error('Pass the bird and full windmill recordings');
const run = (args, input) => execFileSync('ffmpeg', ['-v', 'error', ...args], { input, maxBuffer: 196 << 20 });
const clamp = (x) => Math.max(0, Math.min(1, x));
const smooth = (x) => {
  x = clamp(x);
  return x * x * (3 - 2 * x);
};
const n = 114,
  cell = 96,
  cols = 12,
  rows = 10,
  cellSource = 144,
  cellOriginX = 48,
  cellOriginY = 30,
  w = cols * cell + 64,
  h = rows * cell + 3 * 64,
  sailX = cols * cell,
  mistY = rows * cell;
const pixels = Buffer.alloc(w * h * 4);
const lift = [1.64, 1.6, 1.5, 6, 5, 4];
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

let prior = null;
if (priorPath) {
  prior = await sharp(priorPath).raw().toBuffer({ resolveWithObject: true });
  if (prior.info.channels !== 4 || prior.info.width < 12 * 48 || prior.info.height < 10 * 48) {
    throw new Error('Prior must be the outgoing RGBA 48px motion atlas');
  }
}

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
    const p = at(x, y + dy);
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

  // The outgoing 48px alpha is only a generous coarse gate around the bird;
  // the real outline is solved from the 4K frame.
  const gate = new Uint8Array(cellSource * cellSource);
  if (prior) {
    for (let y = 0; y < cellSource; y++)
      for (let x = 0; x < cellSource; x++) {
        const gx = Math.max(0, Math.min(47, Math.round(x / 3 - 0.5)));
        const gy = Math.max(0, Math.min(47, Math.round(y / 3 - 0.5)));
        const oi =
          ((Math.floor(f / 12) * 48 + gy) * prior.info.width + ((f % 12) * 48 + gx)) * 4 + 3;
        gate[x + y * cellSource] = prior.data[oi] > 0.015 ? 1 : 0;
      }
    let frontier = [];
    for (let i = 0; i < cellSource * cellSource; i++) if (gate[i]) frontier.push(i);
    for (let step = 0; step < 3; step++) {
      const next = [];
      for (const i of frontier) {
        const x = i % cellSource,
          y = Math.floor(i / cellSource);
        for (const [dx, dyv] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ]) {
          const nx = x + dx,
            ny = y + dyv;
          if (nx < 0 || ny < 0 || nx >= cellSource || ny >= cellSource) continue;
          const j = nx + ny * cellSource;
          if (gate[j]) continue;
          gate[j] = 1;
          next.push(j);
        }
      }
      frontier = next;
    }
  } else {
    gate.fill(1);
  }

  const alpha = new Float32Array(cellSource * cellSource);
  const colour = new Uint8Array(cellSource * cellSource * 3);
  for (let y = 0; y < cellSource; y++)
    for (let x = 0; x < cellSource; x++) {
      const sx = cellOriginX + x,
        sy = cellOriginY + y;
      let hit = 0;
      for (let v = -2; v <= 2; v++)
        for (let u = -2; u <= 2; u++) hit += mask[sx + u + (sy + v) * 240];
      const i = x + y * cellSource;
      alpha[i] = gate[i] ? smooth((hit + mask[sx + sy * 240] * 7 - 3) / 17) : 0;
      const p = at(sx, sy + dy);
      colour[i * 3] = frames[p];
      colour[i * 3 + 1] = frames[p + 1];
      colour[i * 3 + 2] = frames[p + 2];
    }

  // Opaque interior colours bleed outward into semi-transparent feathers so
  // the old recording's grey backdrop never survives as a fringe.
  const nearest = new Int32Array(cellSource * cellSource).fill(-1);
  const queue = [];
  for (let i = 0; i < cellSource * cellSource; i++) {
    const x = i % cellSource,
      y = Math.floor(i / cellSource);
    if (mask[cellOriginX + x + (cellOriginY + y) * 240] && alpha[i] > 0.985) {
      nearest[i] = i;
      queue.push(i);
    }
  }
  let head = 0;
  while (head < queue.length) {
    const i = queue[head++];
    const x = i % cellSource,
      y = Math.floor(i / cellSource);
    for (const [dx, dyv] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const nx = x + dx,
        ny = y + dyv;
      if (nx < 0 || ny < 0 || nx >= cellSource || ny >= cellSource) continue;
      const j = nx + ny * cellSource;
      if (nearest[j] !== -1 || alpha[j] <= 0) continue;
      nearest[j] = nearest[i];
      queue.push(j);
    }
  }
  for (let i = 0; i < cellSource * cellSource; i++) {
    if (nearest[i] !== -1) {
      const s = nearest[i];
      colour[i * 3] = colour[s * 3];
      colour[i * 3 + 1] = colour[s * 3 + 1];
      colour[i * 3 + 2] = colour[s * 3 + 2];
    }
  }
  for (let i = 0; i < cellSource * cellSource; i++) {
    colour[i * 3] = Math.min(255, colour[i * 3] * lift[0] + lift[3]);
    colour[i * 3 + 1] = Math.min(255, colour[i * 3 + 1] * lift[1] + lift[4]);
    colour[i * 3 + 2] = Math.min(255, colour[i * 3 + 2] * lift[2] + lift[5]);
  }

  const sample = (x, y, c, data, channels) => {
    const xi = Math.max(0, Math.min(cellSource - 1, x)),
      yi = Math.max(0, Math.min(cellSource - 1, y));
    const x0 = Math.floor(xi),
      y0 = Math.floor(yi),
      x1 = Math.min(cellSource - 1, x0 + 1),
      y1 = Math.min(cellSource - 1, y0 + 1);
    const fx = xi - x0,
      fy = yi - y0;
    const g = (xx, yy) => data[(xx + yy * cellSource) * channels + c];
    return (g(x0, y0) * (1 - fx) + g(x1, y0) * fx) * (1 - fy) + (g(x0, y1) * (1 - fx) + g(x1, y1) * fx) * fy;
  };
  const start = (f % cols) * cell + Math.floor(f / cols) * cell * w;
  for (let y = 0; y < cell; y++)
    for (let x = 0; x < cell; x++) {
      let a = 0,
        r = 0,
        g = 0,
        b = 0;
      for (const sy of [0.375, 1.125])
        for (const sx of [0.375, 1.125]) {
          const px = x * 1.5 + sx - 0.5,
            py = y * 1.5 + sy - 0.5;
          const aa = sample(px, py, 0, alpha, 1);
          r += sample(px, py, 0, colour, 3) * aa;
          g += sample(px, py, 1, colour, 3) * aa;
          b += sample(px, py, 2, colour, 3) * aa;
          a += aa;
        }
      if (a < 0.5) continue;
      const k = 4 * (start + x + w * y);
      pixels[k] = Math.min(255, Math.round(r / a));
      pixels[k + 1] = Math.min(255, Math.round(g / a));
      pixels[k + 2] = Math.min(255, Math.round(b / a));
      pixels[k + 3] = Math.round((a / 4) * 255);
    }
}

// A slight premultiplied feather keeps the 4K silhouette from reading as a
// hard cutout when the 96px cells are drawn at 48px. Feather each cell
// separately so neighbouring frames cannot bleed into each other.
for (let f = 0; f < n; f++) {
  const tile = Buffer.alloc(cell * cell * 4);
  const ox = (f % cols) * cell,
    oy = Math.floor(f / cols) * cell;
  for (let y = 0; y < cell; y++) {
    const from = 4 * (ox + (oy + y) * w);
    pixels.copy(tile, y * cell * 4, from, from + cell * 4);
  }
  feather(tile, cell, cell, 1.8, 0.13);
  for (let y = 0; y < cell; y++) {
    const to = 4 * (ox + (oy + y) * w);
    tile.copy(pixels, to, y * cell * 4, (y + 1) * cell * 4);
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
    const k = 4 * (sailX + i + j * w);
    pixels[k] = 36;
    pixels[k + 1] = 34;
    pixels[k + 2] = 32;
    pixels[k + 3] = (Math.round(alpha * 31) * 255) / 31;
  }
// Feather the vane only; the bird frames are already anti-aliased from the
// 4K source and must not be softened again.
{
  const vane = Buffer.alloc(64 * 208 * 4);
  for (let y = 0; y < 208; y++) {
    const from = 4 * (sailX + y * w);
    pixels.copy(vane, y * 64 * 4, from, from + 64 * 4);
  }
  feather(vane, 64, 208, 0.74, 0.13);
  for (let y = 0; y < 208; y++) vane.copy(pixels, 4 * (sailX + y * w), y * 64 * 4, (y + 1) * 64 * 4);
}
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
  const offset = ((mistY + 64 * Math.floor(f / 8)) * w + 80 * (f % 8)) * 4;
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
await sharp(pixels, { raw: { width: w, height: h, channels: 4 } })
  .webp({ quality: 78, effort: 6 })
  .toFile(resolve(import.meta.dirname, '../assets/midrath/winter/Midrath-Winter-Motion.webp'));
