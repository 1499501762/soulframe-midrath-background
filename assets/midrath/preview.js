(async function () {
  const el = (id) => document.getElementById(id);
  const api = window.MidrathPreview;
  const read = el('read'),
    pause = el('pause'),
    live = el('live');
  const hour = el('hour'),
    preset = el('preset');
  const article = document.querySelector('main');
  let sync = false,
    paused = false;
  const textureUrl = (name) => {
    if (!api.textures) return name.startsWith('Midrath-Winter-') ? 'winter/' + name : name;
    // The single-file export inlines the WebP masters only. Map the AVIF and
    // half-resolution URLs onto those data URLs instead of adding duplicates.
    const base = name
      .replace(/\.small(?=\.(?:webp|avif)$)/, '')
      .replace(/\.(?:webp|avif)$/, '.webp');
    return api.textures[base] || name;
  };
  const scene = await api.create(document.body, textureUrl, {
    hour: Number(hour.value) / 60,
    preset: preset.value,
  });
  el('status').hidden = true;
  const season = el('season');
  let winter = api.siteWinter;
  function showSeason() {
    season.setAttribute('aria-pressed', String(winter));
    season.querySelector('span').textContent = winter ? '冬季' : '常态';
    const labels = winter ? ['小雪', '大雪', '雷雪'] : ['阵雨', '暴雨', '雷暴'];
    labels.forEach((text, i) => {
      preset.options[i + 5].textContent = text;
    });
  }
  showSeason();
  season.onclick = async () => {
    season.disabled = true;
    try {
      await scene.winter(!winter);
      winter = !winter;
      showSeason();
      el('status').hidden = true;
    } catch {
      el('status').hidden = false;
      el('status').textContent = '另一季节的素材加载失败，当前场景已保留。';
    } finally {
      season.disabled = false;
    }
  };
  function display() {
    if (sync) {
      const state = api.current();
      hour.value = Math.floor(state.hour * 60);
      preset.value = state.preset;
    }
    const mins = Number(hour.value);
    const phase = mins < 360 || mins >= 1320 ? 2 : mins < 840 ? 0 : 1;
    el('clock').value = [Math.floor(mins / 60), mins % 60].map((v) => String(v).padStart(2, '0')).join(':');
    hour.setAttribute('aria-valuetext', el('clock').value);
    el('phase').textContent = ['黎明', '正午', '夜幕'][phase];
    el('light').textContent = ['萨菲茵放光', '莫拉升起', '伊瑞迪斯苏醒'][phase];
  }
  function control(follow) {
    sync = follow;
    live.setAttribute('aria-pressed', String(sync));
    live.textContent = sync ? '同步中' : '跟随游戏';
    scene.set(sync ? null : { hour: Number(hour.value) / 60, preset: preset.value });
    display();
  }
  hour.oninput = preset.onchange = () => control(false);
  live.onclick = () => control(!sync);
  read.onclick = () => {
    article.hidden = !article.hidden;
    document.documentElement.classList.toggle('sf-has-landscape', !article.hidden);
    read.setAttribute('aria-pressed', String(!article.hidden));
    read.querySelector('span').textContent = article.hidden ? '阅读预览' : '纯场景';
  };
  const clean = el('clean');
  const cleanTitle = clean.title;
  clean.onclick = () => {
    const hide = document.body.classList.toggle('clean');
    clean.setAttribute('aria-label', hide ? '恢复界面' : '隐藏界面');
    clean.title = hide ? '' : cleanTitle;
    clean.focus({ preventScroll: true });
  };
  document.addEventListener('keydown', (event) => {
    if (event.repeat || event.ctrlKey || event.altKey || event.metaKey || event.isComposing) return;
    if (
      event.key.toLowerCase() === 'h' ||
      (event.key === 'Escape' && document.body.classList.contains('clean'))
    )
      clean.click();
  });
  pause.onclick = () => {
    paused = !paused;
    pause.setAttribute('aria-label', (pause.title = paused ? '恢复动画' : '暂停动画'));
    pause.querySelector('path').setAttribute('d', paused ? 'M7 5L18 12L7 19Z' : 'M8 5V19M16 5V19');
    scene.pause(paused);
  };
  control(false);
  setInterval(() => {
    if (sync && !document.hidden) display();
  }, 1000);
})().catch(() => {
  document.getElementById('status').textContent =
    '场景加载失败，请确认配套脚本和对应季节的 WebP 素材都在原目录。';
});
