// Offline contract test for the existing sky gadget, Lua definitions and visual layer.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { resolve } from 'node:path';
import { test } from 'node:test';

const read = (path) => readFileSync(resolve(import.meta.dirname, '../..', path), 'utf8');
const source = read('wiki/mediawiki/Gadget-MidrathScene.js');
const sky = read('wiki/mediawiki/Gadget-MidrathSky.js');
const noop = () => {};
function preview(scene = source, skyCode = sky) {
  const ctx = {
    performance,
    document: { documentElement: { hasAttribute: () => true } },
    mw: { hook: () => ({ add: noop }) },
  };
  ctx.window = ctx;
  runInNewContext(skyCode, ctx);
  runInNewContext(scene, ctx);
  return ctx;
}
test('minified preview bundles load, match the source API and are smaller', () => {
  const minScene = read('wiki/mediawiki/Gadget-MidrathScene.min.js');
  const minSky = read('wiki/mediawiki/Gadget-MidrathSky.min.js');
  const full = preview();
  const min = preview(minScene, minSky);
  assert.equal(typeof min.MidrathPreview.create, 'function');
  assert.equal(typeof min.MidrathPreview.current, 'function');
  assert.deepEqual(Object.keys(min.MidrathPreview.weather).sort(), Object.keys(full.MidrathPreview.weather).sort());
  assert.equal(min.MidrathPreview.siteWinter, full.MidrathPreview.siteWinter);
  for (const seconds of [1796083200, 1798760000]) {
    assert.deepEqual(min.mw.midrathSky.clockAt(seconds).hour, full.mw.midrathSky.clockAt(seconds).hour);
    assert.equal(min.mw.midrathSky.weatherAt(seconds), full.mw.midrathSky.weatherAt(seconds));
  }
  assert.ok(Buffer.byteLength(minScene) < Buffer.byteLength(source));
  assert.ok(Buffer.byteLength(minSky) < Buffer.byteLength(sky));
});
test('preset coefficients match the native weather data', () => {
  const presets = preview().MidrathPreview.weather;
  const lua = read('wiki/modules/Data_Weather.lua');
  const matches = [...lua.matchAll(/\["([\w.]+)"\] = \{[^]*?preset = \{([^}]+)\}/g)];
  assert.equal(matches.length, 8);
  assert.deepEqual(Object.keys(presets).sort(), matches.map((m) => m[1]).sort());
  for (const [, id, fields] of matches) {
    for (const [i, k] of ['overcast', 'wind', 'rain', 'lightning'].entries()) {
      const value = Number(fields.match(new RegExp(k + ' = ([0-9.]+)'))[1]);
      assert.ok(Math.abs(presets[id][i] - value) < 1e-6, id + ' ' + k);
    }
  }
});
test('scene follows the wiki clock and all 8 presets over one month', () => {
  const { MidrathPreview: api, mw } = preview();
  const ids = new Set();
  for (let s = 1796083200; s < 1798761600; s += 300) {
    mw.midrathSky.serverNowMs = () => s * 1000 + 507;
    const { hour, preset } = api.current();
    assert.equal(hour, mw.midrathSky.clockAt(s + 0.507).hour);
    assert.equal(preset, mw.midrathSky.weatherAt(s));
    ids.add(preset);
  }
  assert.deepEqual([...ids].sort(), Object.keys(api.weather).sort());
});
test('each season separately fits its texture budget and the gadget files are present', () => {
  for (const suffix of ['css', 'js']) {
    assert.ok(existsSync(resolve(import.meta.dirname, '../../wiki/mediawiki/Gadget-MidrathScene.' + suffix)));
  }
  const bytes = ['Rest', 'Grove', 'Thistles', 'Clouds', 'Clouds2', 'Clouds3', 'Clouds4'].map((part) => {
    const file = readFileSync(resolve(import.meta.dirname, '../../assets/midrath/Midrath-' + part + '.webp'));
    assert.equal(file.toString('ascii', 8, 12), 'WEBP');
    return file.length;
  });
  assert.ok(bytes.reduce((a, b) => a + b) < 640 * 1024);
  const moon = readFileSync(resolve(import.meta.dirname, '../../assets/midrath/Midrath-Moon.webp'));
  assert.equal(moon.toString('ascii', 8, 12), 'WEBP');
  const suns = readFileSync(resolve(import.meta.dirname, '../../assets/midrath/Midrath-Suns.webp'));
  assert.equal(suns.toString('ascii', 8, 12), 'WEBP');
  const cold = ['Rest', 'Grove', 'Clouds', 'Clouds2', 'Clouds3', 'Clouds4', 'Reeds', 'Thistles', 'Motion'].map((part) => {
    const file = readFileSync(
      resolve(import.meta.dirname, '../../assets/midrath/winter/Midrath-Winter-' + part + '.webp')
    );
    assert.equal(file.toString('ascii', 8, 12), 'WEBP');
    const shapes = {
      Clouds: [1088, 1044],
      Clouds2: [1088, 1044],
      Clouds3: [1088, 1044],
      Clouds4: [1088, 1044],
      Reeds: [590, 642],
      Motion: [1216, 1152],
      Grove: [1232, 480],
      Rest: [1854, 1020],
    };
    if (shapes[part]) {
      assert.equal(file.toString('ascii', 12, 16), 'VP8X');
      const size = [file.readUIntLE(24, 3) + 1, file.readUIntLE(27, 3) + 1];
      assert.deepEqual(size, shapes[part]);
    }
    return file.length;
  });
  assert.ok(cold.reduce((a, b) => a + b) + moon.length + suns.length < 768 * 1024);
  assert.ok(bytes.reduce((a, b) => a + b) + moon.length + suns.length < 640 * 1024);
});
test('AVIF and half-resolution variants cover each season', () => {
  const groups = [
    ['assets/midrath', 'Midrath-', ['Rest', 'Grove', 'Thistles', 'Clouds', 'Clouds2', 'Clouds3', 'Clouds4', 'Moon', 'Suns']],
    ['assets/midrath/winter', 'Midrath-Winter-', ['Rest', 'Grove', 'Thistles', 'Clouds', 'Clouds2', 'Clouds3', 'Clouds4', 'Reeds', 'Motion']],
  ];
  const wholeOnly = new Set(['Moon', 'Suns', 'Motion']);
  for (const [directory, prefix, parts] of groups) {
    for (const part of parts) {
      const base = resolve(import.meta.dirname, '../..', directory, prefix + part);
      const avif = readFileSync(base + '.avif');
      assert.equal(avif.toString('ascii', 4, 12), 'ftypavif');
      if (!wholeOnly.has(part)) {
        const smallWebp = readFileSync(base + '.small.webp');
        assert.equal(smallWebp.toString('ascii', 8, 12), 'WEBP');
        const smallAvif = readFileSync(base + '.small.avif');
        assert.equal(smallAvif.toString('ascii', 4, 12), 'ftypavif');
      }
    }
  }
});
test('preview AVIF preloads point at existing winter core files', () => {
  const html = read('assets/midrath/index.html');
  const hrefs = [
    ...html.matchAll(/<link rel="preload" as="image" type="image\/avif" href="([^"]+)"/g),
  ].map((match) => match[1]);
  assert.equal(hrefs.length, 13);
  for (const href of hrefs) {
    assert.ok(existsSync(resolve(import.meta.dirname, '../..', 'assets/midrath', href)), href);
  }
});
// Exercise internal geometry without exposing a testing API in the gadget.
function optics() {
  return preview(
    source.replace(
      'window.MidrathPreview = {',
      'window.MidrathPreview = {sourceLights,iceGrass,forest,scattering,winterClouds,winterShelf,breathing,winterMill,exhale,groveLight,winterLandscape,lightsAt,advanceHour,drawBodies,positionScattering,canopy,crownBend,airAt,restPeriod,restBreath,winterFrame,shelfLip,meadowWind,'
    )
  );
}
test('entangled suns rise and set together, moon and snow soften direct light', () => {
  const { sourceLights } = optics().MidrathPreview;
  for (const width of [332, 1280, 1880]) {
    const morning = sourceLights(width, 7.33, 0);
    const midday = sourceLights(width, 14.68, 0);
    const evening = sourceLights(width, 20, 0);
    const [night] = sourceLights(width, 0, 0);
    // Saphene is no longer a separate morning or evening sun; both travel as one pair.
    assert.equal(morning.length, 2);
    assert.equal(midday.length, 2);
    assert.equal(evening.length, 2);
    assert.ok(morning.every((body) => body.dx < 0 && body.dy < 0));
    assert.ok(evening.every((body) => body.dx > 0 && body.dy < 0));
    assert.ok(midday.every((body) => body.dy < 0));
    assert.equal(Math.sign(midday[0].dx), Math.sign(midday[1].dx));
    // The blue companion keeps a fixed, small offset below-right of Mora.
    const [companion, lead] = midday;
    assert.ok(companion.x > lead.x && companion.y > lead.y);
    assert.ok(Math.hypot(companion.x - lead.x, companion.y - lead.y) < 70);
    assert.ok(night.moon && night.strength < morning[0].strength);
    assert.ok(sourceLights(width, 20, 1)[0].strength < evening[0].strength * 0.04);
    for (const body of [...morning, ...midday, ...evening, night])
      assert.ok(Math.abs(Math.hypot(body.dx, body.dy) - 1) < 1e-6);
  }
});
test('each disc samples its own moving cloud mask, with no readback or clear-sky shadow', () => {
  const ctx = optics();
  const { sourceLights, scattering, winterClouds } = ctx.MidrathPreview;
  const canvas = () => ({
    width: 1280,
    height: 720,
    getContext() {
      const calls = [];
      return {
        canvas: this,
        calls,
        save: noop,
        restore: noop,
        scale: noop,
        translate: noop,
        clearRect: noop,
        fillRect: noop,
        beginPath: noop,
        moveTo: noop,
        arc: noop,
        closePath: noop,
        fill: noop,
        rotate: noop,
        createRadialGradient: () => ({ addColorStop: noop }),
        drawImage: (...args) => calls.push(args),
      };
    },
  });
  ctx.document.createElement = canvas;
  for (const hour of [0, 14.68]) {
    const view = canvas().getContext();
    const lights = sourceLights(1280, hour, 0.1);
    const raw = { width: 1088, height: 1044 };
    const build = (clouds) => scattering(1280, lights, { clouds }, view.canvas, raw);
    assert.equal(build(0), null);
    assert.equal(build(1), null);
    const fx = build(0.1);
    assert.equal(fx.sources.length, hour ? 2 : 1);
    const atlas = { width: 1088, height: 464 };
    winterClouds(view, atlas, 1280, 0, 0.1, fx);
    const calls = fx.mask.calls;
    assert.ok(calls.length > 2);
    for (const [i, call] of calls.entries()) {
      assert.equal(call[0], atlas);
      const depth = fx.depth.calls[i];
      assert.equal(depth[0], raw);
      assert.equal(depth[2], 928 + call[2] / 4);
      assert.deepEqual(depth.slice(5), call.slice(5));
      for (const k of [5, 6, 7, 8]) assert.ok(Math.abs(call[k] - view.calls[i][k] * fx.scale) < 1e-6);
    }
    for (const body of fx.sources) {
      assert.equal(body.disk.calls.length, 9);
      const [img, x, y] = body.disk.calls[4];
      assert.equal(img, fx.mask.canvas);
      assert.ok(Math.abs(x + 0.5 - body.x) < 0.001 && Math.abs(y + 0.5 - body.y) < 0.001);
      assert.ok(fx.shade.calls.some(([img]) => img === body.disk.canvas));
    }
    const firstX = calls[0][5];
    calls.length = 0;
    winterClouds(view, atlas, 1280, 58, 0.1, fx);
    assert.notEqual(calls[0][5], firstX);
  }
});
test('both entangled suns illuminate the winter mill and canopy', () => {
  const ctx = optics();
  const { winterLandscape, groveLight, sourceLights } = ctx.MidrathPreview;
  const calls = [],
    walls = [];
  const surface = () => ({
    width: 576,
    height: 243,
    getContext() {
      return new Proxy(
        {
          canvas: this,
          createRadialGradient: () => ({ addColorStop: noop }),
          createLinearGradient(x, y, u, v) {
            const colors = [];
            if (x === 1009 && u === 1069) walls.push(colors);
            return { addColorStop: (_, color) => colors.push(color) };
          },
          drawImage(img) {
            calls.push([this.canvas, this.globalCompositeOperation, img]);
          },
        },
        { get: (obj, key) => obj[key] || noop }
      );
    },
  });
  ctx.document.createElement = surface;
  ctx.Path2D = class {};
  const hub = { cx: 1024, cy: 247, scale: 1.3, sail: {}, haze: [160, 176, 191], air: 0.21 };
  const lights = sourceLights(1280, 14.68, 0.1);
  const landLights = lights.map((body) => groveLight(1280, hub, body, 576, 243));
  // Each source still supplies an independent wall gradient. The fused pair
  // shares a side of the tower, but the warm and cool lights stay distinct.
  assert.equal(walls.length, 2);
  for (const stops of walls) {
    assert.match(stops[0], /^rgba\(/);
    assert.match(stops[2], /^rgba\(/);
    assert.notEqual(stops[0], stops[2]);
  }
  assert.notDeepEqual(walls[0], walls[1]);
  const ground = surface().getContext(),
    rays = surface().getContext();
  const sources = lights.map(() => ({ disk: { canvas: {} } }));
  const scatter = { ground, rays, sources, width: 576, height: 243 };
  const cache = { scatter, forest: {}, hub, landLights, landSurface: ground };
  winterLandscape(surface().getContext(), cache, 1280, 0.5);
  const dim = calls.filter(([target]) => target === rays.canvas);
  assert.equal(dim.length, 4);
  for (const [i, body] of sources.entries()) {
    assert.equal(dim[i * 2][1], 'copy');
    assert.equal(dim[i * 2][2], landLights[i]);
    assert.equal(dim[i * 2 + 1][1], 'destination-out');
    assert.equal(dim[i * 2 + 1][2], body.disk.canvas);
  }
  const landscape = calls.filter(([target]) => target === ground.canvas);
  assert.equal(landscape[0][2], cache.forest);
  assert.equal(landscape.filter(([, , img]) => img === hub.sail).length, 4);
  assert.equal(landscape.filter(([, op, img]) => op === 'source-atop' && img === rays.canvas).length, 2);
});
test('twin suns and cloud sampling advance through the old six-second cache boundary', () => {
  const ctx = optics();
  const { lightsAt, sourceLights, advanceHour, drawBodies, scattering, positionScattering } =
    ctx.MidrathPreview;
  const pairDraws = [];
  const sunsTexture = {};
  let trackedCanvas;
  const layer = () => ({
    getContext() {
      const owner = this;
      return new Proxy(
        {
          canvas: this,
          createRadialGradient: () => ({ addColorStop: noop }),
          drawImage: (img, ...args) => {
            if (owner === trackedCanvas && img === sunsTexture) pairDraws.push(args);
          },
        },
        { get: (obj, key) => obj[key] || noop }
      );
    },
  });
  ctx.document.createElement = layer;
  const w = 1280,
    canvas = { width: w, height: 720 },
    view = layer().getContext();
  trackedCanvas = view.canvas;
  const start = 14.665,
    fx = scattering(w, sourceLights(w, start, 0.1), { clouds: 0.1 }, canvas, {});
  let hour = start,
    prev;
  for (let i = 1; i <= 240; i++) {
    const target = start + (0.00833 * i) / 20;
    hour = advanceHour(hour, target, 0.05);
    assert.equal(hour, target);
    pairDraws.length = 0;
    const bodies = lightsAt(w, hour);
    drawBodies(view, bodies, 0.1, {}, sunsTexture);
    positionScattering(fx, w, sourceLights(w, hour, 0.1));
    assert.equal(pairDraws.length, 1);
    const [sx, sy, sw] = pairDraws[0];
    const scale = sw / 192,
      cx = sx + 96 * scale,
      cy = sy + 97.5 * scale,
      lead = bodies.find((body) => body.lead);
    assert.ok(Math.abs(cx - lead.x) < 1e-6 && Math.abs(cy - lead.y) < 1e-6);
    if (prev) assert.ok(cx > prev && cx - prev < 0.04);
    prev = cx;
    for (const [k, body] of bodies.entries()) {
      assert.ok(Math.abs(fx.sources[k].x - body.x * fx.scale) < 1e-6);
      assert.ok(Math.abs(fx.sources[k].y - body.y * fx.scale) < 1e-6);
    }
  }
  assert.ok(advanceHour(23.9, 0.1, 0.025) > 23.9);
  let now = 7,
    frames = 0;
  while (now < 14 && frames < 100) {
    const next = advanceHour(now, 14, 0.033);
    assert.ok(next > now && next - now < 0.74);
    now = next;
    frames++;
  }
  assert.ok(frames > 10 && frames < 60);
  assert.equal(now, 14);
});
test('winter idle has a longer exhale and exactly one vapor plume per resting breath', () => {
  const { breathing, restBreath, restPeriod } = optics().MidrathPreview;
  const tau = Math.PI * 2;
  assert.equal(restBreath(0), 0);
  assert.ok(restBreath(tau * 0.38) > 0.9999);
  assert.equal(restBreath(tau * 0.93), 0);
  assert.ok(restBreath(tau * 0.66) > 0.38);
  let lift = 0,
    show = false,
    plumes = 0,
    rises = 0,
    visible = false,
    up = false;
  const motion = {},
    rest = {
      winter: true,
      base: { height: 1020 },
      x: 0,
      size: 1,
      bottom: 640,
      motion,
      parts: [
        {
          img: {},
          x: 252,
          y: 175,
          w: 276,
          h: 288,
          anchor: [371, 438],
          period: restPeriod,
          phase: 0,
          lift: 1.66,
          drift: -1.12,
          turn: -0.0052,
        },
      ],
    };
  const c = new Proxy(
    {
      createRadialGradient: () => ({ addColorStop: noop }),
      transform: (a, b, d, y) => {
        lift = y - 1;
      },
      drawImage: (img, x, y) => {
        if (img === motion && y >= 960) show = true;
      },
    },
    { get: (obj, k) => obj[k] || noop }
  );
  for (let i = 0; i < 60 * 20; i++) {
    show = false;
    breathing(c, rest, i / 20, 1280, 0.75);
    if (!up && lift > 0.003) rises++;
    if (!visible && show) plumes++;
    visible = show;
    up = lift > 0.003;
  }
  assert.equal(rises, 12);
  assert.equal(plumes, rises);
});
test('strong gusts traverse the winter crowns without displacing the tower or the meadow', () => {
  const { canopy, airAt, crownBend } = optics().MidrathPreview;
  const spans = [],
    samples = [],
    img = { width: 1440, height: 720 };
  const hub = { scale: 1, cx: 1008.75, cy: 315.4 };
  const c = new Proxy(
    { rect: (...args) => spans.push(args), drawImage: (...args) => samples.push(args) },
    { get: (obj, key) => obj[key] || noop }
  );
  canopy(c, img, hub, 1440, 2, airAt(2, 0));
  assert.equal(spans.length, 0);
  canopy(c, img, hub, 1440, 2, airAt(2, 1));
  assert.ok(spans.length > 4);
  assert.ok(samples.length > spans.length);
  for (const [x, y, width, height] of spans) {
    assert.ok(x + width <= 1007 || x >= 1067);
    assert.ok(y + height <= (x < 1007 ? 443 : 347));
  }
  for (const [, x, y, width, height] of samples) assert.ok(width > 0 && height > 0 && Number.isFinite(x + y));
  const swing = (power) => {
    const points = Array.from({ length: 180 }, (_, i) => crownBend(i * 0.06, 762, airAt(i * 0.06, power)));
    return Math.max(...points) - Math.min(...points);
  };
  assert.ok(swing(1) > 20 && swing(1) > 4 * swing(0.3));
});
test('winter framing keeps the login-shot anchors and fits any viewport', () => {
  const { winterFrame, shelfLip } = optics().MidrathPreview;
  const { mill, rest } = winterFrame(1280);
  const at = (x, y) => [mill.cx + (x - 1008.75) * mill.scale, mill.cy + (y - 315.4) * mill.scale];
  const [tipX, tipY] = at(1039, 269.4);
  assert.ok(Math.abs(tipX - 1089) < 10 && Math.abs(tipY - 258) < 4);
  assert.ok(Math.abs(at(1008.75, 315.4)[1] - 340) < 4);
  // The responsive layout pulls the resting figure left for a reading gutter;
  // at the 1440 x 810 login frame its knee now sits at x=408.
  assert.ok(Math.abs(rest.x + 516 * rest.size - 408) < 2);
  assert.ok(Math.abs(rest.bottom + (392 - 658) * rest.size - 392) < 2);
  assert.ok(Math.abs(shelfLip(rest, 1280, 640) - 513) < 3);
  assert.ok(Math.abs(shelfLip(rest, 1280, 1280) - 565) < 3);
  for (const width of [250, 333, 640, 848, 1024, 1280, 1720, 2100]) {
    const { mill, rest } = winterFrame(width);
    assert.ok(rest.x <= 0 && rest.x + 540 * rest.size < width);
    assert.ok(mill.cx + 52 * mill.scale < width && mill.cy > 75 * mill.scale);
    assert.ok(mill.cy + 327 * mill.scale > shelfLip(rest, width, width));
    assert.ok(shelfLip(rest, width, width) < 580);
  }
});
test('winter blades fade below the viewport and the shelf reaches the floor on tall and wide screens', () => {
  const { iceGrass, winterShelf, winterFrame } = optics().MidrathPreview;
  for (const width of [250, 333, 640, 1280, 2100]) {
    const { rest } = winterFrame(width);
    const { size } = rest;
    let root,
      sy = 1,
      seen = 0;
    const c = {
      save: noop,
      restore: noop,
      translate: (x, y) => {
        root = y;
      },
      scale: noop,
      transform: (a, b, c, d) => {
        sy = d;
      },
      drawImage: (img, sx, y, sw, sh, dx, dy, dw, dh) => {
        const fade = root + sy * size * (dy + dh * (1 - 39 / sh));
        assert.ok(fade > 720);
        seen++;
      },
    };
    for (const wind of [0, 1]) iceGrass(c, { rest, reeds: {} }, 16, wind);
    assert.ok(seen >= 2);
    let right = 0;
    c.drawImage = (img, sx, y, sw, sh, dx, dy, dw, dh) => {
      if (dy < 600) return;
      assert.ok(rest.bottom + size * (dy + dh - 658) > 720);
      right = Math.max(right, rest.x + size * (dx + dw));
    };
    winterShelf(c, { height: 1020 }, rest, width);
    assert.ok(right >= width);
  }
});
test('all 114 action frames loop on the same knee and the mill uses four captured vanes', () => {
  const { breathing, winterMill } = optics().MidrathPreview;
  const motion = {},
    sail = {},
    calls = [],
    vanes = [];
  const c = {
    save: noop,
    restore: noop,
    translate: noop,
    scale: noop,
    rotate: noop,
    transform: noop,
    beginPath: noop,
    fill: noop,
    arc: noop,
    createRadialGradient: () => ({ addColorStop: noop }),
    fillRect: noop,
    drawImage(img, ...args) {
      if (img === motion) calls.push(args);
      if (img === sail) vanes.push(args);
    },
  };
  const rest = { x: 0, bottom: 640, size: 0.94, base: { height: 1020 }, parts: [], motion, winter: true };
  for (let f = 0; f <= 114; f++) breathing(c, rest, (f + 0.01) / 10, 1280);
  assert.equal(calls.length, 115);
  assert.equal(new Set(calls.map((a) => a.slice(0, 2).join(','))).size, 114);
  assert.deepEqual(calls[0], calls.at(-1));
  for (const a of calls) {
    assert.ok(a[0] + a[2] <= 1152 && a[1] + a[3] <= 960);
    assert.deepEqual(a.slice(4), [492, 348, 48, 48]);
  }
  winterMill(c, { cx: 871, cy: 240, scale: 1, sail, haze: [155, 180, 195], air: 0.32 }, 1.3);
  assert.equal(vanes.length, 4);
});
test('reading-mode grove scale is applied to the geometry before the layer is clipped', () => {
  const ctx = optics();
  let reading = false;
  ctx.innerWidth = 390;
  ctx.document.documentElement.classList = {
    contains: (name) => reading && name === 'sf-has-landscape',
  };
  const { forest, winterFrame } = ctx.MidrathPreview;
  const w = (720 * 390) / 844;
  const L = { top: [20, 30, 40], mid: [90, 100, 110], haze: [140, 150, 160], clouds: 0.1, night: 0 };
  const img = { width: 616, height: 240 };
  const run = (frame) => {
    const calls = [];
    const c = new Proxy(
      {
        drawImage(...args) {
          calls.push(args);
        },
        createLinearGradient() {
          return { addColorStop: noop };
        },
      },
      { get: (obj, key) => obj[key] || noop }
    );
    const hub = forest(c, w, img, L, frame);
    return { call: calls[0], hub };
  };
  for (const frame of [winterFrame(w, 390), null]) {
    reading = false;
    const base = run(frame);
    reading = true;
    const scaled = run(frame);
    const S = 0.88;
    assert.ok(base.call[1] < 0, 'the narrow-screen grove starts left of the viewport');
    assert.ok(Math.abs(scaled.call[1] - (w + (base.call[1] - w) * S)) < 1e-6);
    assert.ok(Math.abs(scaled.call[2] - (720 + (base.call[2] - 720) * S)) < 1e-6);
    assert.ok(Math.abs(scaled.call[3] - base.call[3] * S) < 1e-6);
    assert.ok(Math.abs(scaled.call[4] - base.call[4] * S) < 1e-6);
    assert.ok(scaled.call[1] < 0 && scaled.call[1] + scaled.call[3] >= w);
    assert.ok(Math.abs(scaled.hub.scale - base.hub.scale * S) < 1e-6);
    assert.ok(Math.abs(scaled.hub.cx - (w + (base.hub.cx - w) * S)) < 1e-6);
    assert.ok(Math.abs(scaled.hub.cy - (720 + (base.hub.cy - 720) * S)) < 1e-6);
  }
});
test('reading-mode landscape is composited at full size without a second grove transform', () => {
  const ctx = optics();
  let reading = false;
  ctx.document.documentElement.classList = {
    contains: (name) => reading && name === 'sf-has-landscape',
  };
  const { winterLandscape } = ctx.MidrathPreview;
  const c = [];
  const layer = (name) =>
    new Proxy(
      {
        canvas: { name },
        scale: (...args) => c.push([name, 'scale', ...args]),
        translate: (...args) => c.push([name, 'translate', ...args]),
        drawImage: (...args) => c.push([name, 'drawImage', ...args]),
        createLinearGradient: () => ({ addColorStop: noop }),
        createRadialGradient: () => ({ addColorStop: noop }),
      },
      { get: (obj, key) => obj[key] || noop }
    );
  const ground = layer('ground');
  const target = layer('ctx');
  const hub = { cx: 1024, cy: 247, scale: 1.3, sail: {}, haze: [160, 176, 191], air: 0.21 };
  const cache = { forest: {}, hub, scatter: null, landLights: [], landSurface: ground };
  reading = true;
  winterLandscape(target, cache, 1280, 0.5);
  assert.ok(!c.some((call) => call[0] === 'ctx' && call[1] === 'scale'));
  assert.deepEqual(
    c.find((call) => call[0] === 'ctx' && call[1] === 'drawImage' && call[2] === ground.canvas),
    ['ctx', 'drawImage', ground.canvas, 0, 0, 1280, 720]
  );
});
test('reading-mode midground grass extends beyond the scaled right edge', () => {
  const { meadowWind, winterFrame } = optics().MidrathPreview;
  const width = 1440;
  const { rest } = winterFrame(width);
  const cache = { rest: { ...rest, winter: true }, bank: [{}, {}], flowers: {} };
  const rightmostRoot = (coverWidth) => {
    const roots = [];
    const c = new Proxy(
      {
        translate(x) {
          roots.push(x);
        },
      },
      { get: (target, key) => target[key] || noop }
    );
    meadowWind(c, width, cache, 0, 0, coverWidth);
    return Math.max(...roots);
  };
  const needed = width / 0.86;
  assert.ok(rightmostRoot(width) < needed, 'the unextended bank stops inside the scaled right edge');
  assert.ok(rightmostRoot(needed) > needed, 'reading mode extends the bank past the scaled right edge');
});
test('winter breath starts on the exhale, disperses with wind and leaves the perch clear', () => {
  const { exhale } = optics().MidrathPreview;
  const calls = [],
    c = { save: noop, restore: noop, drawImage: (...args) => calls.push(args) };
  const at = (cycle, wind) => {
    calls.length = 0;
    exhale(c, {}, cycle * Math.PI * 2, 0.94, wind);
    return calls[0];
  };
  assert.equal(at(0.32, 0), undefined);
  const still = at(0.72, 0),
    gust = at(0.72, 1);
  assert.ok(still[2] >= 960 && still[2] + still[4] <= 1152);
  assert.ok(gust[5] > still[5] && gust[7] > still[7]);
  assert.equal(at(1.2, 1), undefined);
});
test('Citizen view mounts once, pauses in the background, preserves the pause preference', async () => {
  const log = [],
    timers = new Map(),
    handlers = {},
    prefs = new Map(),
    classes = new Set();
  const on = (key, handler) => {
    handlers[key] = handler;
  };
  const requests = [];
  const calls = [],
    transforms = [],
    sunPair = [],
    skies = [];
  let now = 1;
  const canvasContext = (canvas) =>
    new Proxy(
      {
        canvas,
        transform: (...args) => {
          if (canvas.className === 'sf-landscape' || canvas.className === 'sf-landscape-rest')
            transforms.push(args);
        },
        drawImage: (img, ...args) => {
          if (canvas.className === 'sf-landscape') {
            if (!calls.length) skies.push(img);
            calls.push([img.width, img.height, ...args]);
            if (img.url && img.url.includes('Midrath-Suns.webp')) sunPair.push(args);
          }
        },
        createLinearGradient: () => ({ addColorStop: noop }),
        createRadialGradient: () => ({ addColorStop: noop }),
      },
      { get: (obj, k) => obj[k] || noop }
    );
  const node = () => ({
    setAttribute: noop,
    children: [],
    appendChild(child) {
      this.children.push(child);
      this.child = child;
    },
    addEventListener(key, handler) {
      this[key] = handler;
      on(key, handler);
    },
    getContext() {
      return canvasContext(this);
    },
  });
  const footer = node(),
    body = { prepend: (el) => log.push(el), setAttribute: noop };
  const document = {
    documentElement: {
      classList: { contains: (k) => classes.has(k), add: (k) => classes.add(k) },
      hasAttribute: () => false,
    },
    body,
    addEventListener: on,
    createElement: node,
    querySelector: (k) => (k === '.mw-body' ? body : k.startsWith('#footer-places') ? footer : log[0]),
  };
  const ctx = {
    performance: { now: () => now },
    document,
    innerWidth: 390,
    innerHeight: 844,
    devicePixelRatio: 3,
    navigator: {},
    mw: {
      hook: () => ({ add: noop }),
      config: { get: (k) => (k === 'skin' ? 'citizen' : 'view') },
      storage: prefs,
      util: { getUrl: (k) => k },
    },
    Image: class {
      width = 640;
      height = 384;
      set src(url) {
        requests.push(url);
        this.url = url;
        assert.match(url, /^Special:Redirect\/file\/Midrath-(Winter-)?\w+(?:\.small)?\.webp$/);
        this.onload();
      }
    },
    matchMedia: () => ({ addEventListener: noop, matches: false }),
    addEventListener: on,
    MutationObserver: class {
      observe() {}
    },
    Path2D: class {},
    setTimeout: (fn, ms) => {
      timers.set(fn, ms);
      return fn;
    },
    clearTimeout: (id) => timers.delete(id),
  };
  ctx.window = ctx;
  const loaded = [];
  ctx.mw.loader = {
    load: (name) => {
      loaded.push(name);
      runInNewContext(sky, ctx);
    },
  };
  runInNewContext(source, ctx);
  assert.deepEqual(loaded, ['ext.gadget.MidrathForecast']);
  ctx.mw.midrathSky.weatherAt = () => 'heavy.0';
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(log.length, 1);
  assert.ok(classes.has('sf-has-landscape'));
  assert.equal(log[0].className, 'sf-landscape');
  assert.ok(log[0].width * log[0].height <= 1440000);
  assert.equal(timers.size, 1);
  assert.equal(requests.length, 11);
  assert.equal(requests.filter((url) => url.includes('Midrath-Winter-')).length, 9);
  assert.equal(requests.filter((url) => url.includes('Midrath-Moon.webp')).length, 1);
  assert.equal(requests.filter((url) => url.includes('Midrath-Suns.webp')).length, 1);
  assert.equal(requests.filter((url) => url.includes('Midrath-Winter-Rest.small.webp')).length, 1);
  assert.equal(requests.filter((url) => url.endsWith('/Midrath-Winter-Rest.webp')).length, 0);
  assert.equal(requests.filter((url) => url.includes('Midrath-Winter-Motion.webp')).length, 1);
  for (const phase of ['Clouds2', 'Clouds3', 'Clouds4'])
    assert.equal(requests.filter((url) => url.includes('Midrath-Winter-' + phase + '.small.webp')).length, 1);
  const season = footer.children[0].child;
  assert.match(season.textContent, /跟随活动/);
  const checkDrops = (mode, wet = true) => {
    calls.length = 0;
    transforms.length = 0;
    const tick = [...timers.keys()][0];
    tick();
    const snow = calls.some(([w, h]) => w === 48 && h === 48);
    const rain = calls.some(([w, h]) => w === 18 && h === 96);
    assert.equal(snow, wet && mode === 'winter');
    assert.equal(rain, wet && mode === 'normal');
    if (rain) {
      const drops = transforms.filter((a) => a[4] === -130);
      const stems = transforms.filter((a) => a[0] === 1 && a[3] < 1 && a[4] === 0);
      // A falling streak is drawn down from its tip. Blades extend up from
      // the root. Opposite shear signs project both in the same direction.
      assert.equal(drops.length, 3);
      assert.ok(stems.length > 12);
      assert.ok(stems.every((a) => a[2] * drops[0][2] < 0));
      const breathing = transforms.filter((a) => a[0] > 1 && a[3] > 1);
      assert.equal(breathing.length, 5);
      assert.ok(new Set(breathing.map((a) => a[3])).size > 1);
    }
  };
  await season.click();
  assert.equal(prefs.get('sf-season'), 'normal');
  // Restoring visibility starts immediately at the current preset.
  document.hidden = true;
  handlers.visibilitychange();
  document.hidden = false;
  handlers.visibilitychange();
  checkDrops('normal');
  await season.click();
  assert.equal(prefs.get('sf-season'), 'winter');
  checkDrops('winter');
  ctx.mw.midrathSky.weatherAt = () => 'clear.0';
  // Force the three-body dusk overlap (both suns plus Iridis) into the test.
  ctx.mw.midrathSky.clockAt = () => ({ hour: 21 });
  document.hidden = true;
  handlers.visibilitychange();
  document.hidden = false;
  handlers.visibilitychange();
  checkDrops('winter', false);
  assert.equal(prefs.get('sf-season'), 'winter');
  await season.click();
  assert.equal(requests.length, 18);
  for (const phase of ['Clouds2', 'Clouds3', 'Clouds4'])
    assert.equal(requests.filter((url) => url.includes('Midrath-' + phase + '.small.webp')).length, 1);
  assert.equal(requests.filter((url) => url.includes('Midrath-Rest.small.webp')).length, 1);
  assert.equal(prefs.get('sf-season'), 'site');
  assert.match(season.textContent, /跟随活动/);
  // Exercise the mounted gadget, including its cache, across a three-minute
  // game time boundary. The entangled suns should move even on frames reusing land.
  const clock = ctx.mw.midrathSky;
  clock.clockAt = () => ({ hour: 9.997 + (0.00833 * now) / 1000 });
  skies.length = 0;
  sunPair.length = 0;
  document.hidden = true;
  handlers.visibilitychange();
  document.hidden = false;
  for (let i = 0; i < 14; i++) {
    calls.length = 0;
    now += 55;
    const tick = i === 0 ? handlers.visibilitychange : [...timers.keys()][0];
    tick();
  }
  assert.equal(new Set(skies).size, 2);
  assert.equal(sunPair.length, 14);
  for (let i = 1; i < sunPair.length; i++) {
    const dx = sunPair[i][0] - sunPair[i - 1][0];
    assert.ok(dx > 0 && dx < 0.01);
  }
  handlers.click();
  assert.equal(prefs.get('sf-still'), '1');
  assert.equal(footer.child.child.textContent, '恢复背景动画');
  assert.deepEqual([...timers.values()], [15000]);
  document.hidden = true;
  handlers.visibilitychange();
  assert.equal(timers.size, 0);
  document.hidden = false;
  handlers.visibilitychange();
  handlers.click();
  assert.ok([...timers.values()][0] < 100);
  runInNewContext(source, ctx);
  assert.equal(log.length, 1);
});

function textureLoader(extra = {}) {
  const ctx = {
    performance,
    document: { documentElement: { hasAttribute: () => true } },
    mw: { hook: () => ({ add: noop }) },
    ...extra,
  };
  ctx.window = ctx;
  runInNewContext(sky, ctx);
  const scene = source.replace('window.MidrathPreview = {', 'window.MidrathPreview = {load,');
  runInNewContext(scene, ctx);
  return ctx.MidrathPreview;
}

test('textures persist in Cache Storage across page views and stale caches are dropped', async () => {
  const blobs = new Map();
  const fetched = [];
  const put = [];
  const images = [];
  const revoked = [];
  const opened = [];
  const deletedCaches = [];
  const cache = {
    async match(key) {
      return blobs.has(key) ? { blob: async () => blobs.get(key) } : undefined;
    },
    async put(key, response) {
      put.push(key);
      blobs.set(key, await response.blob());
    },
    async delete(key) {
      return blobs.delete(key);
    },
  };
  const api = textureLoader({
    caches: {
      async open(name) {
        opened.push(name);
        return cache;
      },
      async keys() {
        return ['sf-midrath-textures-v0', 'other-cache', 'sf-midrath-textures-v1', 'sf-midrath-textures-v2'];
      },
      async delete(name) {
        deletedCaches.push(name);
        return true;
      },
    },
    URL: {
      createObjectURL: (blob) => 'blob:test/' + blob.name,
      revokeObjectURL: (url) => revoked.push(url),
    },
    fetch: async (url, options) => {
      fetched.push({ url, options });
      const blob = { name: url.split('/').pop() };
      return {
        ok: true,
        status: 200,
        clone() {
          return { blob: async () => blob };
        },
        blob: async () => blob,
      };
    },
    Image: class {
      set src(url) {
        this.url = url;
        images.push(url);
        this.onload();
      }
    },
  });

  const first = await api.load('Special:Redirect/file/Midrath-Rest.webp');
  assert.equal(fetched.length, 1);
  assert.equal(fetched[0].url, 'Special:Redirect/file/Midrath-Rest.webp');
  assert.equal(fetched[0].options.credentials, 'same-origin');
  assert.equal(put.length, 1);
  assert.deepEqual(opened, ['sf-midrath-textures-v3']);
  assert.deepEqual(deletedCaches, [
    'sf-midrath-textures-v0',
    'sf-midrath-textures-v1',
    'sf-midrath-textures-v2',
  ]);
  assert.equal(first.url, 'blob:test/Midrath-Rest.webp');
  assert.deepEqual(images, ['blob:test/Midrath-Rest.webp']);
  assert.deepEqual(revoked, ['blob:test/Midrath-Rest.webp']);

  const second = await api.load('Special:Redirect/file/Midrath-Rest.webp');
  assert.equal(fetched.length, 1);
  assert.equal(put.length, 1);
  assert.equal(second.url, first.url);
  assert.equal(images.length, 2);
  assert.equal(revoked.length, 2);
});

test('texture cache misses that fail to fetch still load the direct image', async () => {
  const images = [];
  const put = [];
  const api = textureLoader({
    caches: {
      async open() {
        return {
          async match() {
            return undefined;
          },
          async put(key) {
            put.push(key);
          },
          async delete() {
            return true;
          },
        };
      },
      async keys() {
        return [];
      },
      async delete() {
        return true;
      },
    },
    URL: { createObjectURL: () => 'blob:unused', revokeObjectURL: noop },
    fetch: async () => {
      throw new Error('offline');
    },
    Image: class {
      set src(url) {
        this.url = url;
        images.push(url);
        this.onload();
      }
    },
  });
  const img = await api.load('Special:Redirect/file/Midrath-Moon.webp');
  assert.equal(img.url, 'Special:Redirect/file/Midrath-Moon.webp');
  assert.deepEqual(images, ['Special:Redirect/file/Midrath-Moon.webp']);
  assert.deepEqual(put, []);
});

test('corrupted cached textures are evicted and fall back to the network image', async () => {
  const images = [];
  const deleted = [];
  const api = textureLoader({
    caches: {
      async open() {
        return {
          async match() {
            return {
              async blob() {
                throw new Error('corrupt entry');
              },
            };
          },
          async put() {},
          async delete(key) {
            deleted.push(key);
            return true;
          },
        };
      },
      async keys() {
        return [];
      },
      async delete() {
        return true;
      },
    },
    URL: {
      createObjectURL: () => 'blob:broken',
      revokeObjectURL: noop,
    },
    fetch: async () => {
      throw new Error('must not refetch a cached entry');
    },
    Image: class {
      set src(url) {
        this.url = url;
        images.push(url);
        this.onload();
      }
    },
  });
  const img = await api.load('Special:Redirect/file/Midrath-Grove.webp');
  assert.equal(img.url, 'Special:Redirect/file/Midrath-Grove.webp');
  assert.deepEqual(deleted, ['Special:Redirect/file/Midrath-Grove.webp']);
  assert.deepEqual(images, ['Special:Redirect/file/Midrath-Grove.webp']);
});
