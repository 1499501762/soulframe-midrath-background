// Offline volume integration. No 3D texture fetches or JS noise on a reader's phone.
// npm ci --prefix scripts/midrath-clouds && npm run build --prefix scripts/midrath-clouds
import { createNoise3D } from 'simplex-noise';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';

const W = 1088,
  H = 464,
  D = 96;
const phase = Number(process.argv[3] || 0);
const totalHeight = 2 * H + H / 4;
const rgba = Buffer.alloc(W * totalHeight * 4);
const extinction = new Float32Array((W * H) / 16);
const saturate = (x) => Math.max(0, Math.min(1, x));
const smooth = (x) => {
  x = saturate(x);
  return x * x * (3 - 2 * x);
};
let seed = 471855;
const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
const noise = createNoise3D(rand);

// Rain-bearing banks and fair-weather cloud towers. Heights are in atlas pixels.
// A thin, cooler apron under the billows forms the condensation level.
function bank(start, h, shapes, base) {
  if (phase) {
    // A second time slice: the bank's billows swell and lean a little while
    // the turbulence is sampled further along the third noise axis.
    shapes = shapes.map((p, k) => [
      p[0] + p[2] * 0.09 * Math.sin(phase) * Math.sin(k * 1.73 + 0.6),
      p[1] + p[3] * 0.11 * Math.sin(phase * 0.9) * Math.cos(k * 1.31 + 0.4),
      p[2] * (1 + 0.07 * Math.sin(phase * 1.1) * Math.sin(k * 2.1 + 1.2)),
      p[3] * (1 + 0.09 * Math.sin(phase * 0.7) * Math.cos(k * 1.7 + 0.2)),
      p[4],
      p[5],
    ]);
  }
  const byX = Array.from({ length: W }, (_, x) =>
    shapes.filter(([cx, , rx]) => Math.abs(cx - x) < rx * 1.5 + 12)
  );
  const depth = W * D;
  let l = new Float32Array(depth),
    r = new Float32Array(depth),
    l2 = l.slice(),
    r2 = r.slice();
  for (let y = 0; y < h; y++) {
    const foot = base - y;
    for (let x = 0; x < W; x++) {
      const profile = byX[x];
      const i = x * D;
      const bend = 10 * noise(x * 0.009, y * 0.011, 7 + phase * 0.6);
      for (let z = 0; z < D; z++) {
        const index = i + z;
        // Shadow optical depth on the previous horizontal slice, advancing
        // towards the camera. Two oblique sun directions share one density.
        const a = (x && z ? l[index - D - 1] : 0) * 0.66 + (x ? l[index - D] : 0) * 0.34;
        const b = (x < W - 1 && z ? r[index + D - 1] : 0) * 0.66 + (x < W - 1 ? r[index + D] : 0) * 0.34;
        l2[index] = a;
        r2[index] = b;
        if (!profile.length || y < 2 || foot < -34) continue;
        let sdf = -4;
        for (let k = 0; k < profile.length; k++) {
          const p = profile[k];
          const dx = (x - p[0]) / p[2],
            dy = (y - p[1]) / p[3],
            dz = (z - p[4]) / p[5];
          const d = 1 - dx * dx - dy * dy - dz * dz;
          if (d > sdf) sdf = d;
        }
        if (sdf < -0.76) continue;
        const px = x + bend,
          py = y - 6 * noise(0.021 * x, 0.018 * y, 0.04 * z + phase * 0.35);
        let f = 0,
          amp = 0.49,
          freq = 0.014;
        for (let j = 0; j < 6; j++) {
          f += amp * noise(px * freq, py * freq, z * freq * 1.34 + phase * 0.5);
          amp *= 0.584;
          freq *= 2.06;
        }
        const ceiling = smooth((foot + bend * 0.54 + f * 24 + 16) / 24);
        const d =
          0.103 *
          smooth((sdf + f - 0.08) * 1.53) *
          ceiling *
          smooth(z / 9) *
          smooth((D - z) / 9) *
          smooth(y / 17) *
          smooth(x / 38) *
          smooth((W - x) / 38);
        l2[index] = a + d;
        r2[index] = b + d;
      }
      // Orthographic view ray. Far-to-near integration of diffuse skylight,
      // transmittance and single scattering with a soft powder highlight.
      let left = 0,
        right = 0,
        alpha = 0,
        depthSum = 0;
      for (let z = D - 1; z >= 0; z--) {
        const k = i + z;
        const a = (x && z ? l[k - D - 1] : 0) * 0.66 + (x ? l[k - D] : 0) * 0.34;
        const d = l2[k] - a;
        if (d < 0.00001) continue;
        const opacity = 1 - Math.exp(-d * 1.35);
        const ambient =
          0.175 + 0.23 * saturate(foot / base) + 0.085 * Math.exp(-Math.min(l2[k], r2[k]) * 0.57);
        const albedo = 0.84 * (1 - 0.24 * Math.exp(-d * 23));
        left += opacity * (ambient + albedo * Math.exp(-l2[k] * 0.89) - left);
        right += opacity * (ambient + albedo * Math.exp(-r2[k] * 0.89) - right);
        alpha += opacity * (1 - alpha);
        depthSum += d;
      }
      const pos = ((start + y) * W + x) * 4;
      // Retain internal optical depth even after display alpha saturates.
      extinction[((start + y) >> 2) * (W / 4) + (x >> 2)] += (1 - Math.exp(-depthSum * 0.24)) / 16;
      if (alpha > 0.01) {
        // Two neutral plates, with identical alpha. Canvas can interpolate them
        // even when the image origin forbids JS access to the decoded pixels.
        const opposite = pos + 4 * W * H;
        rgba.fill(Math.round(255 * saturate(left / alpha)), pos, pos + 3);
        rgba.fill(Math.round(255 * saturate(right / alpha)), opposite, opposite + 3);
        rgba[pos + 3] = rgba[opposite + 3] = (Math.round(alpha * 31) * 255) / 31;
      }
    }
    [l, l2] = [l2, l];
    [r, r2] = [r2, r];
  }
}
bank(
  0,
  276,
  [
    [116, 225, 79, 22, 36, 22],
    [184, 194, 94, 44, 51, 37],
    [248, 161, 87, 78, 46, 49],
    [293, 111, 73, 82, 54, 41],
    [381, 172, 77, 64, 42, 36],
    [314, 219, 153, 35, 31, 32],
    [440, 222, 86, 28, 52, 22],
    [593, 227, 81, 30, 40, 28],
    [705, 163, 94, 73, 60, 44],
    [787, 135, 89, 111, 44, 43],
    [905, 165, 92, 74, 48, 38],
    [965, 210, 88, 50, 43, 38],
    [820, 202, 173, 53, 23, 32],
    [690, 223, 128, 29, 24, 24],
  ],
  235
);
bank(
  276,
  188,
  [
    [88, 133, 83, 23, 40, 37],
    [150, 106, 85, 46, 49, 38],
    [237, 126, 114, 35, 34, 33],
    [393, 136, 126, 20, 48, 25],
    [507, 117, 96, 43, 29, 42],
    [599, 89, 86, 59, 60, 34],
    [652, 125, 94, 33, 35, 37],
    [807, 141, 108, 19, 47, 27],
    [921, 110, 66, 53, 42, 29],
    [967, 137, 110, 24, 39, 41],
  ],
  148
);
// A quarter-size extinction mask occupies the last 116 rows of the atlas.
for (let y = 0; y < H / 4; y++)
  for (let x = 0; x < W / 4; x++) {
    rgba[4 * ((2 * H + y) * W + x) + 3] = (Math.round(extinction[y * (W / 4) + x] * 31) * 255) / 31;
  }
const output =
  process.argv[2] || resolve(import.meta.dirname, '../../assets/midrath/winter/Midrath-Winter-Clouds.webp');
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
    W + 'x' + totalHeight,
    '-i',
    '-',
    '-frames:v',
    '1',
    '-c:v',
    'libwebp',
    '-quality',
    '83',
    '-compression_level',
    '6',
    '-y',
    output,
  ],
  { input: rgba }
);
