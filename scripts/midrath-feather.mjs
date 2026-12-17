// Offline, premultiplied Gaussian feather. Interpolate coverage, never RGB
// from transparent pixels. Retain the original texture inside opaque areas.
export function feather(data, w, h, sigma, interior = 0) {
  const radius = Math.ceil(2.35 * sigma);
  const kernel = Array.from({ length: 2 * radius + 1 }, (_, i) =>
    Math.exp(-0.5 * ((i - radius) / sigma) ** 2)
  );
  const total = kernel.reduce((sum, v) => sum + v, 0);
  const tmp = new Float32Array(data.length);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const p = (y * w + x) * 4;
      for (let k = -radius; k <= radius; k++) {
        const i = (y * w + Math.max(0, Math.min(w - 1, x + k))) * 4;
        const weight = (kernel[k + radius] * data[i + 3]) / total;
        if (!weight) continue;
        tmp[p] += weight * data[i];
        tmp[p + 1] += weight * data[i + 1];
        tmp[p + 2] += weight * data[i + 2];
        tmp[p + 3] += weight;
      }
    }
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const p = (y * w + x) * 4;
      let r = 0,
        g = 0,
        b = 0,
        a = 0;
      for (let k = -radius; k <= radius; k++) {
        const i = (Math.max(0, Math.min(h - 1, y + k)) * w + x) * 4,
          weight = kernel[k + radius] / total;
        a += tmp[i + 3] * weight;
        r += tmp[i] * weight;
        g += tmp[i + 1] * weight;
        b += tmp[i + 2] * weight;
      }
      const keep = (Math.min(a, data[p + 3]) / 255) * (1 - interior);
      data[p + 3] = Math.round(a);
      if (a < 0.5) continue;
      data[p] = Math.round(keep * data[p] + ((1 - keep) * r) / a);
      data[p + 1] = Math.round(keep * data[p + 1] + ((1 - keep) * g) / a);
      data[p + 2] = Math.round(keep * data[p + 2] + ((1 - keep) * b) / a);
    }
  return data;
}
