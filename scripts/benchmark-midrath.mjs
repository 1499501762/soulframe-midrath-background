// Local-only benchmark. Instrument the served copy to leave the wiki gadget untouched.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const root = resolve(import.meta.dirname, '..');
function instrument(source) {
  const call = 'render(dt, still, now, reset);';
  const bake = 'cache = bake(w, hour, L, key);';
  if (!source.includes(call) || !source.includes(bake)) throw new Error('Update benchmark hooks');
  return source
    .replace(
      call,
      `
    const started=performance.now();
    window.baked=0;
    ${call}
    window.recordFrame(started,performance.now()-started,window.baked);
    if(window.baked)window.measureFootprint([canvas,cache,flake,brushes,near,far,moonTexture,subject,tree,flowers,clouds,ice,action]);
 `
    )
    .replace(bake, `const baking=performance.now();${bake}window.baked=performance.now()-baking;`);
}
async function benchmark() {
  const status = document.querySelector('output'),
    log = document.querySelector('tbody');
  const now = () => performance.now(),
    wait = (ms) => new Promise((done) => setTimeout(done, ms));
  let samples = [],
    ticks = [],
    tasks = [],
    mib = 0,
    active = false;
  const stage = document.querySelector('main');
  let invalid = false;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) invalid = true;
  });
  window.addEventListener('resize', () => {
    invalid = true;
  });
  const watch = (t) => {
    if (active) ticks.push(t);
    requestAnimationFrame(watch);
  };
  requestAnimationFrame(watch);
  if (PerformanceObserver.supportedEntryTypes.includes('longtask'))
    new PerformanceObserver((batch) => {
      if (active) tasks.push(...batch.getEntries());
    }).observe({ type: 'longtask' });
  window.recordFrame = (at, ms, bake) => {
    if (active) samples.push({ at, ms, bake });
  };
  window.measureFootprint = (items) => {
    const seen = new Set();
    let pixels = 0;
    function visit(o) {
      if (!o || typeof o !== 'object' || seen.has(o)) return;
      seen.add(o);
      if (o instanceof HTMLCanvasElement || o instanceof HTMLImageElement) pixels += o.width * o.height;
      else if (o instanceof CanvasRenderingContext2D) visit(o.canvas);
      else if (Array.isArray(o) || Object.getPrototypeOf(o) === Object.prototype)
        Object.values(o).forEach(visit);
    }
    visit(items);
    mib = (pixels * 4) / 1048576;
  };
  const sum = (a) => a.reduce((t, n) => t + n, 0);
  const quantile = (a, p) => (a.length ? a.slice().sort((a, b) => a - b)[Math.ceil(a.length * p) - 1] : 0);
  const fps = (t) => (t.length > 1 ? ((t.length - 1) * 1000) / (t.at(-1) - t[0]) : 0);
  let preset = 'light.1',
    origin = 0;
  window.mw = {
    midrathSky: {
      serverNowMs: now,
      weatherAt: () => preset,
      clockAt: () => ({ hour: 14.61 + ((now() - origin) * 0.00833) / 1000 }),
    },
  };
  async function trial(label, ms) {
    status.textContent = label + ' 测量中';
    samples = [];
    ticks = [];
    tasks = [];
    const start = now();
    active = true;
    await wait(ms);
    active = false;
    const elapsed = now() - start;
    const draw = samples.filter((s) => !s.bake).map((s) => s.ms);
    const bakes = samples.filter((s) => s.bake).map((s) => s.bake);
    const delays = ticks.slice(1).map((t, i) => t - ticks[i]);
    const values = [
      fps(samples.map((s) => s.at)),
      fps(ticks),
      quantile(draw, 0.5),
      quantile(draw, 0.95),
      (sum(samples.map((s) => s.ms)) * 100) / elapsed,
      bakes.length,
      Math.max(0, ...bakes),
      Math.max(0, ...delays),
      tasks.length,
      mib,
    ];
    const row = log.insertRow();
    for (const v of [label, ...values])
      row.insertCell().textContent = typeof v === 'string' ? v : v.toFixed(2);
  }
  await wait(450);
  if (document.hidden) throw new Error('请前台打开并刷新');
  invalid = false;
  await trial('无背景', 2200);
  const launch = now();
  const scene = await MidrathPreview.create(stage, (name) => '/' + name, { hour: 14.61, preset });
  const ready = now() - launch;
  const canvas = stage.querySelector('canvas');
  document.querySelector('small').textContent =
    innerWidth +
    '×' +
    innerHeight +
    ' / Canvas ' +
    canvas.width +
    '×' +
    canvas.height +
    ' / 初次绘制提交 ' +
    ready.toFixed(1) +
    ' ms';
  scene.pause(true);
  await trial('暂停', 2100);
  for (const [id, label] of [
    ['clear.0', '晴空'],
    ['light.1', '薄云双日'],
    ['moderate.0', '烈风'],
    ['moderate.2', '小雪'],
    ['heavy.1', '雷雪'],
  ]) {
    preset = id;
    origin = now();
    scene.set(null);
    scene.pause(false);
    await wait(660);
    await trial(label, 6800);
    scene.pause(true);
  }
  scene.destroy();
  status.textContent = invalid ? '窗口有变化，请刷新重测' : '已完成';
}
const page = `<!doctype html><html lang="zh" data-midrath-preview><meta charset="utf-8"><title>密德拉 · 冬季背景性能测试</title>
<style>body{margin:0;background:#122130;color:#eee;font:14px/1.6 system-ui}main,canvas{position:fixed;inset:0;width:100%;height:100%}section{position:relative;padding:24px;background:#101820de;margin:5vh auto;max-width:1100px;overflow:auto}table{border-collapse:collapse;white-space:nowrap;width:100%;text-align:right;font-variant-numeric:tabular-nums}td,th{padding:6px 8px;border-bottom:1px solid #456}td:first-child,th:first-child{text-align:left}output{color:#ebce95;margin-right:16px}small{font-size:14px}</style>
<main></main><section><h2>冬季背景性能测试</h2><output>准备中</output><small></small>
<table><thead><tr><th>场景</th><th>背景 FPS</th><th>页面 rAF/s</th><th>常规 P50</th><th>常规 P95</th><th>绘制占时 %</th><th>重算次数</th><th>重算峰值</th><th>页面最长间隔</th><th>长任务</th><th>贴图 MiB</th></tr></thead><tbody></tbody></table>
<p>耗时单位为毫秒。绘制占时包含光照重算和浏览器同步等待。贴图按存活的画布和图片每像素 4 字节估算，未计临时副本、脚本和显存开销。测试期间保持窗口前台，刷新可重测。</p></section>
<script src="/scene.js"></script><script>(${benchmark.toString()})().catch(e=>document.querySelector('output').textContent=e.message)</script></html>`;
const server = createServer(async (req, res) => {
  try {
    const p = req.url;
    res.setHeader('Cache-Control', 'no-store');
    if (p === '/') return res.writeHead(200, { 'Content-Type': 'text/html;charset=utf-8' }).end(page);
    if (p === '/scene.js') {
      const script = instrument(
        await readFile(resolve(root, 'wiki/mediawiki/Gadget-MidrathScene.js'), 'utf8')
      );
      return res.writeHead(200, { 'Content-Type': 'text/javascript;charset=utf-8' }).end(script);
    }
    if (/^\/Midrath-Winter-[A-Za-z0-9]+(?:\.small)?\.(?:webp|avif)$/.test(p)) {
      const bytes = await readFile(resolve(root, 'assets/midrath/winter', p.slice(1)));
      return res.writeHead(200, { 'Content-Type': p.endsWith('.avif') ? 'image/avif' : 'image/webp' }).end(bytes);
    }
    if (/^\/Midrath-[A-Za-z0-9]+(?:\.small)?\.(?:webp|avif)$/.test(p)) {
      const bytes = await readFile(resolve(root, 'assets/midrath', p.slice(1)));
      return res.writeHead(200, { 'Content-Type': p.endsWith('.avif') ? 'image/avif' : 'image/webp' }).end(bytes);
    }
    res.writeHead(404).end();
  } catch (err) {
    console.error(err);
    res.writeHead(500).end();
  }
});
server.listen(41244, '127.0.0.1', () => console.log('http://127.0.0.1:41244/'));
setTimeout(() => server.close(), 900000).unref();
