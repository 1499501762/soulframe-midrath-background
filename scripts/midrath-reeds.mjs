// Reconstruct the surfaces behind the near-camera reeds. Both locked
// cameras align at half resolution. Coordinates below are in the Rest tile.
// The second take exposes the sleeve, the knee and much of the sleeping animal.
export function removeReeds(raw, width, alternate, ease) {
  if (width !== 1920 || alternate.length !== 864 * 640 * 3)
    throw new Error('Unexpected winter camera alignment');
  const W = 864,
    H = 780;
  const mask = new Uint8Array(W * H);
  for (let y = 239; y < 765; y++)
    for (let x = 48; x < 839; x++) {
      const p = 4 * (y * width + x);
      const red = raw[p],
        green = raw[p + 1],
        blue = raw[p + 2];
      // Winter stems are neutral blue-white. The real frosted leaves are
      // warmer, even in shadow. Keep the gold edges of the armour intact.
      const slab = y < 587 && x < 430;
      if (
        y < 550 &&
        (x < 101 || (x > 480 && x < 524) || (x > 542 && y < 450 && x < 758) || (x > 461 && y < 389))
      )
        continue;
      if (y < 388 && (x < 260 || (x > 372 && x < 420))) continue;
      if (x > 758 && y < 541 && x > y * 0.32 + 659) continue;
      if (x > 703 && x < 757 && y < 516) continue;
      if (x < 190 && y < 475) continue;
      const snow =
        (x > 440 && x < 469 && y < 280 && blue > 110 && blue > red) ||
        (slab
          ? blue - red > 11 && blue - green > 8 && green > 36
          : green > ((x < 175 && y > 594) || (x > 679 && y > 590) ? 70 : 36) &&
            blue - green > 5 &&
            blue - red > 8);
      if (!snow) continue;
      const r = y < 585 ? 4 : 5;
      for (let j = y - r; j <= y + r; j++) mask.fill(1, j * W + x - r, j * W + x + r + 1);
    }
  // Close the tiny fragments of darker blade between the sampled edges.
  for (const [x, y, r] of [
    [212, 480, 9],
    [197, 517, 12],
    [182, 562, 13],
    [367, 470, 16],
    [345, 495, 10],
    [347, 438, 14],
    [359, 465, 15],
    [361, 486, 16],
    [367, 510, 14],
    [399, 577, 18],
    [779, 455, 10],
    [453, 249, 6],
    [635, 610, 25],
    [141, 669, 28],
    [457, 489, 12],
    [294, 724, 24],
    [267, 705, 15],
  ]) {
    for (let j = y - r; j < y + r; j++) mask.fill(1, j * W + x - r, j * W + x + r);
  }

  // The lower stems are shaded by the foreground. Include the dark faces.
  for (const [x, y, rx, ry] of [
    [468, 706, 52, 42],
    [489, 608, 63, 18],
    [579, 666, 44, 81],
    [355, 693, 60, 60],
    [228, 706, 12, 40],
    [139, 647, 13, 58],
    [129, 551, 6, 43],
    [672, 685, 11, 53],
    [633, 642, 46, 26],
    [325, 342, 14, 24],
    [776, 527, 44, 20],
  ]) {
    for (let j = y - ry; j < y + ry; j++) mask.fill(1, j * W + x - rx, j * W + x + rx);
  }
  // Use the clear view of the coat, arm and knee from the other take.
  for (let y = 242; y < 756; y++)
    for (let x = 187; x < 843; x++) {
      const p = (y * width + x) * 4,
        q = ((y - 141) * W + x) * 3,
        g = alternate[q + 1];
      const coat = ease((x - 404) / 27) * ease((y - 262) / 32) * ease((499 - x) / 33) * ease((620 - y) / 74);
      const knee = ease((x - 716) / 36) * ease((y - 395) / 43) * ease((855 - x) / 31) * ease((629 - y) / 42);
      const fur = ease((x - 169) / 58) * ease((y - 592) / 48) * ease((745 - x) / 68) * ease((756 - y) / 32);
      const weight = Math.max(coat, knee, fur);
      if (!weight || g > (y > 575 ? 31 : 65)) continue;
      const idx = y * W + x;
      if (y > 620 && x < 395 && g > 25) continue;
      if (y > 614 && x > 398 && x < 650 && g > 20 && alternate[q] - g < 4) continue;
      const t = mask[idx] ? 1 : weight;
      for (let c = 0; c < 3; c++)
        raw[p + c] = Math.round(raw[p + c] * (1 - t) + (alternate[q + c] * 1.08 + 3 + c) * t);
      mask[idx] = 0;
    }
  // Complete doubly obscured areas with nearby recorded textures, matching
  // overlapping patches to the already visible edges. Never sample the HUD.
  const excluded = mask.slice(),
    missing = mask.slice(),
    weights = new Float32Array(mask.length);
  const R = 7;
  for (let y = 215; y < H; y++)
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      if (!mask[p] && raw[(y * width + x) * 4 + 3] > 240) continue;
      for (let j = -R; j <= R; j++) excluded.fill(1, Math.max(0, p + j * W - R), p + j * W + R + 1);
    }
  for (let pass = 0; pass < 30; pass++) {
    let count = 0;
    for (let y = 228; y < H - 8; y += 3)
      for (let x = 24; x < W - 8; x += 3) {
        const p = y * W + x;
        if (!mask[p] && pass < 6) continue;
        if (pass >= 6) {
          let holes = 0;
          for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) holes += mask[p + j * W + i];
          if (!holes) continue;
        }
        const neighbours = [];
        for (let j = 1 - R; j < R; j += 2)
          for (let i = 1 - R; i < R; i += 2) if (!mask[p + j * W + i]) neighbours.push(4 * (j * width + i));
        if (neighbours.length < (pass < 6 ? 11 : 2)) continue;
        const dst = 4 * (y * width + x);
        let best = Infinity,
          src;
        for (let t = Math.max(216, y - 55); t < Math.min(H - 7, y + 56); t += 3)
          for (let u = Math.max(8, x - 95); u < Math.min(W - 7, x + 96); u += 3) {
            if (excluded[t * W + u]) continue;
            const q = 4 * (t * width + u);
            let d = ((t - y) ** 2 * 4 + (x - u) ** 2) * neighbours.length * 0.017;
            for (const a of neighbours) {
              const dr = raw[q + a] - raw[dst + a],
                dg = raw[q + a + 1] - raw[dst + a + 1],
                db = raw[q + a + 2] - raw[dst + a + 2];
              d += dr * dr + dg * dg + db * db;
              if (d >= best) break;
            }
            if (d < best) {
              best = d;
              src = q;
            }
          }
        if (!src) continue;
        for (let j = -6; j <= 6; j++)
          for (let i = -6; i <= 6; i++) {
            const index = p + j * W + i;
            if (!missing[index]) continue;
            const weight = (7 - Math.abs(i)) * (7 - Math.abs(j));
            const t = weight / (weight + weights[index]);
            weights[index] += weight;
            const k = 4 * (j * width + i);
            for (let c = 0; c < 3; c++)
              raw[dst + k + c] = Math.round(raw[dst + k + c] * (1 - t) + raw[src + k + c] * t);
            if (mask[index] && Math.max(Math.abs(i), Math.abs(j)) <= 3) {
              mask[index] = 0;
              count++;
            }
          }
      }
    if (!count && pass >= 6) break;
  }
  if (mask.some(Boolean)) throw new Error('Incomplete winter background repair');
  // Preserve the fine gold inlay at the knee and the ring on the hilt.
  for (let y = 225; y < 627; y++)
    for (let x = 424; x < 855; x++) {
      const p = (y * width + x) * 4,
        q = ((y - 141) * W + x) * 3;
      const t =
        x < 500
          ? ease((x - 425) / 11) * ease((y - 224) / 9) * ease((470 - x) / 10) * ease((280 - y) / 13)
          : ease((x - 689) / 49) *
            ease((855 - x) / 34) *
            ease((y - 394 - Math.max(0, x - 800) * 0.52) / 22) *
            ease((627 - y) / 35);
      if (!t || (x > 760 && y > 515 && y < 545 && alternate[q + 1] > 90)) continue;
      for (let c = 0; c < 3; c++)
        raw[p + c] = Math.min(255, Math.round(raw[p + c] * (1 - t) + (alternate[q + c] * 1.14 + 2 + c) * t));
    }
}
