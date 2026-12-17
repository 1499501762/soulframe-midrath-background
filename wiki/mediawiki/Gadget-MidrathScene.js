/* Midrath landscape. No video, network clock or weather polling of its own.
 * Source recordings and build commands are documented in docs/密德拉动态背景.md.
 */
(function () {
  'use strict';

  // Native preset ids from Module:Data/Weather. Verified by the offline test.
  // Values: overcast, wind, rain, lightning.
  const weather = {
    'clear.0': [0, 0, 0, 0],
    'light.0': [0, 0.6, 0, 0],
    'light.1': [0.1, 0.3, 0, 0],
    'moderate.0': [0.1, 1, 0, 0],
    'moderate.1': [0.5, 0.6, 0, 0],
    'moderate.2': [0.5, 0.6, 1, 0],
    'heavy.0': [1, 1, 1, 0],
    'heavy.1': [1, 1, 1, 1],
  };
  // Site-wide event switch. Readers may opt out or return to this default.
  const SITE_WINTER = true;
  // Base seconds for one full A→B→C→D cloud-churn cycle; wind speeds it up.
  const CLOUD_CHURN_SECONDS = 40;
  // The image host sends no long-lived Cache-Control for these textures, so
  // keep the downloaded blobs in Cache Storage across page views. Bump the
  // version whenever the WebP files are replaced; older caches are dropped.
  const TEXTURE_CACHE_PREFIX = 'sf-midrath-textures-v';
  const TEXTURE_CACHE_VERSION = 1;
  const TEXTURE_CACHE_NAME = TEXTURE_CACHE_PREFIX + TEXTURE_CACHE_VERSION;
  let textureCachePromise = null;
  // Reading mode: pull the near subject toward the lower-left and the far grove
  // toward the lower-right, away from the 1080px article column.
  const READ_SUBJECT_SCALE = 0.86;
  const READ_GROVE_SCALE = 0.88;
  function readingMode() {
    return !!(
      typeof document !== 'undefined' &&
      document.documentElement &&
      document.documentElement.classList &&
      document.documentElement.classList.contains('sf-has-landscape')
    );
  }
  // The reading-mode subject scale also moves the midground grass rooted on
  // the shelf. The far grove and its field grass scale separately at the right
  // corner; the closest foreground grass is drawn after this and stays put.
  function subjectScale(c, draw) {
    if (!readingMode()) return draw();
    c.save();
    c.translate(0, 720);
    c.scale(READ_SUBJECT_SCALE, READ_SUBJECT_SCALE);
    c.translate(0, -720);
    draw();
    c.restore();
  }
  const PI = Math.PI;
  const clamp = (x) => Math.max(0, Math.min(1, x));
  const mix = (a, b, u) => a + (b - a) * u;
  function ease(x) {
    x = clamp(x);
    return x * x * (3 - 2 * x);
  }
  function random(seed) {
    return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  }
  function blend(a, b, t) {
    return a.map((v, i) => mix(v, b[i], t));
  }
  const rgb = (c, a = 1) => 'rgba(' + c.map(Math.round).join(',') + ',' + clamp(a) + ')';
  // Continuous colour keys: zenith, low air, horizon, reflected light, cloud light.
  // These are art direction, not predictions of astronomical positions.
  const keys = [
    [0, '071527', '154656', '709e93', '45748c', '679caa'],
    [4, '0a172d', '214c5b', '7ab5ae', '528b9e', '83afbc'],
    [6, '253252', 'a2879d', 'ffd7ac', 'c698a6', 'ffdfce'],
    [8, '305881', '86b9d0', 'fce8ce', 'a2c8ff', 'fff7eb'],
    [11, '25618c', '84bbd3', 'eff8ef', 'b3ddff', 'e5f6ff'],
    [14, '46658d', 'ceabac', 'fff0c7', 'ffdbc3', 'fff0cb'],
    [17, '786587', 'ee9d7b', 'ffe0a0', 'ffb272', 'ffdaac'],
    [20, '3c355f', 'c86264', 'ffb066', 'ff8c61', 'ffab77'],
    [22, '171d39', '494168', 'b87880', '976f99', 'b199b1'],
    [24, '071527', '154656', '709e93', '45748c', '679caa'],
  ].map(([h, ...colors]) => [h, ...colors.map((hex) => hex.match(/../g).map((s) => parseInt(s, 16)))]);
  function light(hour, clouds) {
    const index = keys.findIndex((k) => k[0] > hour);
    const a = keys[index - 1],
      b = keys[index];
    const t = ease((hour - a[0]) / (b[0] - a[0]));
    const night = ease((hour - 20) / 3) + 1 - ease((hour - 4) / 3);
    const storm = [
      [28, 40, 54],
      [72, 91, 101],
      [163, 176, 172],
      [118, 151, 174],
      [161, 176, 188],
    ];
    const colors = a.slice(1).map((c, i) =>
      blend(
        blend(c, b[i + 1], t),
        storm[i].map((v) => v * (1 - night * 0.65)),
        clouds * 0.91
      )
    );
    const [top, mid, haze, shine, white] = colors;
    return { top, mid, haze, shine, white, night, clouds };
  }

  function buffer(w, h) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(w);
    canvas.height = Math.ceil(h);
    return canvas.getContext('2d');
  }
  // A 1x1 transparent AVIF used to ask the decoder, rather than the user agent
  // string, whether this browser can paint AVIF. Browsers that only support
  // WebP skip the preloads as well as the AVIF requests.
  const AVIF_PROBE =
    'AAAAHGZ0eXBhdmlmAAAAAG1pZjFhdmlmbWlhZgAAAXBtZXRhAAAAAAAAACFoZGxyAAAAAAAAAABwaWN0AAAAAAAAAAAAAAAAAAAAAA5waXRtAAAAAAABAAAANGlsb2MAAAAAREAAAgABAAAAAAGUAAEAAAAAAAAAGAACAAAAAAGsAAEAAAAAAAAAEwAAADhpaW5mAAAAAAACAAAAFWluZmUCAAAAAAEAAGF2MDEAAAAAFWluZmUCAAAAAAIAAGF2MDEAAAAAr2lwcnAAAACKaXBjbwAAAAxhdjFDgSACAAAAABRpc3BlAAAAAAAAAAEAAAABAAAAEHBpeGkAAAAAAwgICAAAAAxhdjFDgQAcAAAAAA5waXhpAAAAAAEIAAAAOGF1eEMAAAAAdXJuOm1wZWc6bXBlZ0I6Y2ljcDpzeXN0ZW1zOmF1eGlsaWFyeTphbHBoYQAAAAAdaXBtYQAAAAAAAAACAAEDgQIDAAIEhAIFhgAAABppcmVmAAAAAAAAAA5hdXhsAAIAAQABAAAAM21kYXQSAAoHOAAGEBDQaTILHIAppppEAACwE3ISAAoEGAAGFTIJHICmkQACIR5I';
  const SMALL_TIER_WIDTH = 600;
  const SMALL_TIER_PARTS = new Set(['Rest', 'Grove', 'Thistles', 'Clouds', 'Clouds2', 'Clouds3', 'Clouds4', 'Reeds']);
  let avifSupport;
  function supportsAvif() {
    if (!avifSupport) {
      avifSupport = Promise.resolve().then(async () => {
        if (
          typeof createImageBitmap !== 'function' ||
          typeof Blob !== 'function' ||
          typeof atob !== 'function'
        )
          return false;
        try {
          const raw = atob(AVIF_PROBE);
          const bytes = new Uint8Array(raw.length);
          for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
          const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/avif' }));
          bitmap.close?.();
          return true;
        } catch {
          return false;
        }
      });
    }
    return avifSupport;
  }
  function gradient(c, y0, y1, stops) {
    const g = c.createLinearGradient(0, y0, 0, y1);
    stops.forEach(([p, color]) => g.addColorStop(p, color));
    return g;
  }
  function glow(c, x, y, r, color, strength) {
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, rgb(color, strength));
    g.addColorStop(0.26, rgb(color, strength * 0.55));
    g.addColorStop(1, rgb(color, 0));
    c.fillStyle = g;
    c.fillRect(x - r, y - r, r * 2, r * 2);
  }
  function circle(c, x, y, r, color) {
    c.fillStyle = color;
    c.beginPath();
    c.arc(x, y, r, 0, 2 * PI);
    c.fill();
  }
  function path(c, d, fill, stroke, width) {
    const shape = new Path2D(d);
    if (fill) {
      c.fillStyle = fill;
      c.fill(shape);
    }
    if (stroke) {
      c.strokeStyle = stroke;
      c.lineWidth = width;
      c.stroke(shape);
    }
  }

  // The two suns are a contact binary: Saphene is the blue companion fused to
  // Mora's lower-right limb, and the pair rises and sets as one body. Iridis
  // crosses midnight. The companion offset matches the sun-pair sprite.
  const SUN_COMPANION = [44.33, 33];
  const celestial = [
    {
      start: 5.4,
      length: 17,
      color: [143, 224, 255],
      corona: [104, 198, 255],
      size: 14,
      companion: true,
    },
    {
      start: 5.4,
      length: 17,
      color: [255, 127, 68],
      corona: [255, 205, 124],
      size: 24,
      lead: true,
    },
    { start: 20.6, length: 9.7, color: [108, 239, 181], size: 54, moon: true },
  ];
  function lightsAt(w, hour) {
    return celestial
      .map((body) => {
        const u = ((hour - body.start + 24) % 24) / body.length;
        const alt = u < 1 ? Math.sin(PI * u) : 0;
        const [ox, oy] = body.companion ? SUN_COMPANION : [0, 0];
        return {
          ...body,
          x: w * (0.19 + 0.62 * u) + ox,
          y: 365 - 254 * alt + oy,
          power: ease(alt * 3),
        };
      })
      .filter((body) => body.power > 0);
  }
  // A unit vector towards each light. Horizontal direction is relative to
  // the viewing axis, not relative to the cropped position of the Envoy.
  function sourceLights(w, hour, cover) {
    return lightsAt(w, hour).map((body) => {
      const elevation = clamp((365 - body.y) / 254);
      const dx = (body.x / w - 0.5) / 0.31;
      const dy = -(0.16 + 0.84 * elevation);
      const length = Math.hypot(dx, dy);
      const strength =
        body.power * (body.moon ? 0.58 : body.size === 14 ? 0.77 : 1) * (1 - 0.975 * cover ** 1.32);
      const color = blend(body.color, [255, 249, 221], body.moon ? 0.12 : elevation * 0.43);
      return { ...body, dx: dx / length, dy: dy / length, elevation, strength, color };
    });
  }
  // Cached relief on the sprite and stalks. Removing an offset copy of the
  // alpha silhouette leaves only the edges that face that particular light.
  function illuminate(surface, lights, actor = false) {
    const w = surface.width,
      h = surface.height;
    const c = buffer(w, h);
    c.drawImage(surface, 0, 0);
    c.globalCompositeOperation = 'source-atop';
    const scale = actor ? h / 680 : 1;
    const trim = actor ? 1280 * scale - w : 0;
    for (const { dx, dy, strength, color, elevation } of lights) {
      if (strength < 0.035) continue;
      const tx = actor ? 410 * scale - trim : w * 0.5,
        ty = actor ? 205 * scale : h * 0.44;
      const radius = actor ? 194 * scale : Math.max(w, h) * 0.42;
      const ramp = c.createLinearGradient(
        tx - dx * radius,
        ty - dy * radius,
        tx + dx * radius,
        ty + dy * radius
      );
      ramp.addColorStop(0, rgb([9, 15, 29], strength * 0.26));
      ramp.addColorStop(0.45, rgb([15, 25, 31], 0));
      ramp.addColorStop(0.67, rgb(color, strength * (actor ? 0.065 : 0.17)));
      ramp.addColorStop(1, rgb(color, strength * (actor ? 0.255 : 0.49)));
      c.fillStyle = ramp;
      c.fillRect(0, 0, w, h);
      const rim = buffer(w, h);
      const reach = actor ? scale * (1.7 + 2.8 * (1 - elevation)) : 1.6;
      rim.drawImage(surface, 0, 0);
      rim.globalCompositeOperation = 'destination-out';
      rim.drawImage(surface, -dx * reach, -dy * reach);
      rim.globalCompositeOperation = 'source-in';
      // A vertical outline catches light on the figure. The horizontal
      // rock already has a reflection and must meet the meadow without a stripe.
      rim.fillStyle = actor
        ? gradient(rim, 310 * scale, 370 * scale, [
            [0, rgb(color)],
            [1, rgb(color, 0.055)],
          ])
        : rgb(color);
      rim.fillRect(0, 0, w, h);
      c.globalAlpha = strength * (actor ? 0.51 : 0.55);
      c.drawImage(rim.canvas, 0, 0);
      c.globalAlpha = 1;
      if (!actor) continue;
      // Sculpt the hood, shoulder and knee independently as the suns cross.
      glow(c, (420 + dx * 47) * scale - trim, (158 + dy * 54) * scale, 109 * scale, color, 0.22 * strength);
      glow(c, (328 + dx * 47) * scale - trim, (214 + dy * 47) * scale, 87 * scale, color, 0.14 * strength);
      glow(c, (523 + dx * 38) * scale - trim, (316 + dy * 48) * scale, 77 * scale, color, 0.19 * strength);
      // Grazing light catches the shelf. Project the seated silhouette from
      // its contact line onto the snow; low suns throw long oblique shadows.
      c.save();
      c.translate(-trim, 0);
      c.scale(scale, scale);
      // Soften the transition into the ground along the sloping rock.
      // Restrict the glint to the visible shelf beyond the boot.
      const reflection = 853 + dx * 272;
      c.save();
      c.translate(reflection, 437 + (reflection - 853) * 0.098);
      c.transform(1, 0.098, 0, 0.31, 0, 0);
      glow(c, 0, 0, Math.min(428, reflection - 485), color, strength * 0.4);
      c.restore();
      const shadow = buffer(496, 450);
      shadow.drawImage(surface, 200 * scale - trim, 0, 496 * scale, 420 * scale, 0, 0, 496, 420);
      shadow.globalCompositeOperation = 'destination-in';
      shadow.fillStyle = gradient(shadow, 365, 420, [
        [0, '#000'],
        [1, 'transparent'],
      ]);
      shadow.fillRect(0, 0, 496, 450);
      const shoulder = shadow.createLinearGradient(0, 0, 132, 0);
      shoulder.addColorStop(0, 'transparent');
      shoulder.addColorStop(1, '#000');
      shadow.fillStyle = shoulder;
      shadow.fillRect(0, 0, 496, 450);
      shadow.globalCompositeOperation = 'source-in';
      shadow.fillStyle = '#0c1321';
      shadow.fillRect(0, 0, 496, 450);
      c.globalAlpha = 0.5 * strength;
      c.translate(455, 429);
      c.transform(1, 0, dx * (1.47 - 0.84 * elevation), -(0.2 + 0.47 * (1 - elevation)), 0, 0);
      c.filter = 'blur(5px)';
      c.drawImage(shadow.canvas, -255, -420);
      c.restore();
    }
    return c.canvas;
  }
  // Two pre-integrated lighting angles share an opacity field. Add premultiplied
  // values so there is no ghost as the light changes from west to east.
  function cloudAtlas(img, L, lights) {
    const w = img.width,
      h = 464;
    const c = buffer(w, h);
    let left = 0.055,
      right = 0.055;
    for (const source of lights) {
      left += source.strength * (1 - source.dx);
      right += source.strength * (1 + source.dx);
    }
    c.globalAlpha = left / (left + right);
    c.drawImage(img, 0, 0, w, h, 0, 0, w, h);
    c.globalCompositeOperation = 'lighter';
    c.globalAlpha = right / (left + right);
    c.drawImage(img, 0, h, w, h, 0, 0, w, h);
    c.globalAlpha = 1;
    const shade = blend(L.top, L.mid, 0.22).map((v) => v * 0.66);
    // Keep headroom for spectral scattering on the sunward face.
    const lit = blend(L.white, L.mid, 0.21 + 0.29 * L.clouds).map((v) => v * (0.95 + 0.04 * L.clouds));
    const range = lit.map((v, i) => Math.max(0, v - shade[i]));
    c.globalCompositeOperation = 'multiply';
    c.fillStyle = rgb(range);
    c.fillRect(0, 0, w, h);
    c.globalCompositeOperation = 'lighter';
    c.fillStyle = rgb(shade);
    c.fillRect(0, 0, w, h);
    c.globalCompositeOperation = 'destination-in';
    c.drawImage(img, 0, 0, w, h, 0, 0, w, h);
    return c.canvas;
  }
  // Reuse a small cloud mask for all visible light sources. Everything is
  // composited, so assets on a separate wiki image host need no pixel reads.
  function opticsScale(w, canvas) {
    return Math.min(0.45, 650 / w, canvas.width / w);
  }
  function scattering(w, lights, L, canvas, atlas) {
    if (!lights.length || L.clouds < 0.001 || L.clouds > 0.97) return null;
    const scale = opticsScale(w, canvas);
    const width = Math.ceil(w * scale),
      height = Math.ceil(540 * scale);
    const layer = () => buffer(width, height);
    const ground = buffer(canvas.width, canvas.height);
    ground.scale(canvas.width / w, canvas.height / 720);
    // The two suns illuminate different regions of the moving field. Apply
    // their chromaticities separately, before the much brighter forward lobe.
    const field = () => {
      const c = layer();
      c.scale(scale, scale);
      return c;
    };
    const sources = lights.map((body) => ({
      disk: buffer(1, 1),
      radius: body.size * scale,
      size: body.size,
      // Visible scattering uses the corona colour; the surface lighting keeps
      // the warmer body colour supplied by sourceLights().
      color: body.corona || body.color,
      moon: body.moon,
      rim: field(),
      haze: field(),
    }));
    const fx = {
      width,
      height,
      scale,
      cover: L.clouds,
      sources,
      tint: field(),
      diffuse: field(),
      ground,
      mask: layer(),
      depth: layer(),
      gap: layer(),
      atlas,
      rays: layer(),
      edge: layer(),
      shade: buffer(1, 1),
    };
    positionScattering(fx, w, lights);
    return fx;
  }
  // Keep the corona, cloud samples and rays on the moving disc between
  // changes to the heavier terrain textures. Reuse the small optical maps.
  function positionScattering(fx, w, lights) {
    const { width, height, scale, tint, diffuse, sources } = fx;
    if (
      lights.every(
        (body, i) =>
          sources[i].x === body.x * scale &&
          sources[i].y === body.y * scale &&
          sources[i].strength === body.strength
      )
    )
      return;
    tint.clearRect(0, 0, width / scale, height / scale);
    diffuse.clearRect(0, 0, width / scale, height / scale);
    lights.forEach((body, index) => {
      const { x, y, moon, strength } = body;
      const source = sources[index];
      const { rim, haze } = source;
      source.x = x * scale;
      source.y = y * scale;
      source.strength = strength;
      rim.clearRect(0, 0, width / scale, height / scale);
      haze.clearRect(0, 0, width / scale, height / scale);
      const color =
        body.corona || (moon ? [88, 249, 185] : body.size === 14 ? [90, 201, 255] : [255, 127, 49]);
      const radius = Math.max(442, Math.min(835, w * 0.58));
      const cast = tint.createRadialGradient(x, y, 0, x, y, radius);
      const amount = clamp(1.19 * strength);
      cast.addColorStop(0, rgb(color, amount));
      cast.addColorStop(0.36, rgb(color, 0.85 * amount));
      cast.addColorStop(1, rgb(color, 0));
      tint.fillStyle = cast;
      tint.fillRect(0, 0, w, 540);
      const scatter = body.corona
        ? blend(body.corona, [255, 248, 226], moon ? 0.08 : 0.22)
        : moon
          ? [76, 245, 194]
          : body.size === 14
            ? [121, 217, 255]
            : [255, 156, 64];
      glow(diffuse, x, y, body.size * 7.5 + 43, scatter, 0.44 * strength);
      glow(diffuse, x, y, body.size * 2.85 + 13, scatter, 0.47 * strength);
      const pearl = blend(color, [255, 249, 228], moon ? 0.22 : 0.38);

      glow(rim, x, y, 250, color, 0.76);
      glow(rim, x, y, 124, pearl, 0.97);

      glow(haze, x, y, moon ? 230 : 357, pearl, moon ? 0.53 : 0.65);
      glow(haze, x, y, moon ? 89 : 108, color, 0.75);
      // More scattering below the sun in the denser air above the trees.
      haze.save();
      haze.translate(x, Math.min(270, y));
      haze.scale(1, 0.58);
      glow(haze, 0, 251, 182, color, moon ? 0.17 : 0.29);
      haze.restore();
    });
  }
  // Long shafts projecting through the cloud gaps. The sprite is masked by
  // the cloud map in shineThrough, so each shaft survives only through an
  // opening and fades naturally as the banks drift across it.
  const beamCache = new Map();
  function beamSprite(body) {
    const { size, color, moon } = body;
    const key = size + ':' + color.join(',');
    if (beamCache.has(key)) return beamCache.get(key);
    const S = 512,
      R = S / 2;
    const c = buffer(S, S);
    const tint = color;
    const pearl = blend(tint, [255, 250, 232], moon ? 0.28 : 0.44);
    const hot = blend(tint, [255, 255, 246], moon ? 0.5 : 0.78);
    const rand = random(moon ? 917 : size === 14 ? 149 : 673);
    c.translate(R, R);
    c.globalCompositeOperation = 'lighter';
    const wedge = (angle, length, spread, tone, power) => {
      const g = c.createRadialGradient(0, 0, 0, 0, 0, length);
      g.addColorStop(0, rgb(tone, power));
      g.addColorStop(0.24, rgb(tone, power * 0.76));
      g.addColorStop(0.58, rgb(tone, power * 0.3));
      g.addColorStop(0.84, rgb(tone, power * 0.06));
      g.addColorStop(1, rgb(tone, 0));
      c.fillStyle = g;
      c.beginPath();
      c.moveTo(0, 0);
      c.arc(0, 0, length, angle - spread, angle + spread);
      c.closePath();
      c.fill();
    };
    const shaft = (angle, length, spread, power) => {
      wedge(angle, length, spread * 2.6, tint, power * 0.42);
      wedge(angle, length, spread, pearl, power * 0.56);
      wedge(angle, length * 0.9, spread * 0.5, hot, power * 0.24);
    };
    // Irregular long shafts. A few slow angular waves leave broad bright
    // directions and quieter ones instead of an even star.
    for (let i = 0; i < 20; i++) {
      const angle = ((i + 0.5) / 20) * 2 * PI + (rand() - 0.5) * 0.34;
      const wave =
        0.56 +
        0.24 * Math.sin(angle * 3 + 0.6) +
        0.18 * Math.sin(angle * 5 - 1.2) +
        (rand() - 0.5) * 0.32;
      const power = (0.24 + rand() * 0.5) * clamp(wave);
      const length = R * (0.34 + rand() * 0.64);
      const spread = 0.02 + rand() * 0.048;
      shaft(angle, length, spread, power);
    }
    // A few wider, fainter fans soften the bundle near the light.
    for (let i = 0; i < 8; i++) {
      const angle = rand() * 2 * PI;
      wedge(angle, R * (0.45 + rand() * 0.45), 0.07 + rand() * 0.1, tint, 0.07 + rand() * 0.08);
      wedge(angle, R * (0.4 + rand() * 0.4), 0.03 + rand() * 0.035, pearl, 0.09 + rand() * 0.1);
    }
    const result = { canvas: c.canvas };
    beamCache.set(key, result);
    return result;
  }
  function shineThrough(c, fx) {
    const { mask, gap, rays, edge, width, height, scale, shade, sources } = fx;
    const cloud = mask.canvas;
    const total = sources.reduce((sum, body) => sum + body.strength, 0);
    shade.clearRect(0, 0, 1, 1);
    shade.globalCompositeOperation = 'lighter';
    c.save();
    // Multiply only the cloud body, preserving its internal contrast. A
    // backlit core diffuses the disc even where it is too thick to see through.
    const throughCloud = (layer, mode, power, extinction) => {
      edge.clearRect(0, 0, width, height);
      edge.globalCompositeOperation = 'source-over';
      edge.drawImage(cloud, 0, 0);
      edge.globalCompositeOperation = 'source-in';
      edge.drawImage(layer, 0, 0);
      edge.globalCompositeOperation = 'destination-out';
      edge.globalAlpha = extinction;
      edge.drawImage(fx.depth.canvas, 0, 0);
      edge.globalAlpha = 1;
      c.globalCompositeOperation = mode;
      c.globalAlpha = power;
      c.drawImage(edge.canvas, 0, 0, width / scale, height / scale);
    };
    throughCloud(fx.tint.canvas, 'multiply', 0.78, 0.59);
    throughCloud(fx.diffuse.canvas, 'lighter', 0.98, 0.8);
    // Cloud gaps are needed once per frame for every light source.
    gap.clearRect(0, 0, width, height);
    gap.globalCompositeOperation = 'source-over';
    gap.globalAlpha = 1;
    gap.fillStyle = '#fff';
    gap.fillRect(0, 0, width, height);
    gap.globalCompositeOperation = 'destination-out';
    gap.drawImage(cloud, 0, 0);
    const cloudGate = clamp(fx.cover * 2.2);
    for (const { disk, x, y, radius, strength, size, color, moon, rim, haze } of sources) {
      // Estimate the occulted fraction across the disc. The 1px composite
      // drives the direct illumination of the foreground as the cloud passes.
      disk.clearRect(0, 0, 1, 1);
      disk.globalCompositeOperation = 'lighter';
      disk.globalAlpha = 1 / 9;
      for (let i = -1; i <= 1; i++)
        for (let j = -1; j <= 1; j++) {
          disk.drawImage(cloud, x + i * 0.61 * radius - 0.5, y + j * 0.61 * radius - 0.5, 1, 1, 0, 0, 1, 1);
        }
      shade.globalAlpha = strength / Math.max(1, total);
      shade.drawImage(disk.canvas, 0, 0);

      // Long light shafts from the cached beam sprite, clipped to the gaps
      // between clouds. They fade as the cloud banks drift over the light.
      const zoom = (target, k) => target.drawImage(cloud, x * (1 - k), y * (1 - k), width * k, height * k);
      rays.clearRect(0, 0, width, height);
      rays.globalCompositeOperation = 'source-over';
      rays.globalAlpha = 1;
      const reach = 620 * scale;
      rays.drawImage(beamSprite({ size, color, moon }).canvas, x - reach, y - reach, reach * 2, reach * 2);
      rays.globalCompositeOperation = 'lighter';
      rays.globalAlpha = 0.32;
      rays.drawImage(haze.canvas, 0, 0);
      rays.globalAlpha = 1;
      rays.globalCompositeOperation = 'destination-in';
      rays.drawImage(gap.canvas, 0, 0);
      // Only a cloud edge facing an opening receives a silver lining.
      edge.clearRect(0, 0, width, height);
      edge.globalCompositeOperation = 'source-over';
      edge.drawImage(cloud, 0, 0);
      edge.globalCompositeOperation = 'destination-out';
      edge.globalAlpha = 0.72;
      zoom(edge, 1.09);
      edge.globalAlpha = 0.81;
      zoom(edge, 1.4);
      edge.globalAlpha = 1;
      edge.globalCompositeOperation = 'source-in';
      edge.drawImage(rim.canvas, 0, 0);
      c.globalCompositeOperation = 'screen';
      c.globalAlpha = clamp(strength * cloudGate * (moon ? 0.45 : 0.82));
      c.drawImage(rays.canvas, 0, 0, width / scale, height / scale);
      c.globalCompositeOperation = 'lighter';
      c.globalAlpha = clamp((moon ? 0.2 : 0.32) + strength * (moon ? 0.8 : 1.25));
      c.drawImage(edge.canvas, 0, 0, width / scale, height / scale);
    }
    c.restore();
    shade.globalCompositeOperation = 'source-in';
    shade.globalAlpha = 1;
    shade.fillStyle = '#101f33';
    shade.fillRect(0, 0, 1, 1);
  }
  function winterClouds(c, img, w, travel, cover, fx, time = 0) {
    if (fx) {
      fx.mask.clearRect(0, 0, fx.width, fx.height);
      fx.depth.clearRect(0, 0, fx.width, fx.height);
    }
    if (cover < 0.001) return;
    const size = Math.max(880, w);
    const bank = (upper, y, width, height, offset, alpha) => {
      if (alpha < 0.001) return;
      const row = upper ? 0 : 276,
        rows = upper ? 276 : 188;
      c.save();
      c.globalAlpha = clamp(alpha);
      const origin = (((offset % width) + width) % width) - width;
      for (let x = origin; x < w; x += width) {
        c.drawImage(img, 0, row, 1088, rows, x, y, width, height);
        if (fx) {
          const { mask, scale } = fx;
          mask.globalAlpha = fx.depth.globalAlpha = c.globalAlpha;
          fx.depth.drawImage(
            fx.atlas,
            0,
            928 + row / 4,
            272,
            rows / 4,
            x * scale,
            y * scale,
            width * scale,
            height * scale
          );
          mask.drawImage(img, 0, row, 1088, rows, x * scale, y * scale, width * scale, height * scale);
        }
      }
      c.restore();
    };
    const fair = ease(cover / 0.1);
    const high = ease((cover - 0.12) / 0.88);
    // Different condensation heights, scales and wind speeds. The nearest
    // bank is overhead, leaving the horizon readable even in a snow squall.
    // Slow breathing offsets and scale changes let the billows evolve instead
    // of sliding as one rigid sheet.
    const breath = (phase, speed = 1) => Math.sin(time * 0.085 * speed + phase);
    bank(
      false,
      185 + breath(0.2) * 4,
      size * 1.07 * (1 + breath(1.3, 0.7) * 0.012),
      139,
      travel * 0.32 + size * 0.16 + breath(2.1) * 18,
      0.47 * fair
    );
    bank(
      true,
      8 - 107 * high + breath(3.4) * 5,
      size * 1.64 * (1 + breath(0.7, 0.9) * 0.012),
      323 + high * 78,
      travel * 0.76 - size * 0.306 + breath(1.7) * 26,
      fair
    );
    bank(
      false,
      38 - 34 * high + breath(4.4) * 3,
      size * 1.45 * (1 + breath(2.6, 0.8) * 0.01),
      211,
      travel * 0.53 + size * 0.91 + breath(0.9) * 14,
      cover * 0.67
    );
    bank(
      true,
      -372 + high * 83 + breath(5.1, 0.6) * 5,
      size * 2.02,
      509,
      travel * 1.13 - size * 0.93 + breath(2.9, 1.1) * 30,
      0.12 * fair + 0.78 * high
    );
    bank(
      false,
      -223 + breath(1.1, 0.55) * 4,
      size * 2.66,
      438,
      travel * 1.59 - size * 0.93 + breath(3.3, 1.2) * 24,
      high * 0.87
    );
    if (fx) {
      fx.cover = cover;
      shineThrough(c, fx);
    }
  }
  function heavens(c, w, L, rand) {
    c.fillStyle = gradient(c, 0, 470, [
      [0, rgb(L.top)],
      [0.53, rgb(L.mid)],
      [0.86, rgb(L.haze)],
      [1, rgb(L.white)],
    ]);
    c.fillRect(0, 0, w, 720);
    if (L.night > 0.01) {
      for (let i = 0; i < w * 0.34; i++) {
        const x = rand() * w,
          y = rand() * 355;
        circle(
          c,
          x,
          y,
          0.22 + rand() * 0.82,
          rgb([213, 249, 242], rand() * L.night * (1 - y / 400) * (1 - L.clouds))
        );
      }
    }
  }
  // Follow consecutive clock readings exactly. Ease manual seeks and clock
  // corrections along the shortest arc, including the stroke of midnight.
  function advanceHour(hour, target, dt) {
    if (hour === undefined) return target;
    const delta = ((target - hour + 36) % 24) - 12;
    if (Math.abs(delta) < 0.002) return target;
    const step = Math.min(Math.abs(delta) * (1 - Math.exp(-dt / 0.115)), 18 * dt, 0.73);
    return (hour + Math.sign(delta) * step + 24) % 24;
  }
  // Iridis: the game draws a textured sphere inside a ragged ring of green
  // light, with a dark gap between them and a wide wash outside. This sprite
  // is the ring and wash; the moon face is drawn over it by drawBodies.
  const moonCache = new Map();
  function moonHalo(body) {
    const { size, color } = body;
    const reach = 300;
    const key = size + ':' + color.join(',');
    if (moonCache.has(key)) return moonCache.get(key);
    const R = 320;
    const c = buffer(R * 2, R * 2);
    const tint = color;
    const pearl = blend(tint, [214, 255, 236], 0.45);
    const hot = blend(tint, [245, 255, 248], 0.72);
    const ringR = size * 1.56;
    const band = size * 0.46;
    const rand = random(1193);
    c.translate(R, R);
    c.scale(R / reach, R / reach);
    c.globalCompositeOperation = 'lighter';
    const norm = (radius) => Math.max(0, Math.min(1, radius / reach));
    const stops = (g, entries) => {
      for (const [radius, tone, alpha] of entries) g.addColorStop(norm(radius), rgb(tone, alpha));
    };
    // Wide green wash, kept empty around the disc so the light appears as a
    // ring rather than a filled ball.
    const halo = c.createRadialGradient(0, 0, 0, 0, 0, reach);
    stops(halo, [
      [0, tint, 0],
      [ringR * 0.8, tint, 0],
      [ringR * 0.98, tint, 0.05],
      [ringR * 1.03, pearl, 0.13],
      [ringR + band * 0.7, tint, 0.09],
      [ringR + size * 1.1, tint, 0.045],
      [ringR + size * 2.6, tint, 0.015],
      [reach * 0.62, tint, 0.004],
      [reach, tint, 0],
    ]);
    c.fillStyle = halo;
    c.fillRect(-reach, -reach, reach * 2, reach * 2);
    // The base of the ring band. Radial fibres break up both edges so the
    // band never reads as a compass circle.
    const core = c.createRadialGradient(0, 0, 0, 0, 0, reach);
    stops(core, [
      [ringR - band * 0.64, tint, 0],
      [ringR - band * 0.47, tint, 0.08],
      [ringR - band * 0.25, pearl, 0.26],
      [ringR, pearl, 0.4],
      [ringR + band * 0.25, pearl, 0.3],
      [ringR + band * 0.47, tint, 0.1],
      [ringR + band * 0.66, tint, 0],
    ]);
    c.fillStyle = core;
    c.fillRect(-reach, -reach, reach * 2, reach * 2);
    const puff = (angle, radius, length, width, tone, power) => {
      c.save();
      c.rotate(angle);
      c.translate(radius, 0);
      c.scale(1, width / length);
      const g = c.createRadialGradient(0, 0, 0, 0, 0, length);
      g.addColorStop(0, rgb(tone, power));
      g.addColorStop(0.36, rgb(tone, power * 0.64));
      g.addColorStop(0.72, rgb(tone, power * 0.2));
      g.addColorStop(1, rgb(tone, 0));
      c.fillStyle = g;
      c.fillRect(-length, -length, length * 2, length * 2);
      c.restore();
    };
    // Fibres vary around the circumference; a few dim stretches remain.
    const count = 190;
    for (let i = 0; i < count; i++) {
      const angle = ((i + rand()) / count) * 2 * PI;
      const wave =
        0.55 +
        0.25 * Math.sin(angle * 3 + 0.4) +
        0.17 * Math.sin(angle * 7 - 1.1) +
        (rand() - 0.5) * 0.34;
      const strength = clamp(wave);
      if (strength < 0.07) continue;
      const wobble = Math.sin(angle * 5 + 0.7) * band * 0.16 + Math.sin(angle * 11 - 0.3) * band * 0.07;
      const radius = ringR + wobble + (rand() - 0.5) * band * 0.62;
      const length = size * (0.1 + rand() * 0.26);
      const width = size * (0.02 + rand() * 0.045);
      const power = (0.2 + rand() * 0.3) * strength;
      puff(angle, radius, length, width * 2.2, tint, power * 0.5);
      puff(angle, radius, length * 0.9, width, pearl, power);
      if (strength > 0.32) puff(angle, radius, length * 0.7, width * 0.34, hot, power * 0.46);
    }
    // A few longer fibres reach out of the band.
    for (let i = 0; i < 40; i++) {
      const angle = rand() * 2 * PI;
      const radius = ringR + (rand() - 0.5) * band * 0.8;
      const length = size * (0.16 + rand() * 0.28);
      const width = size * (0.014 + rand() * 0.022);
      puff(angle, radius, length, width, i % 3 ? tint : pearl, 0.07 + rand() * 0.08);
    }
    const result = { canvas: c.canvas, reach };
    moonCache.set(key, result);
    return result;
  }
  // One cached sprite per body: a hot centre, a coloured crater, a wide even
  // falloff for the air around it, and a soft corona of uneven rays. The
  // anamorphic streak and the ghost chain stay in the lens plate below.
  const bloomCache = new Map();
  function sunBloom(body, withRays = true, reachLimit = 0) {
    const { size, color, corona } = body;
    const reach = reachLimit || (size === 14 ? 260 : 380);
    const tint = corona || color;
    const key = size + ':' + tint.join(',') + (withRays ? '' : ':halo') + ':' + reach;
    if (bloomCache.has(key)) return bloomCache.get(key);
    const R = 320;
    const c = buffer(R * 2, R * 2);
    const pearl = blend(tint, [255, 251, 240], 0.6);
    const hot = blend(tint, [255, 255, 246], 0.84);
    c.translate(R, R);
    c.scale(R / reach, R / reach);
    c.globalCompositeOperation = 'lighter';
    const layer = (radius, tone, stops) => {
      const g = c.createRadialGradient(0, 0, 0, 0, 0, radius);
      for (const [p, a] of stops) g.addColorStop(p, rgb(tone, a));
      c.fillStyle = g;
      c.fillRect(-radius, -radius, radius * 2, radius * 2);
    };
    layer(reach, tint, [
      [0, 0.42],
      [0.06, 0.36],
      [0.14, 0.255],
      [0.26, 0.165],
      [0.42, 0.083],
      [0.6, 0.035],
      [0.8, 0.01],
      [1, 0],
    ]);
    layer(reach * 0.44, pearl, [
      [0, 0.58],
      [0.1, 0.46],
      [0.24, 0.28],
      [0.42, 0.135],
      [0.64, 0.047],
      [0.84, 0.011],
      [1, 0],
    ]);
    layer(size * 4.1, pearl, [
      [0, 0.72],
      [0.16, 0.56],
      [0.35, 0.3],
      [0.58, 0.105],
      [0.8, 0.026],
      [1, 0],
    ]);
    layer(size * 1.9, hot, [
      [0, 0.94],
      [0.3, 0.62],
      [0.6, 0.22],
      [1, 0],
    ]);
    // The fused sun sprite already carries the irregular corona, so pair halos
    // can omit the star spikes and keep only their wide atmospheric light.
    if (withRays) {
      // Rays fade out towards their tips and never reach the outer halo's
      // boundary. A wide coloured sheath and a narrow pearl core share one axis.
      const rayScale = reach / 380;
      const rayStops = (power) => [
        [0, power],
        [0.14, power * 0.74],
        [0.34, power * 0.42],
        [0.6, power * 0.14],
        [0.84, power * 0.028],
        [1, 0],
      ];
      const ray = (angle, length, width, tone, power) => {
        c.save();
        c.rotate(angle);
        c.scale(1, width / length);
        const g = c.createRadialGradient(0, 0, 0, 0, 0, length);
        for (const [p, a] of rayStops(power)) g.addColorStop(p, rgb(tone, a));
        c.fillStyle = g;
        c.fillRect(-length, -length, length * 2, length * 2);
        c.restore();
      };
      const rays = random(size === 14 ? 313 : 719);
      // Six main axes, at slightly uneven angles and lengths, read as one
      // continuous star instead of a compass rose.
      const axes = [0.45, 0.24, 0.37, 0.52, 0.21, 0.33];
      const widths = [5.8, 2.4, 3.6, 6.2, 2.0, 3.0];
      for (let i = 0; i < axes.length; i++) {
        const angle = (i * PI) / axes.length + (rays() - 0.5) * 0.1;
        const length = reach * axes[i] * 0.9 * (0.94 + rays() * 0.12);
        const width = widths[i] * rayScale;
        ray(angle, length, width * 2.4, tint, 0.1);
        ray(angle, length, width, pearl, 0.23);
        // A hair of hot light up the spine of the stronger rays.
        if (axes[i] > 0.29) ray(angle, length * 0.8, width * 0.34, hot, 0.26);
      }
      // Faint filaments fill the spaces between the axes.
      for (let i = 0; i < 20; i++) {
        const angle = rays() * PI;
        const length = reach * (0.07 + rays() * 0.15);
        const width = (0.8 + rays() * 1.8) * rayScale;
        ray(angle, length, width, i % 3 ? tint : pearl, 0.055 + rays() * 0.075);
      }
    }
    const result = { canvas: c.canvas, reach };
    bloomCache.set(key, result);
    return result;
  }
  const sunAuraCache = new Map();
  function sunAura(texture, body) {
    const tint = body.corona || body.color;
    const key = body.size + ':' + tint.join(',');
    if (sunAuraCache.has(key)) return sunAuraCache.get(key);
    // Lift the hot primary and its filigree out of the game sprite, mask away
    // the companion, and reuse it enlarged as the extra corona layer.
    const c = buffer(192, 192);
    c.drawImage(texture, 0, 0, 192, 192);
    c.globalCompositeOperation = 'destination-in';
    const mask = c.createRadialGradient(96, 97.5, 0, 96, 97.5, 52);
    mask.addColorStop(0, 'rgba(255,255,255,1)');
    mask.addColorStop(0.72, 'rgba(255,255,255,1)');
    mask.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = mask;
    c.fillRect(0, 0, 192, 192);
    // The extra layer is a corona, not a bigger white disc: warm the extracted
    // core to the star's corona colour so it reads as plasma around the limb.
    c.globalCompositeOperation = 'source-atop';
    const warm = c.createRadialGradient(96, 97.5, 0, 96, 97.5, 62);
    warm.addColorStop(0, rgb(blend(tint, [255, 255, 255], 0.15), 0.68));
    warm.addColorStop(0.46, rgb(tint, 0.58));
    warm.addColorStop(1, rgb(tint, 0));
    c.fillStyle = warm;
    c.fillRect(0, 0, 192, 192);
    c.globalCompositeOperation = 'source-over';
    // The sprite already carries a rim; keep the extra layer as a small halo
    // rather than enlarging the hot core into a red disc.
    const result = { canvas: c.canvas, k: 1.65 };
    sunAuraCache.set(key, result);
    return result;
  }
  // Saphene spills three slow, writhing lightning strands into Mora. Each has
  // a white-hot core inside a diffuse blue halo. They fan radially from the
  // blue star; the authentic bridge plate beneath keeps the two suns fused.
  const lightningRandom = random(9041);
  const lightningSegments = 22;
  const lightningStrands = Array.from({ length: 3 }, (_, lane) => ({
    lane: lane - 1,
    spread: 0.86 + lightningRandom() * 0.26,
    phase: lightningRandom() * 2 * PI,
    phase2: lightningRandom() * 2 * PI,
    drift: 0.045 + lightningRandom() * 0.035,
    seed: Math.floor(lightningRandom() * 1e9),
    jitter: Array.from({ length: lightningSegments + 1 }, () => lightningRandom() - 0.5),
  }));
  function valueNoise(x, seed) {
    const i = Math.floor(x);
    const f = x - i;
    const fade = f * f * (3 - 2 * f);
    const hash = (n) => {
      let h = Math.imul((n + seed) ^ 0x9e3779b9, 0x85ebca6b);
      h ^= h >>> 13;
      h = Math.imul(h, 0xc2b2ae35);
      h ^= h >>> 16;
      return (h >>> 0) / 4294967296 - 0.5;
    };
    return hash(i) + (hash(i + 1) - hash(i)) * fade;
  }
  function plasmaTransfer(c, lead, companion, time) {
    if (!companion || c.globalAlpha < 0.01) return;
    const base = c.globalAlpha;
    const dx = lead.x - companion.x,
      dy = lead.y - companion.y;
    const distance = Math.hypot(dx, dy);
    if (distance < 1) return;
    const fan = companion.size * 1.75;
    const passes = [
      [18, [36, 110, 255], 0.05],
      [10, [54, 140, 255], 0.16],
      [5, [100, 185, 255], 0.38],
      [2.5, [210, 240, 255], 0.6],
      [1.4, [255, 255, 255], 0.78],
    ];
    c.save();
    c.translate(companion.x, companion.y);
    c.rotate(Math.atan2(dy, dx));
    c.globalCompositeOperation = 'source-over';
    c.lineCap = 'round';
    c.lineJoin = 'round';
    c.filter = 'blur(0.6px)';
    const points = new Array(lightningSegments + 1);
    for (const bolt of lightningStrands) {
      const slow = time * bolt.drift;
      for (let i = 0; i <= lightningSegments; i++) {
        const t = i / lightningSegments;
        const env = Math.sin(PI * t);
        const lane = bolt.lane * fan * bolt.spread * t;
        const jag = bolt.jitter[i] * 1.7 * env;
        const n1 = valueNoise(t * 4.5 + slow + bolt.phase, bolt.seed) * 2.2 * env;
        const n2 = valueNoise(t * 9 - slow * 0.7 + bolt.phase2, bolt.seed + 131) * 1.2 * env;
        points[i] = [t * distance, lane + jag + n1 + n2];
      }
      for (const [width, color, alpha] of passes) {
        c.globalAlpha = base * alpha;
        c.lineWidth = width;
        c.strokeStyle = rgb(color, 1);
        c.beginPath();
        c.moveTo(points[0][0], points[0][1]);
        for (let i = 1; i <= lightningSegments; i++) c.lineTo(points[i][0], points[i][1]);
        c.stroke();
      }
    }
    c.filter = 'none';
    c.restore();
  }
  // The sprite carries a painted bridge. Remove only that corridor, leaving
  // both star cores intact, so the live transfer can sit behind the pair.
  const cleanSunsCache = new WeakMap();
  function cleanSuns(texture) {
    if (!texture || !texture.width || !texture.height) return texture;
    if (cleanSunsCache.has(texture)) return cleanSunsCache.get(texture);
    const clean = buffer(192, 192);
    clean.drawImage(texture, 0, 0, 192, 192);
    const erase = buffer(192, 192);
    erase.filter = 'blur(3px)';
    erase.strokeStyle = '#fff';
    erase.lineWidth = 60;
    erase.beginPath();
    erase.moveTo(96, 97.5);
    erase.lineTo(145.87, 134.63);
    erase.stroke();
    erase.filter = 'none';
    erase.globalCompositeOperation = 'destination-out';
    erase.beginPath();
    erase.arc(96, 97.5, 28.5, 0, 2 * PI);
    erase.fill();
    erase.beginPath();
    erase.arc(145.87, 134.63, 17, 0, 2 * PI);
    erase.fill();
    clean.globalCompositeOperation = 'destination-out';
    clean.drawImage(erase.canvas, 0, 0);
    clean.globalCompositeOperation = 'source-over';
    clean.canvas.midrathSource = texture;
    cleanSunsCache.set(texture, clean.canvas);
    return clean.canvas;
  }
  // Keep the real plasma fan on its own transparent plate. The cleaned base
  // and this plate are complements, so the sun pair keeps its original fusion
  // while the live layer can be animated behind the stars.
  const plasmaBridgeCache = new WeakMap();
  function plasmaBridge(texture) {
    if (!texture || !texture.width || !texture.height) return null;
    if (plasmaBridgeCache.has(texture)) return plasmaBridgeCache.get(texture);
    const bridge = buffer(192, 192);
    bridge.drawImage(texture, 0, 0, 192, 192);
    const mask = buffer(192, 192);
    mask.filter = 'blur(3px)';
    mask.strokeStyle = '#fff';
    mask.lineWidth = 60;
    mask.beginPath();
    mask.moveTo(96, 97.5);
    mask.lineTo(145.87, 134.63);
    mask.stroke();
    mask.filter = 'none';
    mask.globalCompositeOperation = 'destination-out';
    mask.beginPath();
    mask.arc(96, 97.5, 28.5, 0, 2 * PI);
    mask.fill();
    mask.beginPath();
    mask.arc(145.87, 134.63, 17, 0, 2 * PI);
    mask.fill();
    bridge.globalCompositeOperation = 'destination-in';
    bridge.drawImage(mask.canvas, 0, 0);
    bridge.globalCompositeOperation = 'source-over';
    plasmaBridgeCache.set(texture, bridge.canvas);
    return bridge.canvas;
  }
  // Enlarge only Mora's hot disc, not the pair's baked corona. The corona
  // layers keep their previous size, so the larger sun makes them relatively
  // smaller without scaling the plasma fan.
  const SUN_CORE_SCALE = 1.25;
  const sunCoreCache = new WeakMap();
  function sunCoreOverlay(texture) {
    if (!texture || !texture.width || !texture.height) return null;
    if (sunCoreCache.has(texture)) return sunCoreCache.get(texture);
    const c = buffer(192, 192);
    c.save();
    c.translate(96, 97.5);
    c.scale(SUN_CORE_SCALE, SUN_CORE_SCALE);
    c.translate(-96, -97.5);
    c.drawImage(texture, 0, 0, 192, 192);
    c.restore();
    c.globalCompositeOperation = 'destination-in';
    const r = 27 * SUN_CORE_SCALE;
    const mask = c.createRadialGradient(96, 97.5, r * 0.92, 96, 97.5, r * 1.04);
    mask.addColorStop(0, 'rgba(255,255,255,1)');
    mask.addColorStop(0.65, 'rgba(255,255,255,1)');
    mask.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = mask;
    c.fillRect(0, 0, 192, 192);
    c.globalCompositeOperation = 'source-over';
    sunCoreCache.set(texture, c.canvas);
    return c.canvas;
  }
  // Hard sun and plasma layers are composed before the whole pair is faded.
  // Applying opacity once to this single layer avoids the stream showing
  // through a semi-transparent sun during rise and set.
  const SUN_GROUP_SIZE = 240;
  const SUN_GROUP_SCALE = 2;
  const SUN_GROUP_PIXELS = SUN_GROUP_SIZE * SUN_GROUP_SCALE;
  let sunGroupLayer;
  function sunGroupContext() {
    if (!sunGroupLayer) sunGroupLayer = buffer(SUN_GROUP_PIXELS, SUN_GROUP_PIXELS);
    return sunGroupLayer;
  }
  function composeSunGroup(x, y, size, source, bridge, core, lead, companion, time, sunsTexture) {
    const g = sunGroupContext();
    const scale = size / 27;
    const art = 192 * scale;
    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
    g.clearRect(0, 0, SUN_GROUP_PIXELS, SUN_GROUP_PIXELS);
    g.restore();
    g.save();
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
    g.setTransform(
      SUN_GROUP_SCALE,
      0,
      0,
      SUN_GROUP_SCALE,
      (SUN_GROUP_SIZE / 2 - x) * SUN_GROUP_SCALE,
      (SUN_GROUP_SIZE / 2 - y) * SUN_GROUP_SCALE
    );
    g.drawImage(bridge, x - 96 * scale, y - 97.5 * scale, art, art);
    plasmaTransfer(g, lead, companion, time);
    g.drawImage(source, x - 96 * scale, y - 97.5 * scale, art, art);
    g.save();
    g.globalCompositeOperation = 'screen';
    g.drawImage(core, x - 96 * scale, y - 97.5 * scale, art, art);
    g.restore();
    g.restore();
    g.canvas.midrathSource = sunsTexture;
    return g.canvas;
  }
  function drawBodies(c, bodies, cover, moonTexture, sunsTexture, time = 0) {
    const companion = bodies.find((body) => body.companion);
    for (const body of bodies) {
      const { x, y, power, color, size, moon, lead } = body;
      c.save();
      c.globalAlpha = power * (1 - cover * 0.97);
      if (moon) {
        const halo = moonHalo(body);
        c.drawImage(halo.canvas, x - halo.reach, y - halo.reach, halo.reach * 2, halo.reach * 2);
        c.drawImage(moonTexture, x - size, y - size, 2 * size, 2 * size);
        // The glassy lunar face is lit by the same green light that feeds the
        // ring: a screen veil washes the relief and spills just past the limb.
        c.save();
        c.globalCompositeOperation = 'screen';
        const veil = c.createRadialGradient(x, y, 0, x, y, size * 1.3);
        veil.addColorStop(0, 'rgba(190,255,228,.22)');
        veil.addColorStop(0.45, 'rgba(130,255,205,.28)');
        veil.addColorStop(0.78, 'rgba(108,239,181,.22)');
        veil.addColorStop(1, 'rgba(108,239,181,0)');
        c.fillStyle = veil;
        c.fillRect(x - size * 1.3, y - size * 1.3, size * 2.6, size * 2.6);
        c.restore();
      } else if (body.companion) {
        // The fused sprite supplies Saphene's disc and hot core; it also needs
        // its own compact blue corona instead of borrowing Mora's orange one.
        const bloom = sunBloom(body, true, 88);
        c.drawImage(bloom.canvas, x - bloom.reach, y - bloom.reach, bloom.reach * 2, bloom.reach * 2);
      } else if (lead && sunsTexture) {
        // One sprite for the contact binary. Measured on the 192px asset:
        // Mora's white core is centred at (96, 97.5) with radius 27. The real
        // plasma fan is split onto its own plate and drawn behind the stars.
        const source = cleanSuns(sunsTexture);
        const scale = size / 27;
        const art = 192 * scale;
        // Keep the previous coronal footprint, but put that bloom behind the
        // live transfer so the plasma streams are not washed out. The stars
        // themselves, and Mora's enlarged hot disc, are drawn after it.
        const aura = sunAura(source, body);
        const k = aura.k;
        c.save();
        c.globalCompositeOperation = 'screen';
        c.drawImage(aura.canvas, x - 96 * scale * k, y - 97.5 * scale * k, 192 * scale * k, 192 * scale * k);
        c.restore();
        const glare = glareSprite(body);
        const reach = 320;
        c.save();
        c.globalCompositeOperation = 'screen';
        c.drawImage(glare, x - reach, y - reach, reach * 2, reach * 2);
        c.restore();
        const bridge = plasmaBridge(sunsTexture);
        const core = sunCoreOverlay(sunsTexture);
        if (bridge && core) {
          const group = composeSunGroup(x, y, size, source, bridge, core, body, companion, time, sunsTexture);
          c.drawImage(
            group,
            x - SUN_GROUP_SIZE / 2,
            y - SUN_GROUP_SIZE / 2,
            SUN_GROUP_SIZE,
            SUN_GROUP_SIZE
          );
        } else {
          if (bridge) c.drawImage(bridge, x - 96 * scale, y - 97.5 * scale, art, art);
          plasmaTransfer(c, body, companion, time);
          c.drawImage(source, x - 96 * scale, y - 97.5 * scale, art, art);
          if (core) {
            c.save();
            c.globalCompositeOperation = 'screen';
            c.drawImage(core, x - 96 * scale, y - 97.5 * scale, art, art);
            c.restore();
          }
        }
      } else {
        const bloom = sunBloom(body);
        c.drawImage(bloom.canvas, x - bloom.reach, y - bloom.reach, bloom.reach * 2, bloom.reach * 2);
        // A small warm limb keeps the disc from reading as a flat white cutout.
        const disc = c.createRadialGradient(x, y, 0, x, y, size);
        disc.addColorStop(0, 'rgba(255,255,251,1)');
        disc.addColorStop(0.72, 'rgba(255,254,248,1)');
        disc.addColorStop(1, rgb(blend([255, 252, 243], color, 0.16), 1));
        c.fillStyle = disc;
        c.beginPath();
        c.arc(x, y, size, 0, 2 * PI);
        c.fill();
      }
      c.restore();
    }
  }

  // Lens artifacts are driven by light entering the camera, independently
  // of the diffuse glow that can still be seen behind an opaque cloud.
  const glareCache = new Map();
  function glareSprite(body) {
    const tint = body.corona || body.color;
    const key = body.size + ':' + tint.join(',') + (body.moon ? ':moon' : '');
    if (glareCache.has(key)) return glareCache.get(key);
    const c=buffer(512,512);
    const pearl=blend(tint,body.moon?[230,255,240]:[255,253,241],body.moon?.26:.68);
    c.translate(256,256);
    c.globalCompositeOperation='lighter';
    if(body.moon){
      glow(c,0,0,235,tint,.22);
      glow(c,0,0,89,pearl,.36);
    }else{
      // For the sun pair the bloom is part of the anamorphic plate: a soft
      // horizontal ellipse that the streak grows out of, plus a compact core.
      const warmPearl = blend(tint, [255, 235, 205], 0.48);
      glow(c,0,0,92,tint,.3);
      c.save();
      c.scale(2.4,.8);
      glow(c,0,0,100,tint,.58);
      glow(c,0,0,54,warmPearl,.44);
      c.restore();
    }
    function ray(angle,length,halfWidth,tone,power){
      c.save();
      c.rotate(angle);
      c.scale(1,halfWidth/length);
      glow(c,0,0,length,tone,power);
      c.restore();
    }
    // Only the anamorphic streak and the soft veil remain in the lens plate;
    // the star itself is part of the sun sprite and hides behind clouds.
    if(body.moon){
      ray(-.037,251,13,tint,.36);
      ray(-.037,235,2.35,pearl,.91);
    }else{
      // The sun's flare is a wide soft band only. There is no hard white spine:
      // it grows out of the same anamorphic bloom and melts into the corona.
      const warmPearl = blend(tint, [255, 235, 205], 0.48);
      ray(-.037,251,44,tint,.46);
      ray(-.037,251,88,warmPearl,.22);
      ray(-.037,246,22,warmPearl,.28);
      // A short, wide inner ray gives the flare a broad root instead of a
      // needle-like entry into the halo.
      ray(-.037,160,84,warmPearl,.22);
    }
    const result = c.canvas;
    glareCache.set(key, result);
    return result;
  }
  function makeLens(w,canvas) {
    const scale=Math.min(.78,1030/w,canvas.width/w);
    const image=buffer(w*scale,720*scale);
    image.scale(scale,scale);
    return {
      image,
      // Bilinear halving integrates transmission over the full disc, with
      // no CPU readback and no assumption about the texture host's origin.
      levels:[8,4,2,1].map(n=>buffer(n,n)),
      apertures:[0,1,2].map(()=>buffer(16,16)),
      sprites:new Map()
    };
  }
  function maskDisc(c,body,source,sx,sy,amount=1){
    if(!source)return;
    const {x,y,size:r}=body;
    c.globalAlpha=amount;
    c.drawImage(source,(x-r)*sx,(y-r)*sy,r*2*sx,r*2*sy,0,0,16,16);
  }
  function exposeLens(lens,bodies,w,fx,cloud,land){
    bodies.forEach((body,i)=>{
      const a=lens.apertures[i];
      a.globalCompositeOperation='source-over';
      a.globalAlpha=1;
      a.clearRect(0,0,16,16);
      circle(a,8,8,8,'white');
      a.globalCompositeOperation='destination-out';
      if(fx){
        maskDisc(a,body,fx.mask.canvas,fx.scale,fx.scale);
        maskDisc(a,body,fx.depth.canvas,fx.scale,fx.scale);
      }else if(cloud)maskDisc(a,body,cloud,cloud.width/w,cloud.height/720);
      maskDisc(a,body,land,land.width/w,land.height/720);
    });
  }
  function lensFlares(c,lens,bodies,w,cover,foreground){
    const plate=lens.image;
    for(const [i,body] of bodies.entries()){
      // The companion shares the leader's optical axis, so one ghost chain is enough.
      if(body.companion)continue;
      const {x,y,moon,size,color,power}=body;
      const amount=power*(1-ease((cover-.08)/.8))*(moon?.36:size===14?.82:1);
      if(amount<.003)continue;
      const aperture=lens.apertures[i];
      if(foreground)maskDisc(aperture,body,foreground,foreground.width/w,foreground.height/720);
      let transmission=aperture.canvas;
      for(const target of lens.levels){
        target.globalCompositeOperation='copy';
        target.drawImage(transmission,0,0,target.canvas.width,target.canvas.height);
        transmission=target.canvas;
      }
      if(moon&&!lens.sprites.has(size))lens.sprites.set(size,glareSprite(body));
      plate.globalCompositeOperation='source-over';
      plate.clearRect(-1,-1,w+2,722);
      const dx=w/2-x,dy=360-y;
      const ghost=blend(body.corona||color,moon?[126,195,255]:size===14?[145,255,212]:[255,178,76],.45);
      const scatter=moon?[137,186,247]:size===14?[239,179,111]:[98,219,193];
      // Internal reflections lie on the axis through the optical centre.
      for(const [t,r,tone,alpha] of [[.42,11,ghost,.34],[.62,26,scatter,.13],[1.25,20,ghost,.15],[1.51,62,scatter,.19],[1.96,118,ghost,.083]]){
        const u=x+t*dx,v=y+t*dy;
        const g=plate.createRadialGradient(u,v,0,u,v,r);
        g.addColorStop(0,rgb(tone,alpha*.46));
        g.addColorStop(.68,rgb(tone,alpha*.22));
        g.addColorStop(.89,rgb(tone,alpha));
        g.addColorStop(1,rgb(tone,0));
        plate.fillStyle=g;
        plate.fillRect(u-r,v-r,2*r,2*r);
      }
      // Ghosts disappear more rapidly than the soft veil in thin cloud.
      plate.globalCompositeOperation='destination-in';
      plate.drawImage(transmission,0,0,w,720);
      if(moon){
        plate.globalCompositeOperation='source-over';
        const r=186;
        plate.drawImage(lens.sprites.get(size),x-r,y-r,2*r,2*r);
        plate.globalCompositeOperation='destination-in';
        plate.drawImage(transmission,0,0,w,720);
      }
      plate.globalCompositeOperation='source-over';
      c.save();
      c.globalCompositeOperation='screen';
      c.globalAlpha=amount;
      c.drawImage(plate.canvas,0,0,w,720);
      c.restore();
    }
  }
  // A tile keeps the source alpha while its highlights and shadows respond to light.
  function colorize(img, color, shade, opacity) {
    const c = buffer(img.width, img.height);
    // Avoid multiplying the light against transparent black then masking it
    // a second time. That used to leave pale strokes on dark silhouettes.
    c.fillStyle = rgb(shade);
    c.fillRect(0, 0, img.width, img.height);
    c.drawImage(img, 0, 0);
    c.globalCompositeOperation = 'multiply';
    c.fillStyle = rgb(color);
    c.fillRect(0, 0, img.width, img.height);
    c.globalCompositeOperation = 'source-over';
    c.fillStyle = rgb(shade, opacity);
    c.fillRect(0, 0, img.width, img.height);
    c.globalCompositeOperation = 'destination-in';
    c.drawImage(img, 0, 0);
    return c.canvas;
  }
  const BIRD_ATLAS_W = 576,
    BIRD_ATLAS_H = 480,
    BIRD_ATLAS_CELL = 48,
    BIRD_ATLAS_COLS = 12,
    BIRD_FRAMES = 114;
  const birdMatteCache = new WeakMap();
  // The source recording's matte left grey background colour in the
  // semi-transparent feather edge. Bleed the colour of adjacent opaque bird
  // pixels into those edge pixels before the bird is shaded for the scene.
  function cleanBirdMatte(img) {
    if (!img || img.width < BIRD_ATLAS_W || img.height < BIRD_ATLAS_H) return null;
    if (birdMatteCache.has(img)) return birdMatteCache.get(img);
    let result = null;
    try {
      const c = buffer(BIRD_ATLAS_W, BIRD_ATLAS_H);
      c.drawImage(img, 0, 0, BIRD_ATLAS_W, BIRD_ATLAS_H, 0, 0, BIRD_ATLAS_W, BIRD_ATLAS_H);
      const frame = c.getImageData(0, 0, BIRD_ATLAS_W, BIRD_ATLAS_H);
      if (!frame || !frame.data) throw new Error('pixel access unavailable');
      const data = frame.data;
      for (let f = 0; f < BIRD_FRAMES; f++) {
        const ox = (f % BIRD_ATLAS_COLS) * BIRD_ATLAS_CELL;
        const oy = Math.floor(f / BIRD_ATLAS_COLS) * BIRD_ATLAS_CELL;
        for (let y = 0; y < BIRD_ATLAS_CELL; y++) {
          for (let x = 0; x < BIRD_ATLAS_CELL; x++) {
            const i = ((oy + y) * BIRD_ATLAS_W + ox + x) * 4;
            const a = data[i + 3];
            if (a === 0 || a >= 250) continue;
            let r = 0,
              g = 0,
              b = 0,
              w = 0;
            for (let dy = -3; dy <= 3; dy++) {
              const ny = y + dy;
              if (ny < 0 || ny >= BIRD_ATLAS_CELL) continue;
              for (let dx = -3; dx <= 3; dx++) {
                const nx = x + dx;
                if (nx < 0 || nx >= BIRD_ATLAS_CELL) continue;
                const j = ((oy + ny) * BIRD_ATLAS_W + ox + nx) * 4;
                const na = data[j + 3];
                if (na < 250) continue;
                const weight = na / (dx * dx + dy * dy + 0.6);
                r += data[j] * weight;
                g += data[j + 1] * weight;
                b += data[j + 2] * weight;
                w += weight;
              }
            }
            if (!w) continue;
            data[i] = Math.round(r / w);
            data[i + 1] = Math.round(g / w);
            data[i + 2] = Math.round(b / w);
          }
        }
        // A tiny premultiplied blur feathers that cleaned edge without
        // dragging the source background colour back into the silhouette.
        const cell = BIRD_ATLAS_CELL;
        const linear = new Float32Array(cell * cell * 4);
        for (let y = 0; y < cell; y++) {
          for (let x = 0; x < cell; x++) {
            const i = ((oy + y) * BIRD_ATLAS_W + ox + x) * 4;
            const k = (y * cell + x) * 4;
            const a = data[i + 3] / 255;
            linear[k] = data[i] * a;
            linear[k + 1] = data[i + 1] * a;
            linear[k + 2] = data[i + 2] * a;
            linear[k + 3] = a;
          }
        }
        const weights = [1, 2, 1];
        for (let y = 0; y < cell; y++) {
          for (let x = 0; x < cell; x++) {
            let edge = false;
            for (let ky = -1; ky <= 1 && !edge; ky++) {
              for (let kx = -1; kx <= 1; kx++) {
                if (x + kx < 0 || x + kx >= cell || y + ky < 0 || y + ky >= cell) {
                  edge = true;
                  break;
                }
                if (linear[((y + ky) * cell + x + kx) * 4 + 3] < 0.99) {
                  edge = true;
                  break;
                }
              }
            }
            if (!edge) continue;
            let r = 0,
              g = 0,
              b = 0,
              a = 0,
              total = 0;
            for (let ky = -1; ky <= 1; ky++) {
              const ny = y + ky;
              if (ny < 0 || ny >= cell) continue;
              for (let kx = -1; kx <= 1; kx++) {
                const nx = x + kx;
                if (nx < 0 || nx >= cell) continue;
                const weight = weights[ky + 1] * weights[kx + 1];
                const k = (ny * cell + nx) * 4;
                r += linear[k] * weight;
                g += linear[k + 1] * weight;
                b += linear[k + 2] * weight;
                a += linear[k + 3] * weight;
                total += weight;
              }
            }
            const i = ((oy + y) * BIRD_ATLAS_W + ox + x) * 4;
            const alpha = a / total;
            data[i + 3] = Math.round(alpha * 255);
            if (a > 0) {
              data[i] = Math.round(r / a);
              data[i + 1] = Math.round(g / a);
              data[i + 2] = Math.round(b / a);
            }
          }
        }
      }
      c.putImageData(frame, 0, 0);
      result = c.canvas;
    } catch (e) {}
    birdMatteCache.set(img, result);
    return result;
  }
  function cloudBand(c, img, w, y, span, h, offset, amount, fx) {
    if (amount < 0.001) return;
    c.globalAlpha = amount;
    if (fx) fx.mask.globalAlpha = fx.depth.globalAlpha = amount;
    for (let x = (offset % span) - span; x < w; x += span) {
      c.drawImage(img, x, y, span + 0.7, h);
      if (fx) {
        const s = fx.scale;
        fx.mask.drawImage(img, x * s, y * s, (span + 0.7) * s, h * s);
        fx.depth.drawImage(fx.atlas, x * s, y * s, (span + 0.7) * s, h * s);
      }
    }
    c.globalAlpha = 1;
    if (fx) fx.mask.globalAlpha = fx.depth.globalAlpha = 1;
  }
  // Compose the two recordings in the same 720-high frame. The login shot
  // places the knee at (516,392) and the mill axle near (1043,338). The
  // second camera is farther away, so its woodland has its own magnification.
  function winterFrame(w, viewport = w) {
    const landscape = ease((w - 355) / 925);
    const size = Math.min(1, 0.39 + w / 1250);
    // Keep the previous reading gutter even with the larger figure.
    const wide = ease((viewport - 1480) / 465);
    const face = Math.min(w * (w < 640 ? 0.245 : 0.24 - 0.092 * wide), 391 * Math.min(0.94, w / 1120 + 0.29));
    const scale = Math.min(1.82, 1 + w * 0.00055);
    return {
      rest: { x: face - 415 * size, bottom: 658 - (1 - size) * 112, size },
      mill: {
        scale,
        cx: Math.min(w * mix(0.774, 1043 / 1280, landscape), w - 61 * scale),
        cy: mix(318, 338, landscape),
      },
    };
  }
  // Beyond the boot only the shelf stretches. Follow its sloping lip so
  // the near meadow stays visible when the woods move up or down.
  function shelfLip({ x, bottom, size }, w, screenX) {
    const end = Math.max(1280, (w - x) / size + 2);
    const u = (screenX - x) / size;
    const sx = u < 690 ? u : 690 + ((u - 690) * 590) / (end - 690);
    const lip = sx < 852 ? 501 + 0.114 * (sx - 633) : 526 + 0.091 * (sx - 852);
    return bottom + (lip - 658) * size;
  }
  // The hub was measured on the 1440 x 810 guide. Only the sails were
  // removed by the temporal matte. Keep the tower, woods and rock on one plane.
  function forest(c, w, img, L, frame) {
    const winter = !!frame;
    const { scale, cx, cy } = winter
      ? frame.mill
      : {
          scale: Math.min(1.53, 0.85 + w / 2850),
          cx: w * (w < 600 ? 0.777 : 0.8 + 0.065 * ease((innerWidth - 1450) / 520)),
          cy: w < 600 ? 267 : 247,
        };
    const x = cx - (winter ? 800.75 : 640.5) * scale,
      y = cy - (winter ? 152.2 : 154.4) * scale;
    const width = (winter ? 1232 : 1200) * scale,
      height = (winter ? 480 : 700) * scale;
    const end = y + height;
    // Stretch the empty shoreline only, never the tower, to fill ultrawide screens.
    const shore = winter ? 0.105 : 0.19;
    const join = x + width * shore;
    if (x > 0) {
      c.drawImage(img, 0, 0, img.width * shore, img.height, 0, y, join + 0.7, height);
      c.drawImage(
        img,
        img.width * shore,
        0,
        img.width * (1 - shore),
        img.height,
        join,
        y,
        width * (1 - shore),
        height
      );
    } else c.drawImage(img, x, y, width, height);
    if (x + width < w) {
      c.save();
      c.translate(x + width, 0);
      c.scale(-1, 1);
      c.drawImage(img, -width, y, width, height);
      c.restore();
    }
    if (end < 720) {
      c.fillStyle = rgb(blend(L.top, [14, 18, 23], 0.88));
      c.fillRect(0, end - 1, w, 722 - end);
    }
    // Aerial perspective fades before the actual meadow and stone shelf.
    c.globalCompositeOperation = 'source-atop';
    const haze = winter ? blend(L.haze, L.mid, 0.31).map((v) => v * (0.93 - 0.43 * L.night)) : L.haze;
    const air = winter ? 0.205 + 0.16 * L.clouds : 0.22;
    c.fillStyle = gradient(c, cy - 130, cy + 245 * scale, [
      [0, rgb(haze, winter ? air + 0.045 : 0.35)],
      [0.31, rgb(haze, air)],
      [0.68, rgb(haze, winter ? air + 0.13 : 0.43)],
      [1, rgb(haze, 0)],
    ]);
    c.fillRect(0, 0, w, 720);
    c.globalCompositeOperation = 'source-over';
    return { cx, cy, scale, haze, air };
  }
  // Match the photographed vane and the tower at the same distance.
  function sailTile(action, hub, L) {
    const vane = buffer(64, 208);
    vane.drawImage(action, 576, 0, 64, 208, 0, 0, 64, 208);
    vane.globalCompositeOperation = 'source-in';
    const ink = blend([20, 24, 31], L.top, 0.09);
    vane.fillStyle = rgb(blend(ink, hub.haze, hub.air * 0.81));
    vane.fillRect(0, 0, 64, 208);
    return vane.canvas;
  }
  function winterMill(c, hub, angle) {
    const { cx, cy, scale, sail, haze, air } = hub;
    c.save();
    c.translate(cx, cy);
    // Measured in a 4K frame. Match the projected horizontal axis, which
    // rises to the right; the eight crosspieces come from the recording.
    c.scale(0.375 * scale, 0.375 * scale);
    c.transform(0.65, -0.14, 0, 1, 0, 0);
    c.rotate(angle);
    for (let k = 0; k < 4; k++) {
      c.drawImage(sail, -10, -202);
      c.rotate(Math.PI / 2);
    }
    circle(c, 0, 0, 7, rgb(blend([28, 33, 38], haze, air)));
    c.restore();
  }
  // Bake one directional contribution per body. Locations below refer to
  // the same 1440 x 810 plate as the mill axle, including on narrow screens.
  function groveLight(w, hub, body, width, height) {
    const c = buffer(width, height);
    c.scale(width / w, height / 540);
    const { dx, dy, x, y, elevation, strength, color } = body;
    const dark = [9, 21, 38];
    const reach = 0.52 * w;
    const ramp = c.createLinearGradient(
      w / 2 - dx * reach,
      355 - dy * 180,
      w / 2 + dx * reach,
      355 + dy * 180
    );
    ramp.addColorStop(0, rgb(dark, 0.21 * strength));
    ramp.addColorStop(0.43, rgb(dark, 0));
    ramp.addColorStop(0.69, rgb(color, 0.042 * strength));
    ramp.addColorStop(1, rgb(color, 0.16 * strength));
    c.fillStyle = ramp;
    c.fillRect(0, 0, w, 540);
    glow(c, x, y, 340, color, strength * (0.36 - 0.14 * elevation));
    c.save();
    c.translate(hub.cx, hub.cy);
    c.scale(hub.scale, hub.scale);
    c.translate(-1008.75, -315.4);
    function pool(cx, cy, rx, ry, tone, amount) {
      c.save();
      c.translate(cx, cy);
      c.scale(1, ry / rx);
      glow(c, 0, 0, rx, tone, amount * strength);
      c.restore();
    }
    // Separate canopy masses catch light on their upper sun-facing sides.
    for (const [cx, cy, r] of [
      [476, 446, 72],
      [694, 374, 85],
      [758, 328, 81],
      [838, 374, 64],
      [916, 340, 72],
      [984, 354, 54],
      [1156, 302, 105],
      [1281, 302, 101],
      [1375, 325, 80],
    ]) {
      pool(cx - dx * r * 0.46, cy + 24, r, r * 0.86, dark, 0.2);
      pool(cx + dx * r * 0.61, cy + dy * r * 0.6, r * 1.2, r * 0.97, color, 0.245);
    }
    // The snow reflects low light. Lengthen the projected shadow at dusk.
    const reachX = dx * (174 - 125 * elevation);
    pool(850 + dx * 331, 422 - dx * 18, 389, 83, color, 0.29);
    pool(1039 - reachX * 0.52, 417, 68 + Math.abs(reachX) * 0.58, 34, dark, 0.35);
    pool(792 - reachX * 0.61, 414, 166 + Math.abs(reachX) * 0.45, 45, dark, 0.21);
    // Soft cylindrical shading for the tower, plus the two roof faces.
    pool(1009 + dx * 42, 315 + dy * 41, 102, 115, color, 0.16);
    c.save();
    c.clip(
      new Path2D(
        'M1010 307 Q1034 296 1037 269 L1043 269 Q1045 295 1065 303 L1061 309 L1061 367 Q1066 390 1083 409 L1005 409 L1017 367 L1017 311Z'
      )
    );
    const wall = c.createLinearGradient(1009, 0, 1069, 0);
    const side = (d) => (d > 0 ? rgb(color, strength * d * 0.32) : rgb(dark, -strength * d * 0.41));
    wall.addColorStop(0, side(-dx));
    wall.addColorStop(0.46, rgb(color, 0.018 * strength));
    wall.addColorStop(1, side(dx));
    c.fillStyle = wall;
    c.fillRect(1004, 266, 79, 144);
    pool(1039 + dx * 17, 297 + dy * 9, 27, 21, color, 0.39);
    // Only a grazing ray catches the lip of the sun-facing roof panel.
    pool(1039 + dx * 22, 300, 18, 6, color, 0.39 * Math.abs(dx));
    pool(1039 + dx * 33, 364, 9, 76, color, 0.24 * Math.abs(dx));
    c.restore();
    c.restore();
    c.globalCompositeOperation = 'destination-in';
    c.fillStyle = gradient(c, 489, 540, [
      [0, '#000'],
      [1, 'transparent'],
    ]);
    c.fillRect(0, 0, w, 540);
    return c.canvas;
  }
  // Wind reaches the trees before the meadow. Bend around the trunk feet,
  // with smaller, faster oscillations in the crown as the gust recedes.
  function crownBend(time, x, wind) {
    const pressure = gustAt(time - 0.21, x, 0.45);
    const flutter = Math.sin(time * 4.37 - x * 0.021) + 0.53 * Math.cos(time * 6.5 + x * 0.037);
    return wind ** 1.6 * (17 + 24 * pressure + 2.7 * flutter);
  }
  // The two windows stop at the mill walls. Their fixed boundaries are in
  // the 1440x810 guide used for the forest, not viewport pixels.
  const woods = [
    { top: 248, foot: 443, knots: [609, 690, 762, 835, 913, 967, 1007] },
    { top: 207, foot: 347, knots: [1067, 1132, 1205, 1277, 1351, 1412, 1440] },
  ];
  function canopy(c, img, hub, w, time, wind) {
    if (wind < 0.09) return;
    const sx = img.width / w,
      sy = img.height / 720;
    const px = sx * hub.scale,
      py = sy * hub.scale;
    c.save();
    // Integer clips in backing pixels preserve the original translucent
    // silhouette. Replace the still crowns, never layer a second copy.
    c.setTransform(1, 0, 0, 1, 0, 0);
    for (const { top, foot, knots } of woods) {
      const point = (x) => Math.max(0, Math.min(img.width, Math.round(sx * hub.cx + (x - 1008.75) * px)));
      const columns = knots.map(point).filter((v, i, a) => !i || v !== a[i - 1]);
      if (columns.length < 3) continue;
      const y0 = Math.max(0, Math.round(sy * hub.cy + (top - 315.4) * py));
      const y1 = Math.round(sy * hub.cy + (foot - 315.4) * py);
      const h = y1 - y0;
      if (h < 4) continue;
      const bend = columns.map((x, i) => {
        if (!i || i === columns.length - 1) return 0;
        const room = Math.min(x - columns[i - 1], columns[i + 1] - x);
        return Math.min(0.46 * room, Math.max(-0.22 * room, px * crownBend(time, x / sx, wind)));
      });
      const sag = bend.reduce((sum, d) => sum + d * d, 0) / (2 * h * (columns.length - 2));
      const bands = Math.min(20, Math.max(4, Math.round(h / 9)));
      const rows = [];
      for (let j = 0; j <= bands; j++) {
        const y = y0 + Math.round((h * j) / bands);
        // Roots stay fixed. Let the highest branches dip as they lean.
        const flex = ((y1 - y) / h) ** 1.64;
        rows.push({ y, flex, v: Math.max(0, y - sag * flex) });
      }
      for (let i = 1; i < columns.length; i++) {
        const x = columns[i - 1],
          span = columns[i] - x;
        c.save();
        c.beginPath();
        c.rect(x, y0, span, h);
        c.clip();
        c.clearRect(x, y0, span, h);
        const a = bend[i - 1],
          b = bend[i];
        for (let j = 1; j < rows.length; j++) {
          const lo = rows[j - 1],
            hi = rows[j],
            height = hi.y - lo.y;
          const u = (lo.flex + hi.flex) * 0.5;
          const shear = ((hi.flex - lo.flex) * (a + b) * 0.5) / height;
          const stretch = 1 + ((a - b) * u) / span;
          const pad = Math.ceil(Math.abs(shear) * height * 0.5) + 1;
          c.setTransform(1, 0, shear, 1, -shear * height * 0.5, lo.y);
          c.drawImage(
            img,
            x - a * u - pad * stretch,
            lo.v,
            (span + 2 * pad) * stretch,
            hi.v - lo.v,
            x - pad,
            0,
            span + 2 * pad,
            height
          );
        }
        c.restore();
      }
    }
    c.restore();
  }
  function winterLandscape(ctx, cache, w, angle, flash, time = 0, wind = 0) {
    const { forest, hub, scatter: fx, landLights } = cache;
    const c = cache.landSurface;
    c.clearRect(-1, -1, w + 2, 722);
    c.drawImage(forest, 0, 0, w, 720);
    canopy(c, forest, hub, w, time, wind);
    winterMill(c, hub, angle);
    c.save();
    // Preserve holes in the canopy and light the moving sails in place.
    c.globalCompositeOperation = 'source-atop';
    for (let i = 0; i < landLights.length; i++) {
      let light = landLights[i];
      if (fx) {
        // Sky rays are already on screen. Reuse that small canvas to dim
        // only the light whose disc is covered, without reading pixels.
        const tmp = fx.rays;
        tmp.save();
        tmp.globalAlpha = 1;
        tmp.globalCompositeOperation = 'copy';
        tmp.drawImage(light, 0, 0);
        tmp.globalCompositeOperation = 'destination-out';
        tmp.globalAlpha = 0.92;
        tmp.drawImage(fx.sources[i].disk.canvas, 0, 0, fx.width, fx.height);
        tmp.restore();
        light = tmp.canvas;
      }
      c.drawImage(light, 0, 0, w, 540);
    }
    if (flash) glow(c, flash.start, 214, 488, [205, 223, 255], flash.strength * 0.68);
    c.restore();
    const reading = readingMode();
    if (reading) {
      ctx.save();
      ctx.translate(w, 720);
      ctx.scale(READ_GROVE_SCALE, READ_GROVE_SCALE);
      ctx.translate(-w, -720);
    }
    ctx.drawImage(c.canvas, 0, 0, w, 720);
    if (reading) ctx.restore();
  }
  function mill(c, { cx, cy, scale }, L, angle) {
    const ink = blend([19, 19, 23], L.haze, 0.285);
    c.save();
    c.translate(cx, cy);
    // The projected axle in the footage foreshortens the horizontal diameter.
    c.transform(scale * 0.636, scale * 0.054, 0, scale, 0, 0);
    c.rotate(angle);
    for (let k = 0; k < 4; k++) {
      c.fillStyle = rgb(ink, 0.88);
      c.fillRect(-1, -75, 1.84, 76);
      c.fillStyle = rgb(ink, 0.71);
      c.fillRect(9.45, -73, 0.9, 49);
      for (let j = 0; j < 9; j++) c.fillRect(-1.4, -72 + j * 5.85, 13, 0.81);
      c.fillStyle = rgb(blend(ink, L.haze, 0.38), 0.28);
      c.fillRect(0.65, -72, 8.8, 47);
      c.rotate(PI / 2);
    }
    circle(c, 0, 0, 3, rgb(ink));
    c.restore();
  }
  // Use the same anchored patch of grass for all lighting states. Small static
  // occlusions remain on the rock, separate from the wind-driven stems.
  function flowersLayer(tile) {
    const c = buffer(tile.width, tile.height);
    c.drawImage(tile, 0, 0);
    c.globalCompositeOperation = 'destination-in';
    c.fillStyle = gradient(c, 0, tile.height, [
      [0, '#000'],
      [0.43, '#000'],
      [0.64, 'transparent'],
    ]);
    c.fillRect(0, 0, tile.width, tile.height);
    return c.canvas;
  }
  function frosted(img, L, amount = 1) {
    const c = buffer(img.width, img.height);
    c.filter = 'grayscale(1) brightness(' + (1 + 0.92 * amount) + ')';
    c.drawImage(img, 0, 0);
    c.filter = 'none';
    c.globalCompositeOperation = 'source-atop';
    c.fillStyle = rgb(blend([218, 239, 255], L.white, 0.38), 0.27 * amount);
    c.fillRect(0, 0, img.width, img.height);
    return c.canvas;
  }
  function winterLight(L) {
    const icy = [
      [77, 105, 126],
      [142, 164, 177],
      [205, 216, 219],
      [196, 223, 243],
      [207, 225, 234],
    ];
    for (const [i, key] of ['top', 'mid', 'haze', 'shine', 'white'].entries()) {
      L[key] = blend(
        L[key],
        icy[i].map((v) => v * (1 - 0.68 * L.night)),
        0.38 + 0.2 * L.clouds
      );
    }
  }
  // Grass clumps share a root, so wind moves the tips without sliding the ground.
  function reeds(seed, near) {
    const c = buffer(300, 296),
      rand = random(seed);
    c.translate(150, 296);
    for (let i = 0; i < (near ? 58 : 240); i++) {
      const x = rand() * 154 - 77,
        h = 25 + rand() ** 2 * (near ? 242 : 135);
      const bend = rand() * 118 - 57,
        tip = x + bend;
      const width = (near ? 2.8 : 1.3) * (0.5 + rand());
      c.beginPath();
      c.moveTo(x, 0);
      c.quadraticCurveTo(x + bend * 0.28, -h * 0.68, tip, -h);
      c.quadraticCurveTo(x + bend * 0.31 + width, -h * 0.68, x + width, 0);
      const n = rand();
      c.fillStyle = gradient(c, -h, 0, [
        [0, rgb(blend([44, 39, 23], [234, 194, 105], n))],
        [1, '#171919'],
      ]);
      c.fill();
      if (i % 7 === 0) {
        c.fillStyle = rgb([236, 185, 105], 0.45 + n * 0.45);
        for (let j = 1; j < 14; j++) {
          const pos = j * 1.45;
          c.beginPath();
          c.ellipse(
            tip + (bend / h) * pos + (rand() - 0.5) * 3.4,
            -h - pos,
            rand() * 1.35 + 0.35,
            2.9,
            bend / h,
            0,
            2 * PI
          );
          c.fill();
        }
      }
    }
    if (!near) {
      c.globalCompositeOperation = 'destination-in';
      c.fillStyle = gradient(c, -62, 0, [
        [0, '#000'],
        [1, 'transparent'],
      ]);
      c.fillRect(-150, -296, 300, 296);
      return c.canvas;
    }
    const blur = buffer(300, 296);
    blur.filter = 'blur(2.7px)';
    blur.drawImage(c.canvas, 0, 0);
    return blur.canvas;
  }
  const restPeriod = 5;
  // Coordinates below use the original 1280 x 720 framing. The rock, feet,
  // folded legs and resting jaws stay on the base. Cut out only exposed contours.
  function makeRest(source, winter) {
    const res = source.height / (winter ? 680 : 528);
    // The WebP omits the left margin. Retain all anchors in guide space.
    const trim = winter ? 1280 - source.width / res : 0;
    const base = buffer(source.width, source.height);
    base.drawImage(source, 0, 0);
    base.scale(res, res);
    base.translate(-trim, -130);
    base.globalCompositeOperation = 'destination-out';
    function isolate(box, contour, exposed, anchor, period, phase, lift, drift, turn) {
      const [x, y, w, h] = box;
      const mask = buffer(res * w, res * h);
      mask.scale(res, res);
      mask.translate(-x, -y);
      path(mask, contour, '#fff');
      const piece = buffer(res * w, res * h);
      piece.filter = 'blur(3px)';
      piece.drawImage(mask.canvas, 0, 0);
      piece.filter = 'none';
      piece.globalCompositeOperation = 'source-in';
      piece.drawImage(source, (trim - x) * res, (130 - y) * res);
      if (exposed) path(base, exposed, '#000');
      return { img: piece.canvas, x, y, w, h, anchor, period, phase, lift, drift, turn };
    }
    // The hood and shoulder rise by around two reference pixels in the recording.
    const parts = [
      isolate(
        // Keep the entire tip of the gold headdress in the breathing part.
        // Its old mask intersected the bright metal and left a stationary shard.
        winter ? [252, 175, 276, 288] : [252, 175, 250, 288],
        winter
          ? 'M262 364 L278 312 L323 288 L353 192 L473 181 L518 209 L522 328 L493 356 L491 393 L455 425 Q370 444 317 410 Z'
          : 'M262 364 L278 312 L324 289 L368 193 L496 182 L483 376 L456 429 Q370 444 317 410 Z',
        winter
          ? 'M336 208 L471 185 L512 217 L514 325 L482 354 L482 380 L460 383 L451 327 L359 304 L340 298 Z'
          : 'M335 215 L480 181 L491 382 L461 393 L453 316 L350 305 Z',
        [371, 438],
        winter ? restPeriod : 2.88,
        0,
        winter ? 1.66 : 2.55,
        -1.12,
        -0.0052
      ),
      ...(winter
        ? []
        : [
            isolate(
              [162, 169, 127, 119],
              'M174 190 L268 174 L287 267 Q233 271 205 247 Z',
              'M185 188 L268 172 L284 252 L267 244 L196 212 Z',
              [224, 269],
              3.41,
              1.34,
              1.85,
              0.16,
              -0.001
            ),
            isolate(
              [648, 425, 188, 125],
              'M659 452 Q705 414 825 439 L813 494 L747 534 L694 508 Z',
              'M679 428 L811 430 L812 459 L682 461 Z',
              [745, 533],
              3.76,
              3.3,
              2.24,
              0.22,
              0.0019
            ),
            isolate(
              [435, 480, 181, 142],
              'M449 550 Q468 481 544 487 L601 519 L560 599 L472 606 Z',
              null,
              [517, 599],
              1.66,
              2.4,
              2.25,
              -0.28,
              -0.003
            ),
          ]),
      isolate(
        [125, 503, 327, 151],
        'M143 589 Q253 504 418 527 L441 627 L224 640 Z',
        null,
        [317, 627],
        2.64,
        4.45,
        2.05,
        0.35,
        0.001
      ),
    ];
    if (winter) return { base: base.canvas, parts, trim };
    // Let the continuous rocky shelf show through the bottom of the login crop.
    base.globalCompositeOperation = 'destination-in';
    base.fillStyle = gradient(base, 532, 658, [
      [0, '#000'],
      [0.36, 'rgba(0,0,0,.97)'],
      [0.72, 'rgba(0,0,0,.78)'],
      [1, 'transparent'],
    ]);
    base.fillRect(0, 130, 842, 528);
    const side = base.createRadialGradient(844, 653, 29, 844, 653, 146);
    side.addColorStop(0, 'transparent');
    side.addColorStop(0.52, 'rgba(0,0,0,.38)');
    side.addColorStop(1, '#000');
    base.fillStyle = side;
    base.fillRect(0, 130, 842, 528);
    return { base: base.canvas, parts };
  }
  function lightRest(img, L, winter, tint, shade, opacity, lights) {
    const lit = colorize(
      img,
      winter ? blend(tint, [124, 184, 225], 0.32 * (1 - L.night * 0.75)) : tint,
      shade,
      opacity
    );
    if (winter) return makeRest(illuminate(lit, lights, true), true);
    const c = buffer(lit.width, lit.height);

    c.drawImage(lit, 0, 0);
    c.filter = 'none';
    c.globalCompositeOperation = 'source-atop';
    const res = lit.height / (winter ? 680 : 528);
    glow(c, 484 * res, 137 * res, 312 * res, L.shine, 0.21 * (1 - L.clouds));
    return makeRest(c.canvas, winter);
  }
  // The winter foreground is a single 1280 x 680 plate. Keep all anatomy at
  // 1:1 scale. Only extend the shelf beyond the boot and below the ground.
  function winterShelf(c, base, rest, w) {
    const { size, x, bottom } = rest;
    const res = base.height / 680;
    const trim = rest.trim || 0;
    const end = Math.max(1280, (w - x) / size + 2);
    const floor = (722 - bottom) / size + 658;
    function strip(u, v, destEnd) {
      c.drawImage(base, (u - trim) * res, 0, (v - u) * res, 494 * res, u, 130, destEnd - u, 494);
      c.drawImage(
        base,
        (u - trim) * res,
        492 * res,
        (v - u) * res,
        188 * res,
        u,
        622,
        destEnd - u,
        Math.max(floor, 810) - 622
      );
    }
    strip(trim, 692, 692);
    strip(690, 1280, end);
  }
  // The shoulders settle over a longer exhale, then rest briefly at the
  // bottom. Retiming the 24 recorded frames keeps one puff per cycle.
  const inhaleEnd = 0.38,
    exhaleEnd = 0.9;
  function restBreath(p) {
    const phase = (p / (2 * PI)) % 1;
    return phase < inhaleEnd
      ? ease(phase / inhaleEnd)
      : 1 - ease((phase - inhaleEnd) / (exhaleEnd - inhaleEnd));
  }
  function exhale(c, atlas, p, breath, wind) {
    const cycle = p / (2 * PI);
    const progress = ((cycle % 1) - inhaleEnd) / (exhaleEnd - inhaleEnd);
    const frame = 24 * progress * (1 + 0.09 * wind);
    if (frame < 0 || frame >= 24) return;
    const age = frame / 24,
      variation = Math.sin(2.42 * Math.floor(cycle));
    const x = 408 + breath + age * (wind * 16 + variation * 3);
    const y = 312 - breath * 1.66 - age * age * (2 + wind * 6);
    const alpha = (0.49 + 0.045 * variation) * (1 - 0.21 * wind);
    c.save();
    for (let i = Math.floor(frame); i < Math.min(24, Math.floor(frame) + 2); i++) {
      c.globalAlpha = alpha * (1 - Math.abs(i - frame));
      c.drawImage(atlas, (i % 8) * 80, 480 + Math.floor(i / 8) * 64, 80, 64, x, y, 80 + age * wind * 12, 64);
    }
    c.restore();
  }
  function breathing(c, rest, time, w, wind = 0) {
    const { x, bottom, size, base, parts } = rest;
    c.save();
    c.translate(x, bottom - 658 * size);
    c.scale(size, size);
    c.save();
    c.translate(472, 602);
    c.scale(1, 0.247);
    glow(c, 0, 0, 491, [7, 11, 14], 0.68);
    c.restore();
    if (rest.winter) winterShelf(c, base, rest, w);
    else c.drawImage(base, 0, 130, 842, 528);
    for (const part of parts) {
      const {
        img,
        x,
        y,
        w,
        h,
        anchor: [ax, ay],
        period,
        phase,
        lift,
        drift,
        turn,
      } = part;
      const envoy = rest.winter && part === parts[0];
      const p =
        time * ((2 * PI) / period) +
        phase +
        (envoy ? 0.16 * Math.sin(0.41 * time) : 0.1 * Math.sin(0.79 * time + phase));
      const breath = envoy ? restBreath(p) : 0.5 - 0.5 * Math.cos(p + 0.23 * (1 - Math.cos(p)));
      c.save();
      c.translate(ax, ay);
      c.rotate(turn * breath);
      c.transform(1 + 0.0026 * breath, 0, (-drift * breath) / (ay - y), 1 + (lift * breath) / (ay - y), 0, 0);
      c.drawImage(img, x - ax, y - ay, w, h);
      c.restore();
      if (envoy) exhale(c, rest.motion, p, breath, wind);
    }
    const bird = rest.bird || rest.motion;
    if (bird) {
      // 10 fps, one original action. Feet sit on the same armour pixel in all
      // 114 cells. Keep the motion separate from the upper-body breathing.
      const frame = Math.floor(time * 10) % 114;
      c.drawImage(bird, (frame % 12) * 48, Math.floor(frame / 12) * 48, 48, 48, 492, 348, 48, 48);
    }
    c.restore();
  }
  // Wind always blows towards positive x. All fields share the same travelling
  // pressure wave. The stiffer meadow and the close grasses lag it slightly.
  function airAt(t, strength) {
    return (0.045 + strength * 0.955) * (0.82 + 0.13 * Math.sin(1.1 * t) + 0.05 * Math.sin(0.49 * t + 1));
  }
  function gustAt(time, x, depth) {
    const u = time - depth * 0.073 - x / 205;
    return 0.53 * Math.sin(u * 1.85) + 0.29 * Math.sin(u * 3.15) + 0.18 * Math.cos(u * 4.65);
  }
  function sway(c, img, x, y, width, height, gust, wind, gain = 1) {
    const bend = gain * (wind * (0.31 + gust * 0.224) + 0.017 * gust);
    c.save();
    c.translate(x, y);
    c.transform(1, 0, -bend, 1 - 0.38 * bend * bend, 0, 0);
    c.drawImage(img, -width / 2, -height, width, height);
    c.restore();
  }
  // Reuse the actual broad ice blades alongside the photographed thistle.
  // Fade only the cut edges so a thin spike can stand above the clump.
  function bankPatch(flowers, flip) {
    const tile = buffer(182, 192);
    if (flip) {
      tile.translate(182, 0);
      tile.scale(-1, 1);
    }
    tile.drawImage(flowers, 104, 0, 182, 192, 0, 0, 182, 192);
    const feather = tile.createLinearGradient(0, 0, 182, 0);
    feather.addColorStop(0, 'transparent');
    feather.addColorStop(0.1, '#000');
    feather.addColorStop(0.91, '#000');
    feather.addColorStop(1, 'transparent');
    tile.globalCompositeOperation = 'destination-in';
    tile.fillStyle = feather;
    tile.fillRect(0, 0, 182, 192);
    return tile.canvas;
  }
  function winterBank(c, w, cache, time, wind) {
    const { rest, bank, flowers } = cache;
    const rand = random(375);
    const size = rest.size;
    const boot = rest.x + 597 * size;
    const start = Math.max(-80, boot - 90 * size);
    // The two staggered rows are rooted just below the sloping rock. Keep
    // the far side lower and give the nearer blades room to leave gaps.
    for (let row = 0; row < 2; row++) {
      for (let x = start + row * 53 * size; x < w + 105 * size; x += (68 + rand() * 56) * size) {
        const h = size * (row ? 173 + rand() * 63 : 134 + rand() * 59);
        const y = shelfLip(rest, w, x) + h * (0.19 + rand() * 0.1);
        const gust = gustAt(time, x, 2.6 + row * 0.49);
        c.globalAlpha = row ? 0.83 : 0.56;
        sway(c, bank[rand() > 0.5 ? 1 : 0], x, y, h * (0.8 + 0.28 * rand()), h, gust, wind, 0.61);
      }
    }
    // The login shot has a flowering tuft near the boot and another at
    // the right edge. On phones there is only room for the outer tuft.
    c.globalAlpha = 0.94;
    const tuft = (x, h, s) => {
      const center = x + 0.31 * h * s;
      sway(c, flowers, center, shelfLip(rest, w, x) + h * 0.235, h * s, h, gustAt(time, x, 3), wind, 0.57);
    };
    if (w - boot > 465 * size) tuft(boot + 153 * size, 208 * size, 1.27);
    tuft(w - 155 * size, 194 * size, 1.47);
    c.globalAlpha = 1;
  }
  function meadowWind(c, w, cache, time, wind) {
    if (cache.rest.winter) return winterBank(c, w, cache, time, wind);
    const rand = random(74),
      { cx, cy, scale } = cache.hub;
    for (let j = 0; j < 4; j++) {
      for (let x = -40; x < w + 82; x += 32 + rand() * 35) {
        const y = cy + (157 + j * 32 + (cx - x) * 0.052 + rand() * 43 + Math.sin(x / 143) * 8) * scale;
        const s = (0.2 + rand() * 0.16 + 0.044 * j) * scale;
        const gust = gustAt(time, x, j);
        const patch = cache.meadow[Math.floor(rand() * 3)];
        c.globalAlpha = 0.39 + j * 0.085 + 0.043 * gust;
        sway(c, patch, x, y, 300 * s, 296 * s, gust, wind);
      }
    }
    c.globalAlpha = 1;
    const pos = Math.min(1, w / 790 + 0.15);
    sway(
      c,
      cache.flowers,
      w - 94 * pos,
      cy + 298 * scale,
      257 * pos,
      240 * pos,
      gustAt(time, w, 3),
      wind,
      0.62
    );
  }
  function lowGrass(c, w, cache, time, wind) {
    const { x: origin, bottom, size } = cache.rest;
    // Broken clumps at the boundary of the two original shots.
    for (let j = 0; j < 7 && !cache.rest.winter; j++) {
      const x = origin + (743 + j * 24) * size;
      const y = bottom - (67 + 9 * Math.cos(j * 3.2)) * size;
      c.globalAlpha = 0.39 + 0.2 * Math.sin(j * 1.21);
      sway(
        c,
        cache.meadow[j % 3],
        x,
        y,
        126 * size,
        (94 + 22 * Math.sin(j * 2.8)) * size,
        gustAt(time, x, 3.3),
        wind
      );
    }
    for (let i = -1; i < w / 57 + 1; i++) {
      const height = 114 + Math.sin(i * 1.3) * 23;
      const x = i * 57;
      const gust = gustAt(time, x, 3.65);
      c.globalAlpha = 0.64 + 0.05 * gust;
      sway(
        c,
        cache.meadow[(i + 3) % 3],
        x,
        Math.max(751, cache.rest.bottom - 65 + height),
        167,
        height,
        gust,
        wind
      );
    }
    c.globalAlpha = 1;
    c.fillStyle = cache.fade;
    c.fillRect(0, 526, w, 194);
  }
  function grasses(c, w, patches, time, wind) {
    const rand = random(375);
    const roots = [-0.02, 0.07, 0.35, 0.42, 0.58, 0.71, 0.83, 0.92, 0.98, 1, 0.24, 0.53];
    roots.forEach((p, i) => {
      const x = p * w;
      const s =
        (0.36 + rand() * 0.34 + (i < 2 || (i > 5 && i < 10) ? 0.53 : 0)) * Math.min(1, w / 760 + 0.25);
      const gust = gustAt(time, x, 4.05);
      sway(c, patches[i % 3], x, 740, 300 * s, 296 * s, gust, wind, 1.13);
    });
  }
  function iceGrass(c, cache, t, wind) {
    const { x, bottom, size } = cache.rest;
    const source = cache.reeds;
    // Anchor the long winter blades at the same roots as the captured frame.
    c.save();
    // The source fades over its last 39 rows. Place even the start of
    // that fade below the viewport, including on portrait screens.
    const root = 792;
    const height = (root - bottom) / size + 656;
    c.translate(x, root);
    c.scale(size, size);
    c.globalAlpha = 0.8;
    for (const [start, end] of [
      [0, 259],
      [259, 403],
      [403, 590],
    ]) {
      const gust = gustAt(t, x + start * size, 4.25);
      const bend = 0.015 * gust + wind * (0.082 + 0.049 * gust);
      c.save();
      c.transform(1, 0, -bend, 1 - 0.25 * bend * bend, 0, 0);
      c.drawImage(source, start, 0, end - start, 642, start, -height, end - start, height);
      c.restore();
    }
    c.restore();
  }
  function snowBrush() {
    const c = buffer(48, 48);
    const g = c.createRadialGradient(24, 24, 1, 24, 24, 24);
    g.addColorStop(0, '#fff');
    g.addColorStop(0.26, 'rgba(225,238,251,.75)');
    g.addColorStop(0.57, 'rgba(224,238,250,.29)');
    g.addColorStop(1, 'rgba(226,236,241,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 48, 48);
    return c.canvas;
  }
  function snow(c, w, L, fall, wind, t, travel, flake, layer) {
    const [density, speed, radius, opacity, floor] = [
      [0.54, 38, 1.03, 0.58, 475],
      [0.22, 68, 2.3, 0.84, 714],
      [0.017, 108, 11, 0.48, 786],
    ][layer];
    const rand = random(640 + layer),
      span = w + 100;
    const count = w * density * fall * (0.21 + 0.79 * L.clouds);
    c.save();
    c.fillStyle = rgb(blend([233, 243, 255], L.white, 0.28));
    for (let i = 0; i < count; i++) {
      const phase = rand() * PI * 2;
      const r = radius * (0.29 + 0.95 * rand());
      const v = speed * (0.65 + rand() * 0.78);
      const age = t * v + rand() * floor;
      const offset = travel * (1.8 + 1.3 * layer) * (0.68 + rand() * 0.62);
      const wave = Math.sin(t * (0.72 + rand() * 0.7) + phase);
      const x = ((rand() * span + offset + wave * (10 + 10 * layer) + span) % span) - 50;
      const y = (age % (floor + 70)) - 38 + Math.sin(phase + t * 1.1) * 5;
      c.globalAlpha = opacity * (0.46 + rand() * 0.49) * ease((floor - y) / 52) * (0.84 + 0.16 * wave);
      if (layer === 0) c.fillRect(x, y, r * (1 + wind), r);
      else if (layer === 1) {
        c.beginPath();
        c.ellipse(x, y, r * (1 + 0.52 * wind), r * 0.57, 0.82 - 0.47 * wind + 0.37 * wave, 0, 2 * PI);
        c.fill();
      } else c.drawImage(flake, x - r, y - r, r * (2 + wind * 1.4), r * 2);
    }
    c.restore();
  }
  // A drop is exposed along its path. Soft tails, a bright leading edge
  // and occasional defocused streaks keep the sky from looking crosshatched.
  function rainBrush(radius) {
    const c = buffer(18, 96);
    c.filter = 'blur(' + radius + 'px)';
    c.fillStyle = gradient(c, 0, 94, [
      [0, 'rgba(216,235,245,0)'],
      [0.62, 'rgba(216,235,245,.65)'],
      [0.89, '#f6fbff'],
      [1, 'rgba(222,235,244,0)'],
    ]);
    c.fillRect(6, 1, 6, 93);
    return c.canvas;
  }
  function showers(c, w, L, wet, wind, t, brushes, layer) {
    if (wet < 0.005) return;
    const [count, velocity, width, shutter, alpha, floor] = [
      [0.4, 510, 0.84, 0.018, 0.16, 482],
      [0.19, 855, 1.13, 0.024, 0.33, 685],
      [0.027, 1380, 2.8, 0.032, 0.235, 810],
    ][layer];
    const rand = random(817 + layer);
    const amount = wet * (0.44 + 0.56 * L.clouds);
    const slope = 0.024 + 0.225 * wind;
    const span = w + 260;
    c.save();
    c.transform(1, 0, slope, 1, -130, 0);
    const daylight = 1 - L.night * 0.45;
    for (let i = 0; i < w * count * amount; i++) {
      const speed = velocity * (0.68 + rand() * 0.69);
      const bottom = floor - rand() * (layer === 2 ? 40 : 95);
      const len = shutter * speed * (0.64 + 0.68 * rand());
      const size = width * (0.55 + rand() * 0.7);
      const age = (t * speed) / (bottom + 70) + rand();
      // Re-seed only after impact, keeping the projected line continuous.
      const cycle = Math.floor(age);
      const x = ((rand() + cycle * 0.61803399) * span) % span;
      const y = (age - cycle) * (bottom + 70) - 70;
      const glint = 0.25 + 0.75 * rand() ** 2;
      const depthFade = 0.36 + 0.64 * ease((y - 75) / 295);
      c.globalAlpha = alpha * glint * depthFade * daylight * ease((bottom - y) / 38);
      c.drawImage(brushes[layer], x - size * 1.5, y - len, size * 3, len);
    }
    c.restore();
  }
  function spray(c, w, L, wet, wind, t, cache) {
    if (wet < 0.005) return;
    const density = wet * (0.37 + 0.63 * L.clouds);
    const mist = blend(L.haze, L.white, 0.18);
    c.fillStyle = gradient(c, 306, 645, [
      [0, rgb(mist, 0)],
      [0.44, rgb(mist, density * 0.17)],
      [1, rgb(mist, 0)],
    ]);
    c.fillRect(0, 306, w, 339);
    // Very short-lived impacts. Keep them past the animals, on the exposed ground.
    const left = Math.max(0, cache.rest.x + 825 * cache.rest.size);
    const rand = random(1391);
    const span = w - left;
    c.fillStyle = rgb(blend(L.white, [200, 227, 241], 0.65), 0.62);
    for (let i = 0; i < span * 0.11 * density; i++) {
      const age = t * (1.2 + rand() * 1.6) + rand();
      const p = (age % 1) * 3.4;
      const x = left + span * ((rand() + Math.floor(age) * 0.7548) % 1);
      const y = 476 + rand() * 167;
      const size = (0.5 + (y - 476) / 150) * (0.61 + rand() * 0.74);
      if (p > 1) continue;
      c.globalAlpha = 0.78 * (1 - p);
      const h = p * (1 - p) * size * 20;
      for (let j = -1; j <= 1; j++) {
        const drift = (wind * 0.41 + j) * p * size * 4;
        c.fillRect(x + drift, y - h * (j === 0 ? 1.25 : 0.65), size * 0.95, size * 1.3);
      }
      c.globalAlpha = (1 - p) * 0.21;
      c.fillRect(x - p * size * 4, y, 8 * p * size, 0.72);
    }
    c.globalAlpha = 1;
  }
  function lightning(c, w, storm, t, still) {
    if (storm < 0.05 || still) return;
    const age = t % 13.7;
    if (age > 0.85) return;
    const rand = random(Math.floor(t / 13.7) + 308);
    const start = w * (0.14 + 0.74 * rand());
    const strength = storm * ease(age / 0.092) * Math.exp(-age * 4.7);
    glow(c, start, 109, 360, [170, 194, 246], strength * 0.52);
    glow(c, start, 188, 172, [221, 232, 254], strength * 0.42);
    c.save();
    c.strokeStyle = rgb([225, 237, 255], strength);
    function branch(x, y, length, drift, depth) {
      c.beginPath();
      c.moveTo(x, y);
      const forks = [];
      while (length > 0) {
        const step = rand() * 7;
        y += step;
        x += drift * step + (rand() - 0.5) * 13;
        length -= step;
        c.lineTo(x, y);
        if (depth > 0 && rand() < 0.049)
          forks.push([x, y, length * (0.26 + 0.56 * rand()), rand() * 2 - 1, depth - 1]);
      }
      c.globalAlpha = depth ? 0.97 : 0.39;
      c.lineWidth = depth ? 1.22 : 0.64;
      c.stroke();
      forks.forEach((v) => branch(...v));
    }
    branch(start, 76, 287, rand() * 0.48 - 0.24, 1);
    c.restore();
    return { start, strength };
  }
  function textureCache() {
    if (!window.caches || !window.URL || typeof window.URL.createObjectURL !== 'function') return null;
    if (!textureCachePromise) {
      textureCachePromise = Promise.resolve()
        .then(() => window.caches.open(TEXTURE_CACHE_NAME))
        .then((cache) => {
          if (typeof window.caches.keys !== 'function') return cache;
          return window.caches
            .keys()
            .then((names) =>
              Promise.all(
                names
                  .filter(
                    (name) => name !== TEXTURE_CACHE_NAME && name.indexOf(TEXTURE_CACHE_PREFIX) === 0
                  )
                  .map((name) => window.caches.delete(name))
              )
            )
            .then(
              () => cache,
              () => cache
            );
        })
        .catch(() => null);
    }
    return textureCachePromise;
  }
  function loadDirect(url) {
    const img = new Image();
    return new Promise((resolve, reject) => {
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Missing Midrath texture'));
      img.src = url;
    });
  }
  function loadBlob(blob) {
    const objectUrl = window.URL.createObjectURL(blob);
    return loadDirect(objectUrl).then(
      (img) => {
        try {
          window.URL.revokeObjectURL(objectUrl);
        } catch (e) {}
        return img;
      },
      (err) => {
        try {
          window.URL.revokeObjectURL(objectUrl);
        } catch (e) {}
        throw err;
      }
    );
  }
  async function load(url) {
    const pending = textureCache();
    if (!pending) return loadDirect(url);
    const cache = await pending;
    if (!cache) return loadDirect(url);
    let response = null;
    let cached = false;
    try {
      response = await cache.match(url);
      cached = !!response;
    } catch (e) {}
    if (!response) {
      try {
        const fetched = await fetch(url, { credentials: 'same-origin' });
        if (!fetched || !fetched.ok) throw new Error('HTTP ' + (fetched ? fetched.status : 0));
        try {
          await cache.put(url, fetched.clone());
        } catch (e) {}
        response = fetched;
      } catch (e) {
        return loadDirect(url);
      }
    }
    try {
      return await loadBlob(await response.blob());
    } catch (e) {
      if (cached && typeof cache.delete === 'function') {
        try {
          await cache.delete(url);
        } catch (e2) {}
      }
      return loadDirect(url);
    }
  }
  function current() {
    const sky = window.mw && mw.midrathSky;
    if (!sky) return null;
    const now = sky.serverNowMs() / 1000;
    return { hour: sky.clockAt(now).hour, preset: sky.weatherAt(Math.floor(now)) };
  }
  async function create(host, url, initial = null, initialWinter = SITE_WINTER) {
    const avif = await supportsAvif();
    const small = innerWidth < SMALL_TIER_WIDTH;
    function textureFile(prefix, part) {
      return prefix + part + (small && SMALL_TIER_PARTS.has(part) ? '.small' : '') + (avif ? '.avif' : '.webp');
    }
    function loadTexture(prefix, part) {
      const preferred = textureFile(prefix, part);
      const fallback = prefix + part + '.webp';
      if (preferred === fallback) return load(url(preferred));
      return load(url(preferred)).catch(() => load(url(fallback)));
    }
    const palettes = new Map();
    // The first cloud phase is enough for a complete-looking first frame. The
    // other three are requested only after the core scene has loaded, then
    // merged into the running crossfade without re-fetching anything else.
    function seasonSet(cold) {
      if (!palettes.has(cold)) {
        const prefix = cold ? 'Midrath-Winter-' : 'Midrath-';
        const names = ['Rest', 'Grove', 'Thistles', 'Clouds'];
        if (cold) names.push('Reeds', 'Motion');
        const requests = Object.fromEntries(
          names.map((part) => [part, loadTexture(prefix, part)])
        );
        const core = Promise.all(names.map((part) => requests[part])).then((images) =>
          Object.fromEntries(names.map((part, i) => [part, images[i]]))
        );
        const set = { prefix, core, extra: null };
        palettes.set(cold, set);
        core.catch(() => palettes.delete(cold));
      }
      return palettes.get(cold);
    }
    function seasonExtras(set) {
      if (!set.extra) {
        const names = ['Clouds2', 'Clouds3', 'Clouds4'];
        set.extra = Promise.all(names.map((part) => loadTexture(set.prefix, part))).then((images) =>
          Object.fromEntries(names.map((part, i) => [part, images[i]]))
        );
        set.extra.catch(() => {
          set.extra = null;
        });
      }
      return set.extra;
    }
    let winter = initialWinter;
    const initialSet = seasonSet(winter);
    const [core, moonTexture, sunsTexture] = await Promise.all([
      initialSet.core,
      loadTexture('Midrath-', 'Moon'),
      loadTexture('Midrath-', 'Suns'),
    ]);
    let subject = core.Rest,
      tree = core.Grove,
      flowers = core.Thistles,
      clouds = core.Clouds,
      clouds2 = null,
      clouds3 = null,
      clouds4 = null,
      ice = core.Reeds,
      action = core.Motion;
    let seasonRevision = 0;
    const ctx = buffer(1, 1),
      canvas = ctx.canvas;
    canvas.setAttribute('aria-hidden', 'true');
    canvas.className = 'sf-landscape';
    // Append only once a complete scene can be painted.
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const black = matchMedia('(forced-colors: active), print');
    const lite = navigator.connection && navigator.connection.saveData;
    const flake = snowBrush();

    const brushes = [0.65, 1.45, 2.85].map(rainBrush);
    let stormTime = 12.17;
    const near = [1, 2, 3].map((i) => reeds(i, true)),
      far = [4, 5, 6].map((i) => reeds(i, false));
    let time = 2,
      angle = 0.24,
      travel = 0,
      cloudPhase = 0,
      prev = 0,
      handle,
      override = initial,
      paused = false,
      climate,
      displayHour,
      lastBake = 0,
      cache;
    let stopped = false,lens;
    function resize() {
      const ratio = Math.max(innerWidth, 1) / Math.max(innerHeight, 1);
      const scale = Math.min(
        devicePixelRatio || 1,
        1600 / innerWidth,
        1000 / innerHeight,
        Math.sqrt(1440000 / (innerWidth * innerHeight))
      );
      canvas.width = Math.max(1, Math.round(innerWidth * scale));
      canvas.height = Math.max(1, Math.round(innerHeight * scale));
      ctx.setTransform(canvas.width / (720 * ratio), 0, 0, canvas.height / 720, 0, 0);
      cache = null;
      lens=makeLens(720*ratio,canvas);
    }
    // Colour and geometry are baked only on a change of light, never for each raindrop.
    function bake(w, hour, L, key) {
      const shade = blend([38, 36, 39], L.top, 0.44);
      const tint = blend([251, 243, 240], L.shine, 0.63 + L.night * 0.09);
      const opacity = 0.035 + 0.12 * L.night + 0.045 * L.clouds;
      const lightTile = (img) => colorize(img, tint, shade, opacity);
      const grove = colorize(
        tree,
        winter
          ? blend([185, 209, 229], L.shine, 0.43).map((v) => v * (1 - 0.42 * L.night))
          : blend([246, 193, 111], L.shine, 0.47),
        shade,
        0.042
      );
      const lights = sourceLights(w, hour, L.clouds);
      const grassTile = (img) => (winter ? illuminate(lightTile(frosted(img, L)), lights) : lightTile(img));
      const cloudFrames = [clouds, clouds2, clouds3, clouds4].filter(Boolean).map((img) =>
        winter
          ? cloudAtlas(img, L, lights)
          : colorize(img, blend(L.white, L.mid, L.clouds * 0.42), L.mid, 0.14)
      );
      // The four baked time slices are cross-faded at render time. The mixed
      // canvas supplies the cloud imagery and the scattering masks.
      const cloudMix = buffer(cloudFrames[0].width, cloudFrames[0].height);
      const cloud = cloudMix.canvas;
      const backdrop = buffer(canvas.width, canvas.height);
      backdrop.scale(canvas.width / w, canvas.height / 720);
      heavens(backdrop, w, L, random(743));
      const land = buffer(canvas.width, canvas.height);
      land.scale(canvas.width / w, canvas.height / 720);
      const frame = winter ? winterFrame(w, innerWidth) : null;
      const hub = forest(land, w, grove, L, frame);
      const scatter = scattering(w, lights, L, canvas, clouds);
      const landSurface=scatter?scatter.ground:buffer(canvas.width,canvas.height);
      if(!scatter)landSurface.scale(canvas.width/w,canvas.height/720);
      let landLights;
      if (winter) {
        hub.sail = sailTile(action, hub, L);
        const scale = opticsScale(w, canvas);
        landLights =
          L.clouds > 0.97
            ? []
            : lights.map((body) => groveLight(w, hub, body, Math.ceil(w * scale), Math.ceil(540 * scale)));
      }
      const size = winter ? frame.rest.size : Math.min(0.94, w / 1120 + 0.29);
      const wide = ease((innerWidth - 1480) / 465);
      const x = winter
        ? frame.rest.x
        : Math.min(w * (w < 640 ? 0.245 : 0.184 - 0.055 * wide), 391 * size) - 415 * size;
      const patches = far.map(grassTile);
      const bottom = winter ? frame.rest.bottom : 606 + (size - 0.6) * 113;
      let bird = null;
      if (winter && action && action.width >= BIRD_ATLAS_W && action.height >= BIRD_ATLAS_H) {
        const matte = cleanBirdMatte(action);
        const base = buffer(BIRD_ATLAS_W, BIRD_ATLAS_H);
        if (matte) base.drawImage(matte, 0, 0);
        else base.drawImage(action, 0, 0, BIRD_ATLAS_W, BIRD_ATLAS_H, 0, 0, BIRD_ATLAS_W, BIRD_ATLAS_H);
        const lit = colorize(base.canvas, tint, shade, clamp(opacity + 0.04));
        const tile = buffer(BIRD_ATLAS_W, BIRD_ATLAS_H);
        tile.drawImage(lit, 0, 0);
        // Soften the cutout with the same atmospheric colour that sits behind
        // the bird at this time of day, both in sun and at night.
        tile.globalCompositeOperation = 'source-atop';
        tile.fillStyle = rgb(blend(L.haze, L.mid, 0.45), clamp(0.14 + 0.07 * L.clouds + 0.05 * L.night));
        tile.fillRect(0, 0, BIRD_ATLAS_W, BIRD_ATLAS_H);
        tile.globalCompositeOperation = 'source-over';
        bird = tile.canvas;
      }
      // Tint before feathering the cut lines so the translucent seams do not glow.
      const rest = {
        x,
        bottom,
        size,
        winter,
        motion: winter ? lightTile(action) : null,
        bird,
        ...lightRest(subject, L, winter, tint, shade, opacity, lights),
      };
      const fade = gradient(ctx, 526, 720, [
        [0, 'rgba(13,16,19,0)'],
        [0.58, 'rgba(13,16,19,.17)'],
        [0.89, 'rgba(10,13,16,.93)'],
        [1, '#0a0d10'],
      ]);
      const blooms = winter ? illuminate(lightTile(flowers), lights) : flowersLayer(grassTile(flowers));
      return {
        key,
        rest,
        fade,
        meadow: patches,
        flowers: blooms,
        bank: winter ? [bankPatch(blooms, false), bankPatch(blooms, true)] : null,
        reeds: winter ? illuminate(lightTile(ice), lights) : null,
        hub,
        backdrop: backdrop.canvas,
        forest: land.canvas,
        cloud,
        cloudFrames,
        cloudMix,
        scatter,
        landSurface,
        landLights,
        grass: near.map(grassTile),
      };
    }
    function render(dt, still, now, reset) {
      const state = override || current() || { hour: 16, preset: 'light.1' };
      const goal = weather[state.preset] || weather['light.1'];
      climate =
        !climate || still || dt === 0
          ? goal
          : blend(climate, goal, 1 - Math.exp(-dt / (override ? 0.28 : 3)));
      const [cover, windPower, precip, storm] = climate;
      time += dt;
      const wind = airAt(time, windPower);
      const rain = winter ? 0 : precip;
      const flakes = winter ? precip : 0;
      stormTime = storm > 0.05 ? stormTime + dt : 12.17;
      angle -= dt * (winter ? ((2 * PI) / 43) * (0.9 + 0.2 * wind) : 0.021 + wind * 0.18);
      travel += dt * (0.6 + wind * 25);
      const w = (720 * innerWidth) / Math.max(innerHeight, 1);
      const hour = (displayHour = still || reset ? state.hour : advanceHour(displayHour, state.hour, dt));
      const moving = hour !== state.hour;
      // Keep the sky cache in step with the exact endpoints. In particular
      // a transition back to clear sky must release the last cloud shadow.
      const skyCover = winter ? Math.round(cover * 10) / 10 : cover;
      const L = light(hour, skyCover);
      if (winter) winterLight(L);
      const bodies = lightsAt(w, hour);
      const group = bodies.map((body) => body.size).join(',');
      const key =
        (override && !moving ? 'p' + hour : Math.floor(hour * 20)) +
        '/' +
        (winter ? skyCover : Math.round(cover * 8));
      // During a scrub keep animating the sky at frame rate. Rate-limit only
      // expensive texture relighting, and always resolve the final setting.
      if (!cache || group !== cache.group || (key !== cache.key && (!moving || now - lastBake >= 130))) {
        cache = bake(w, hour, L, key);
        cache.group = group;
        lastBake = now;
      }
      if (cache.cloudFrames) {
        const frames = cache.cloudFrames;
        const churn = 0.75 + 1.75 * wind;
        cloudPhase = (cloudPhase + (dt * churn * frames.length) / CLOUD_CHURN_SECONDS) % frames.length;
        const first = Math.floor(cloudPhase) % frames.length;
        const weight = cloudPhase - Math.floor(cloudPhase);
        const second = (first + 1) % frames.length;
        const mix = cache.cloudMix;
        mix.globalCompositeOperation = 'source-over';
        mix.globalAlpha = 1;
        mix.clearRect(0, 0, mix.canvas.width, mix.canvas.height);
        mix.globalCompositeOperation = 'lighter';
        mix.globalAlpha = 1 - weight;
        mix.drawImage(frames[first], 0, 0);
        mix.globalAlpha = weight;
        mix.drawImage(frames[second], 0, 0);
        mix.globalAlpha = 1;
        mix.globalCompositeOperation = 'source-over';
      }
      if (moving) heavens(ctx, w, L, random(743));
      else ctx.drawImage(cache.backdrop, 0, 0, w, 720);
      drawBodies(ctx, bodies, cover, moonTexture, sunsTexture, time);
      if (cache.scatter) positionScattering(cache.scatter, w, sourceLights(w, hour, cover));
      const span = Math.max(w, 860);
      const flare=cover<.88&&bodies.length>0;
      if (winter) winterClouds(ctx, cache.cloud, w, travel, cover, cache.scatter, time);
      else {
        const layer=cache.landSurface;
        const fx = cache.scatter;
        if (fx) {
          fx.mask.clearRect(0, 0, fx.width, fx.height);
          fx.depth.clearRect(0, 0, fx.width, fx.height);
        }
        const drift = (phase, speed = 1) => Math.sin(time * 0.085 * speed + phase);
        layer.clearRect(-1,-1,w+2,722);
        cloudBand(
          layer,
          cache.cloud,
          w,
          122 + drift(0.3) * 3,
          span * 0.85 * (1 + drift(1.1, 0.8) * 0.012),
          214,
          travel * 0.46 + drift(2.2) * 16,
          cover * 0.64,
          fx
        );
        cloudBand(
          layer,
          cache.cloud,
          w,
          -62 + drift(3.1) * 4,
          span * 1.19 * (1 + drift(0.6, 0.7) * 0.01),
          338,
          travel + 213 + drift(1.4) * 24,
          Math.sqrt(cover) * 0.83,
          fx
        );
        cloudBand(
          layer,
          cache.cloud,
          w,
          -174 + drift(4.4, 0.7) * 5,
          span * 1.6,
          421,
          travel * 1.32 + drift(2.8, 1.2) * 30,
          cover * cover * 0.65,
          fx
        );
        ctx.drawImage(layer.canvas,0,0,w,720);
        if(flare)exposeLens(lens,bodies,w,fx,layer.canvas,cache.forest);
        if (fx) {
          fx.cover = cover;
          shineThrough(ctx, fx);
        }
      }
      // Diffuse the differently coloured discs through passing clouds.
      if (!winter) {
        for (const body of bodies) {
          glow(
            ctx,
            body.x,
            body.y,
            178,
            body.corona || body.color,
            body.power * cover * (1 - cover) * 0.9
          );
        }
      }
      const flash = lightning(ctx, w, storm, stormTime, still);
      if (winter){
        winterLandscape(ctx, cache, w, angle, flash, time, wind);
        if(flare)exposeLens(lens,bodies,w,cache.scatter,null,cache.landSurface.canvas);
      }else {
        const reading = readingMode();
        if (reading) {
          ctx.save();
          ctx.translate(w, 720);
          ctx.scale(READ_GROVE_SCALE, READ_GROVE_SCALE);
          ctx.translate(-w, -720);
        }
        ctx.drawImage(cache.forest, 0, 0, w, 720);
        mill(ctx, cache.hub, L, angle);
        if (reading) ctx.restore();
      }
      if (flakes > 0.005) {
        ctx.fillStyle = gradient(ctx, 180, 550, [
          [0, rgb(L.haze, 0)],
          [0.64, rgb(L.haze, flakes * 0.11)],
          [1, rgb(L.haze, 0)],
        ]);
        ctx.fillRect(0, 180, w, 370);
        snow(ctx, w, L, flakes, wind, time, travel, flake, 0);
      }
      if (rain > 0.005) cloudBand(ctx, cache.cloud, w, 210, span * 0.86, 338, travel * 2.2, rain * 0.22);
      showers(ctx, w, L, rain, wind, time, brushes, 0);

      const fx = cache.scatter;
      const ground = fx || (flare&&bodies.some(b=>b.y+b.size>128)) ? cache.landSurface : ctx;
      if (ground!==ctx) ground.clearRect(-1, -1, w + 2, 722);
      subjectScale(ground, () => meadowWind(ground, w, cache, time, wind));
      const readSubject = readingMode();
      if (!readSubject) {
        breathing(ground, cache.rest, time, w, wind);
      } else {
        // Draw the subject on its own layer so its right edge can be softened
        // where scaling exposes the grove behind it.
        if (!cache.restScratch) {
          cache.restScratch = buffer(ground.canvas.width, ground.canvas.height);
          cache.restScratch.canvas.className = 'sf-landscape-rest';
        }
        const temp = cache.restScratch;
        temp.setTransform(1, 0, 0, 1, 0, 0);
        temp.clearRect(0, 0, temp.canvas.width, temp.canvas.height);
        temp.setTransform(ground.canvas.width / w, 0, 0, ground.canvas.height / 720, 0, 0);
        temp.save();
        temp.translate(0, 720);
        temp.scale(READ_SUBJECT_SCALE, READ_SUBJECT_SCALE);
        temp.translate(0, -720);
        breathing(temp, cache.rest, time, w, wind);
        temp.restore();
        temp.globalCompositeOperation = 'destination-in';
        const fadeStart = w * (READ_SUBJECT_SCALE - 0.08);
        const fadeEnd = w * READ_SUBJECT_SCALE;
        const mask = temp.createLinearGradient(0, 0, w, 0);
        mask.addColorStop(0, 'rgba(255,255,255,1)');
        mask.addColorStop(fadeStart / w, 'rgba(255,255,255,1)');
        mask.addColorStop(fadeEnd / w, 'rgba(255,255,255,0)');
        mask.addColorStop(1, 'rgba(255,255,255,0)');
        temp.fillStyle = mask;
        temp.fillRect(0, 0, w, 720);
        temp.globalCompositeOperation = 'source-over';
        ground.save();
        ground.setTransform(1, 0, 0, 1, 0, 0);
        ground.drawImage(temp.canvas, 0, 0);
        ground.restore();
      }
      subjectScale(ground, () => lowGrass(ground, w, cache, time, wind));
      // Warm drifting motes in fair weather, faint green fireflies at night.
      if (!winter && cover < 0.65) {
        const rng = random(161);
        for (let i = 0; i < w / 25; i++) {
          const x = (rng() * w + time * (3 + wind * 6)) % w;
          const y = 350 + rng() * 245 + Math.sin(time * 0.57 + i) * 14;
          const pulse = (0.5 + 0.5 * Math.sin(time * 0.96 + i)) * (0.65 - cover);
          const color = blend([255, 229, 136], [128, 255, 192], L.night);
          glow(ground, x, y, 5, color, pulse * 0.53);
          circle(ground, x, y, 0.5 + rng(), rgb(color, pulse));
        }
      }
      spray(ground, w, L, rain, wind, time, cache);
      showers(ground, w, L, rain, wind, time, brushes, 1);
      if (flakes > 0.005) snow(ground, w, L, flakes, wind, time, travel, flake, 1);
      if (winter) subjectScale(ground, () => iceGrass(ground, cache, time, wind));
      grasses(ground, w, cache.grass, time, wind);
      if (fx) {
        ground.save();
        ground.globalCompositeOperation = 'source-atop';
        ground.globalAlpha = 0.45;
        ground.drawImage(fx.shade.canvas, 0, 0, w, 720);
        ground.restore();
      }
      if(ground!==ctx)ctx.drawImage(ground.canvas,0,0,w,720);
      if(flare)lensFlares(ctx,lens,bodies,w,cover,ground!==ctx?ground.canvas:null);
      if (flakes > 0.005) snow(ctx, w, L, flakes, wind, time, travel, flake, 2);
      showers(ctx, w, L, rain, wind, time, brushes, 2);
    }

    function schedule() {
      clearTimeout(handle);
      if (
        stopped ||
        document.hidden ||
        black.matches ||
        document.documentElement.classList.contains('citizen-feature-pure-black-clientpref-1')
      ) {
        prev = 0;
        return;
      }
      const now = performance.now(),
        still = paused || motion.matches || lite;
      const dt = prev && !still ? Math.min(0.15, (now - prev) / 1000) : 0;
      const reset = !prev;
      prev = now;
      render(dt, still, now, reset);
      if (still && override) return;
      handle = setTimeout(
        schedule,
        still ? 15000 : override && displayHour !== override.hour ? 27 : innerWidth < 700 ? 83 : 55
      );
    }
    let resizeFrame;
    function layout() {
      cancelAnimationFrame(resizeFrame);
      resizeFrame = requestAnimationFrame(() => {
        resize();
        schedule();
      });
    }
    // Only the wiki skin changes the pure black preference. The preview toggles
    // its reading surface using CSS without re-rendering or advancing the clock.
    const observer = new MutationObserver(schedule);
    if (!document.documentElement.hasAttribute('data-midrath-preview')) {
      observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    }
    function startExtras(set, revision) {
      seasonExtras(set)
        .then((extra) => {
          if (stopped || revision !== seasonRevision) return;
          clouds2 = extra.Clouds2;
          clouds3 = extra.Clouds3;
          clouds4 = extra.Clouds4;
          cache = null;
          schedule();
        })
        .catch(() => {});
    }
    resize();
    schedule();
    host.prepend(canvas);
    window.addEventListener('resize', layout);
    document.addEventListener('visibilitychange', schedule);
    motion.addEventListener('change', schedule);
    black.addEventListener('change', schedule);
    startExtras(initialSet, 0);
    return {
      set(next) {
        if (next && (!Object.hasOwn(weather, next.preset) || !(next.hour >= 0 && next.hour < 24))) return;
        override = next;
        schedule();
      },
      async winter(value) {
        if (winter === value) return;
        const revision = ++seasonRevision;
        const set = seasonSet(value);
        const core = await set.core;
        if (stopped || revision !== seasonRevision) return;
        subject = core.Rest;
        tree = core.Grove;
        flowers = core.Thistles;
        clouds = core.Clouds;
        clouds2 = clouds3 = clouds4 = null;
        ice = core.Reeds;
        action = core.Motion;
        winter = value;
        cache = null;
        schedule();
        startExtras(set, revision);
      },
      pause(value) {
        paused = value;
        schedule();
      },
      destroy() {
        stopped = true;
        clearTimeout(handle);
        cancelAnimationFrame(resizeFrame);
        window.removeEventListener('resize', layout);
        document.removeEventListener('visibilitychange', schedule);
        motion.removeEventListener('change', schedule);
        black.removeEventListener('change', schedule);
        observer.disconnect();
        canvas.remove();
      },
    };
  }

  // The standalone preview supplies only the clock gadget and a local image URL.
  if (document.documentElement.hasAttribute('data-midrath-preview')) {
    window.MidrathPreview = { create, current, weather, siteWinter: SITE_WINTER };
    return;
  }
  if (
    !window.mw ||
    !mw.config ||
    mw.config.get('skin') !== 'citizen' ||
    mw.config.get('wgAction') !== 'view' ||
    document.querySelector('.sf-landscape')
  )
    return;
  const root = document.documentElement;
  function mount() {
    if (!document.body || !document.querySelector('.mw-body')) return;
    const inaccessible = matchMedia('(forced-colors: active), print');
    if (inaccessible.matches || root.classList.contains('citizen-feature-pure-black-clientpref-1')) {
      const pending = new MutationObserver(retry);
      function retry() {
        if (inaccessible.matches || root.classList.contains('citizen-feature-pure-black-clientpref-1'))
          return;
        pending.disconnect();
        inaccessible.removeEventListener('change', retry);
        mount();
      }
      pending.observe(root, { attributes: true, attributeFilter: ['class'] });
      inaccessible.addEventListener('change', retry);
      return;
    }
    // The homepage weather card already owns the clock. Ordinary articles
    // need only the predictor, with no card CSS, API lookups or polling.
    if (!mw.midrathSky && !document.querySelector('.midrath-sky, .midrath-now, [data-midrath-sky]')) {
      mw.loader.load('ext.gadget.MidrathForecast');
    }
    let season = mw.storage.get('sf-season');
    const states = ['site', 'normal', 'winter'];
    if (!states.includes(season)) season = 'site';
    const isWinter = (mode) => (mode === 'site' ? SITE_WINTER : mode === 'winter');
    create(document.body, (name) => mw.util.getUrl('Special:Redirect/file/' + name), null, isWinter(season))
      .then((scene) => {
        root.classList.add('sf-has-landscape');
        let pause = mw.storage.get('sf-still') === '1';
        if (pause) scene.pause(true);
        const footer = document.querySelector('#footer-places ul, ul#footer-places');
        if (!footer) return;
        const li = document.createElement('li');
        const switcher = document.createElement('button');
        switcher.type = 'button';
        switcher.className = 'sf-landscape-toggle';
        const label = () => {
          switcher.textContent =
            '背景季节 · ' +
            (season === 'site'
              ? '跟随活动（' + (SITE_WINTER ? '冬季' : '常态') + '）'
              : isWinter(season)
                ? '冬季'
                : '常态');
        };
        label();
        switcher.addEventListener('click', async () => {
          const next = states[(states.indexOf(season) + 1) % states.length];
          switcher.disabled = true;
          try {
            await scene.winter(isWinter(next));
            season = next;
            mw.storage.set('sf-season', season);
            label();
          } catch {
            switcher.textContent = '季节加载失败，点击重试';
          } finally {
            switcher.disabled = false;
          }
        });
        li.appendChild(switcher);
        footer.appendChild(li);
        if (matchMedia('(prefers-reduced-motion: reduce)').matches || navigator.connection?.saveData) return;
        const item = document.createElement('li');
        const button = document.createElement('button');
        button.className = 'sf-landscape-toggle';
        function apply() {
          button.textContent = pause ? '恢复背景动画' : '暂停背景动画';
        }
        apply();
        button.addEventListener('click', () => {
          pause = !pause;
          scene.pause(pause);
          mw.storage.set('sf-still', pause ? '1' : '0');
          apply();
        });
        item.appendChild(button);
        footer.appendChild(item);
      })
      .catch(() => {
        root.classList.remove('sf-has-landscape');
        document.querySelector('.sf-landscape')?.remove();
      });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount, { once: true });
  else mount();
})();
