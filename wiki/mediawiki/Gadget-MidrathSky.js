/* global performance, setInterval */
/**
 * Midrath Sky gadget: live day/night dial and weather forecast.
 *
 * Fills every ".midrath-sky" shell emitted by Module:MidrathSky. Display data
 * (names, blurbs, effects) comes from Module:Data/Weather via the shell's
 * data-weather JSON; this file holds only the timing/prediction algorithms,
 * reconstructed from the game (clock: build 2026.08.20.11.07, weather: build
 * 2026-09-24). A game update to either may need these constants refreshed.
 *
 * Time source: the Soulframe worldstate sends no CORS headers, so the page
 * cannot read it. Its Time field is plain Unix time, so the wiki server's own
 * NTP clock (API curtimestamp) stands in, corrected by half the round trip.
 * Between syncs the clock runs off performance.now(), immune to the reader
 * changing their device clock.
 *
 * Markup contract (Module:MidrathSky; styles in CSS/10-midrath-sky.css):
 *   <div class="midrath-sky" data-count="3" data-modal="mp-modal-sky" data-weather="{json}"
 *        data-phases='[{"name":"Dawn","message":"Saphene Glows"}, ..noon, ..nightfall]'>
 *     <div class="midrath-sky-dial">
 *       <div class="midrath-sky-rotor">
 *         <span class="midrath-sky-icon" data-phase="dawn|noon|nightfall">..</span> x3
 *       </div>
 *       <div class="midrath-sky-center"> .midrath-sky-wicon, -weather, -weather-left </div>
 *     </div>
 *     .midrath-sky-phase, -clock, -heading, -effects, <ol class="midrath-sky-upcoming">
 *   </div>
 *   <div id="mp-modal-sky" class="mp-modal mp-modal--sky"> (shell: CSS/2-mp-modal.css)
 *     <li class="midrath-sky-phases-item" data-phase=".."> .. .midrath-sky-phases-when </li> x3
 *     <div class="midrath-sky-now"/> <ol class="midrath-sky-forecast"/>
 *   </div>
 *   <span|div class="midrath-now" data-weather="{json}" data-tiers="{json}" data-phases="[..]">
 *     any number of <span data-field="weather|preset|phase|hour|overcast|noise|.."/> inside
 *   </span>   (Module:MidrathSky `weather`; the field names are the keys in Now.prototype.values)
 */
(function () {
    'use strict';

    var f = Math.fround;

    // ------------------------------------------------------------
    // Shared server clock
    // ------------------------------------------------------------

    var baseTimeMs = Date.now(); // device time until the first sync lands
    var baseMonoMs = performance.now();
    var syncing = null;

    function serverNowMs() {
        return baseTimeMs + performance.now() - baseMonoMs;
    }

    function sync() {
        if (syncing) return syncing;
        var started = performance.now();
        syncing = new mw.Api().get({ action: 'query', curtimestamp: 1 }).then(function (res) {
            var t = Date.parse(res.curtimestamp);
            if (!isFinite(t)) return;
            // +500: curtimestamp has one-second resolution.
            baseTimeMs = t + 500 + (performance.now() - started) / 2;
            baseMonoMs = performance.now();
        }).always(function () {
            syncing = null;
        });
        return syncing;
    }

    // ------------------------------------------------------------
    // Midrath clock -- keep both frounds, they set long-term alignment
    // ------------------------------------------------------------

    var EPOCH = 1391990400;
    var RATE = f(0.00833); // game hours per real second
    var CYCLE = 24 / RATE; // ~2881.15 real seconds
    var SHIFT = f(CYCLE / 2);
    var PHASE_STARTS = [6, 14, 22]; // Dawn, Noon, Nightfall: 8 game hours each

    function clockAt(unixSeconds) {
        var turns = (unixSeconds - EPOCH + SHIFT) / CYCLE;
        var hour = (turns - Math.floor(turns)) * 24;
        var phase = hour >= 22 || hour < 6 ? 2 : hour >= 14 ? 1 : 0;
        var intoPhase = (hour - PHASE_STARTS[phase] + 24) % 24;
        return { turns: turns, hour: hour, phase: phase, remaining: (8 - intoPhase) / RATE };
    }

    // ------------------------------------------------------------
    // Midrath weather -- native DynamicSky chooser, build 2026-09-24.
    // Not a generic simplex: hash & 63, the nonpositive truncation rule and
    // float32 rounding are all deliberate. Keep fround/imul/order intact.
    // ------------------------------------------------------------

    var CYCLE_SECONDS = 2678400;
    var ANGLE_PER_SECOND = 2.345872650530013e-6;
    var NOISE_RADIUS = f(118.41128);
    var KEY_BUCKETS_PER_SECOND = 8.417508417508418e-5;
    var TIER_NAMES = ['clear', 'light', 'moderate', 'heavy'];
    var KEY_COUNTS = [1, 2, 3, 2]; // presets per tier, must match Module:Data/Weather
    var TIER_CUTS = [0, 0.25, 0.5, 0.75, 1]; // noise range per tier; mirrors weatherAt below
    var MAX_TIME = 4102444800;
    var PERM = [
        151, 160, 137, 91, 90, 15, 131, 13, 201, 95, 96, 53, 194, 233, 7, 225,
        140, 36, 103, 30, 69, 142, 8, 99, 37, 240, 21, 10, 23, 190, 6, 148,
        247, 120, 234, 75, 0, 26, 197, 62, 94, 252, 219, 203, 117, 35, 11, 32,
        57, 177, 33, 88, 237, 149, 56, 87, 174, 20, 125, 136, 171, 168, 68, 175,
        74, 165, 71, 134, 139, 48, 27, 166, 77, 146, 158, 231, 83, 111, 229, 122,
        60, 211, 133, 230, 220, 105, 92, 41, 55, 46, 245, 40, 244, 102, 143, 54,
        65, 25, 63, 161, 1, 216, 80, 73, 209, 76, 132, 187, 208, 89, 18, 169,
        200, 196, 135, 130, 116, 188, 159, 86, 164, 100, 109, 198, 173, 186, 3, 64,
        52, 217, 226, 250, 124, 123, 5, 202, 38, 147, 118, 126, 255, 82, 85, 212,
        207, 206, 59, 227, 47, 16, 58, 17, 182, 189, 28, 42, 223, 183, 170, 213,
        119, 248, 152, 2, 44, 154, 163, 70, 221, 153, 101, 155, 167, 43, 172, 9,
        129, 22, 39, 253, 19, 98, 108, 110, 79, 113, 224, 232, 178, 185, 112, 104,
        218, 246, 97, 228, 251, 34, 242, 193, 238, 210, 144, 12, 191, 179, 162, 241,
        81, 51, 145, 235, 249, 14, 239, 107, 49, 192, 214, 31, 181, 199, 106, 157,
        184, 84, 204, 176, 115, 121, 50, 45, 127, 4, 150, 254, 138, 236, 205, 93,
        222, 114, 67, 29, 24, 72, 243, 141, 128, 195, 78, 66, 215, 61, 156, 180
    ];

    function perm(i) {
        return PERM[i & 255];
    }

    function gradient(hash, u, v) {
        var h = hash & 63;
        if (h >= 4) {
            var tmp = u; u = v; v = tmp;
        }
        if (h & 1) u = -u;
        v = h & 2 ? f(v * -2) : f(v + v);
        return f(v + u);
    }

    function corner(x, y, hash) {
        var t = f(f(0.5 - f(x * x)) - f(y * y));
        if (t < 0) return 0;
        t = f(t * t);
        return f(gradient(hash, x, y) * f(t * t));
    }

    // The client's nonpositive truncation rule, not Math.floor.
    function nativeFloor(v) {
        return Math.trunc(v) - (v <= 0 ? 1 : 0);
    }

    function simplex(x, y) {
        var F2 = f(0.36602539), G2 = f(0.21132487), G2X2_MINUS_1 = f(0.57735026);
        var s = f(f(x + y) * F2);
        var i = nativeFloor(f(s + x)), j = nativeFloor(f(s + y));
        var t = f(f(i + j) * G2);
        var x0 = f(x - f(i - t)), y0 = f(y - f(j - t));
        var i1 = x0 > y0 ? 1 : 0, j1 = 1 - i1;
        var ii = i & 255, jj = j & 255;
        var n0 = corner(x0, y0, perm(ii + perm(jj)));
        var n1 = corner(f(f(x0 - i1) + G2), f(f(y0 - j1) + G2), perm(ii + i1 + perm(jj + j1)));
        var n2 = corner(f(x0 - G2X2_MINUS_1), f(y0 - G2X2_MINUS_1), perm(ii + 1 + perm(jj + 1)));
        return f(f(f(n1 + n0) + n2) * f(45.230652));
    }

    // The 0..1 noise value whose position against TIER_CUTS picks the tier.
    function noiseValue(unixSeconds) {
        if (!isFinite(unixSeconds) || unixSeconds < 0 || unixSeconds > MAX_TIME) {
            throw new RangeError('Invalid weather time');
        }
        var angle = (unixSeconds % CYCLE_SECONDS) * ANGLE_PER_SECOND;
        var noise = simplex(f(f(Math.cos(angle)) * NOISE_RADIUS), f(f(Math.sin(angle)) * NOISE_RADIUS));
        return f(Math.pow(f(f(noise + 1) * 0.5), 1.25));
    }

    // Native preset id ("heavy.1") active at a Unix second.
    function weatherAt(unixSeconds) {
        var v = noiseValue(unixSeconds);
        var tier = v < 0.25 ? 1 : v < 0.5 ? 2 : v < 0.75 ? 3 : 4;
        var h = (Math.trunc(unixSeconds * KEY_BUCKETS_PER_SECOND) >>> 0) ^ Math.imul(tier, 0x9e3779b1);
        h = Math.imul((h >>> 16) ^ h, 0x045d9f3b);
        h = ((h >>> 16) ^ h) >>> 0;
        return TIER_NAMES[tier - 1] + '.' + h % KEY_COUNTS[tier - 1];
    }

    // Current period plus `count` upcoming ones, as {id, start, end} in Unix ms.
    // Sampled every second: coarser steps can miss brief threshold crossings.
    function forecast(timeMs, count) {
        var second = Math.floor(timeMs / 1000);
        var id = weatherAt(second);
        var lower = Math.max(0, second - 86400), upper = Math.min(MAX_TIME, second + 86400);
        var start = second;
        while (start > lower && weatherAt(start - 1) === id) start--;
        if (start === lower) throw new Error('Weather start outside forecast horizon');
        var periods = [];
        for (var at = second + 1; at <= upper; at++) {
            var next = weatherAt(at);
            if (next === id) continue;
            periods.push({ id: id, start: start * 1000, end: at * 1000 });
            if (periods.length === count + 1) return periods;
            start = at;
            id = next;
        }
        throw new Error('Weather changes outside forecast horizon');
    }

    // ------------------------------------------------------------
    // Rendering
    // ------------------------------------------------------------

    // Lucide icons (https://lucide.dev, ISC licence), v0.544.0, baked in so
    // nothing loads from off-site. Module:Data/Weather picks one per preset.
    var ICONS = {
        sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/>',
        wind: '<path d="M12.8 19.6A2 2 0 1 0 14 16H2"/><path d="M17.5 8a2.5 2.5 0 1 1 2 4H2"/><path d="M9.8 4.4A2 2 0 1 1 11 8H2"/>',
        'cloud-sun': '<path d="M12 2v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="M20 12h2"/><path d="m19.07 4.93-1.41 1.41"/><path d="M15.947 12.65a4 4 0 0 0-5.925-4.128"/><path d="M13 22H7a5 5 0 1 1 4.9-6H13a3 3 0 0 1 0 6Z"/>',
        cloudy: '<path d="M17.5 21H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"/><path d="M22 10a3 3 0 0 0-3-3h-2.207a5.502 5.502 0 0 0-10.702.5"/>',
        'cloud-sun-rain': '<path d="M12 2v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="M20 12h2"/><path d="m19.07 4.93-1.41 1.41"/><path d="M15.947 12.65a4 4 0 0 0-5.925-4.128"/><path d="M3 20a5 5 0 1 1 8.9-4H13a3 3 0 0 1 2 5.24"/><path d="M11 20v2"/><path d="M7 19v2"/>',
        'cloud-rain-wind': '<path d="M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242"/><path d="m9.2 22 3-7"/><path d="m9 13-3 7"/><path d="m17 13-3 7"/>',
        'cloud-lightning': '<path d="M6 16.326A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 .5 8.973"/><path d="m13 12-3 5h4l-3 5"/>'
    };

    var SVG_NS = 'http://www.w3.org/2000/svg';
    var MODAL_PERIODS = 6;
    var localTime = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' });

    function countdown(seconds) {
        var total = Math.max(0, Math.ceil(seconds));
        var h = Math.floor(total / 3600), m = Math.floor(total % 3600 / 60), s = total % 60;
        var ms = (h && m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
        return h ? h + ':' + ms : ms;
    }

    // In-game hour (0-24) as HH:MM.
    function gameTime(hour) {
        var h = Math.floor(hour), m = Math.floor((hour - h) * 60);
        return (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m;
    }

    function el(tag, cls, text) {
        var node = document.createElement(tag);
        if (cls) node.className = cls;
        if (text) node.textContent = text;
        return node;
    }

    // Constant markup from ICONS above, never page content.
    function weatherIcon(type, cls) {
        var span = el('span', cls);
        span.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" ' +
            'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
            (ICONS[type.icon] || ICONS.cloudy) + '</svg>';
        return span;
    }

    function drawDial(rotor) {
        var svg = document.createElementNS(SVG_NS, 'svg');
        svg.setAttribute('viewBox', '0 0 100 100');
        svg.setAttribute('class', 'midrath-sky-lines');
        svg.setAttribute('aria-hidden', 'true');
        var ring = document.createElementNS(SVG_NS, 'circle');
        ring.setAttribute('cx', 50);
        ring.setAttribute('cy', 50);
        ring.setAttribute('r', 49);
        var tri = document.createElementNS(SVG_NS, 'polygon');
        tri.setAttribute('points', '50,1 92.44,74.5 7.56,74.5'); // inscribed in r=49
        svg.appendChild(ring);
        svg.appendChild(tri);
        rotor.insertBefore(svg, rotor.firstChild);
    }

    function stripTags(h) {
        return String(h == null ? '' : h).replace(/<[^>]*>/g, '');
    }

    // 效果名也走 术语链接（服务端给出的 nameHtml），这样中文随对照表更新、且可点击。
    function effectText(effects, when, asHtml) {
        return effects.filter(function (e) {
            return e.when === when;
        }).map(function (e) {
            var label = asHtml && e.nameHtml ? e.nameHtml : escText(asHtml ? stripTags(e.nameHtml || e.name) : e.name);
            if (e.chance) label += '（' + Math.round(e.chance * 100) + '% 概率）';
            return label;
        }).join('、');
    }

    function escText(t) {
        return String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    }

    function effectsLine(type, asHtml) {
        var during = effectText(type.effects, 'during', asHtml), after = effectText(type.effects, 'after', asHtml);
        return (during ? '现在：' + during : '') + (during && after ? ' · ' : '') + (after ? '之后：' + after : '');
    }

    function Widget(root) {
        this.root = root;
        this.modal = document.getElementById(root.getAttribute('data-modal') || '');
        this.types = JSON.parse(root.getAttribute('data-weather') || '{}');
        this.phases = JSON.parse(root.getAttribute('data-phases') || '[]');
        this.count = Math.min(12, Math.max(1, parseInt(root.getAttribute('data-count'), 10) || 3));
        this.rotor = root.querySelector('.midrath-sky-rotor');
        this.icons = root.querySelectorAll('.midrath-sky-icon');
        this.el = {};
        ['wicon', 'weather', 'weather-left', 'phase', 'clock', 'effects', 'upcoming'].forEach(function (k) {
            this.el[k] = root.querySelector('.midrath-sky-' + k);
        }, this);
        this.phase = null;
        this.periods = null;
        this.baseTurns = null;
        // Live countdowns, {node, until (Unix ms), prefix}; rebuilt on each change.
        this.phaseTimers = [];
        this.weatherTimers = [];
        drawDial(this.rotor);
    }

    Widget.prototype.type = function (id) {
        return this.types[id] || { name: id, effects: [] };
    };

    Widget.prototype.timer = function (list, node, until, prefix) {
        list.push({ node: node, until: until, prefix: prefix || '' });
        return node;
    };

    Widget.prototype.render = function (nowMs) {
        var clock = clockAt(nowMs / 1000);

        // Dawn's vertex sits at the top at 06:00, Noon's at 14:00,
        // Nightfall's at 22:00. The angle is kept relative to the first render so
        // it grows without wrapping and the CSS transition never spins back.
        if (this.baseTurns === null) this.baseTurns = Math.floor(clock.turns);
        var deg = 90 - (clock.turns - this.baseTurns) * 360;
        this.rotor.style.transform = 'rotate(' + deg + 'deg)';
        for (var i = 0; i < this.icons.length; i++) {
            this.icons[i].style.transform = 'translate(-50%, -50%) rotate(' + -deg + 'deg)';
            this.icons[i].classList.toggle('is-active', i === clock.phase);
        }
        if (this.phase !== clock.phase) {
            this.phase = clock.phase;
            this.fillPhase(clock, nowMs);
        }
        this.renderWeather(nowMs);

        this.phaseTimers.concat(this.weatherTimers).forEach(function (t) {
            t.node.textContent = t.prefix + countdown((t.until - nowMs) / 1000);
        });
        this.el.clock.textContent = gameTime(clock.hour) + ' · ' + this.el.clock.textContent;
    };

    Widget.prototype.fillPhase = function (clock, nowMs) {
        var cur = this.phases[clock.phase] || {}, next = this.phases[(clock.phase + 1) % 3] || {};
        var endMs = nowMs + clock.remaining * 1000;
        this.phaseTimers = [];

        this.el.phase.textContent = '';
        var phaseName = el('b', '');
        if (cur.nameHtml) phaseName.innerHTML = cur.nameHtml;
        else phaseName.textContent = cur.name;
        this.el.phase.appendChild(phaseName);
        this.el.phase.appendChild(document.createTextNode(' · '));
        this.el.phase.appendChild(el('i', '', cur.message));
        this.timer(this.phaseTimers, this.el.clock, endMs, (next.message || next.name) + ' 剩余 ');

        if (!this.modal) return;
        var items = this.modal.querySelectorAll('.midrath-sky-phases-item');
        for (var i = 0; i < items.length; i++) {
            var ahead = (i - clock.phase + 3) % 3; // 0 = now, 1 = next, 2 = after that
            var when = items[i].querySelector('.midrath-sky-phases-when');
            items[i].classList.toggle('is-active', ahead === 0);
            if (ahead === 0) {
                this.timer(this.phaseTimers, when, endMs, '现在 · 剩余 ');
            } else {
                var startMs = endMs + (ahead - 1) * CYCLE / 3 * 1000;
                this.timer(this.phaseTimers, when, startMs, localTime.format(new Date(startMs)) + ' · 剩余 ');
            }
        }
    };

    Widget.prototype.renderWeather = function (nowMs) {
        var p = this.periods;
        if (p && nowMs >= p[0].start && nowMs < p[0].end) return;
        try {
            // Rescan only on a transition or clock correction.
            this.periods = forecast(nowMs, Math.max(this.count, MODAL_PERIODS));
        } catch (e) {
            this.periods = null;
            this.weatherTimers = [];
            this.root.classList.add('is-unavailable');
            this.el.weather.textContent = '天气数据不可用';
            return;
        }
        this.root.classList.remove('is-unavailable');
        this.fillWeather(this.periods);
    };

    Widget.prototype.fillWeather = function (p) {
        var cur = this.type(p[0].id);
        this.weatherTimers = [];
        this.root.setAttribute('data-current', p[0].id);

        // Card
        var icon = weatherIcon(cur, 'midrath-sky-wicon');
        this.el.wicon.parentNode.replaceChild(icon, this.el.wicon);
        this.el.wicon = icon;
        // 名字优先用服务端给的 术语链接 HTML（可点击、随对照表更新）；没有就退回纯文本
        if (cur.nameHtml) this.el.weather.innerHTML = cur.nameHtml;
        else this.el.weather.textContent = cur.name;
        this.timer(this.weatherTimers, this.el['weather-left'], p[0].end, '剩余 ');
        // 有术语链接时用 HTML，否则退回纯文本；title 始终是纯文本
        this.el.effects.innerHTML = effectsLine(cur, true);
        this.el.effects.title = stripTags(effectsLine(cur, false));
        var list = this.el.upcoming;
        list.textContent = '';
        for (var i = 1; i <= this.count; i++) {
            var t = this.type(p[i].id);
            var li = list.appendChild(el('li'));
            li.setAttribute('data-type', p[i].id);
            li.appendChild(weatherIcon(t, 'midrath-sky-upcoming-icon'));
            var upName = el('span', 'midrath-sky-upcoming-name');
            if (t.nameHtml) upName.innerHTML = t.nameHtml; else upName.textContent = t.name;
            li.appendChild(upName);
            li.appendChild(this.timer(this.weatherTimers, el('span', 'midrath-sky-upcoming-in'), p[i].start, '剩余 '));
        }

        if (this.modal) this.fillModal(p);
    };

    Widget.prototype.fillModal = function (p) {
        var cur = this.type(p[0].id);
        var now = this.modal.querySelector('.midrath-sky-now');
        now.textContent = '';
        now.appendChild(weatherIcon(cur, 'midrath-sky-now-icon'));
        var body = now.appendChild(el('div', 'midrath-sky-now-body'));
        var nowName = el('div', 'midrath-sky-now-name');
        if (cur.nameHtml) nowName.innerHTML = cur.nameHtml; else nowName.textContent = cur.name;
        body.appendChild(nowName);
        body.appendChild(el('div', 'midrath-sky-now-epithet', cur.epithet));
        body.appendChild(this.timer(this.weatherTimers, el('div', 'midrath-sky-now-when'), p[0].end,
            '持续到 ' + localTime.format(new Date(p[0].end)) + ' · 剩余 '));
        body.appendChild(el('p', 'midrath-sky-now-blurb', cur.blurb));
        if (cur.effects.length) {
            var ul = body.appendChild(el('ul', 'midrath-sky-now-effects'));
            cur.effects.forEach(function (e) {
                var li = ul.appendChild(el('li'));
                var prefix = (e.when === 'after' ? '结束后：' : '期间：');
                var payload = (e.nameHtml || escText(e.name)) +
                    (e.chance ? '（' + Math.round(e.chance * 100) + '% 概率）' : '');
                li.innerHTML = prefix + payload;
                if (e.note) li.appendChild(el('span', 'midrath-sky-now-note', e.note));
            });
        }

        var list = this.modal.querySelector('.midrath-sky-forecast');
        list.textContent = '';
        for (var i = 1; i < p.length; i++) {
            var t = this.type(p[i].id);
            var li = list.appendChild(el('li', 'midrath-sky-forecast-item'));
            li.setAttribute('data-type', p[i].id);
            li.appendChild(weatherIcon(t, 'midrath-sky-forecast-icon'));
            var b = li.appendChild(el('span', 'midrath-sky-forecast-body'));
            var fcName = el('span', 'midrath-sky-forecast-name');
            if (t.nameHtml) fcName.innerHTML = t.nameHtml; else fcName.textContent = t.name;
            b.appendChild(fcName);
            if (t.epithet) b.appendChild(el('span', 'midrath-sky-forecast-epithet', '· ' + t.epithet));
            var extra = effectsLine(t, true);
            if (extra) {
                var extraEl = el('span', 'midrath-sky-forecast-effects');
                extraEl.innerHTML = extra;
                b.appendChild(extraEl);
            }
            var w = li.appendChild(el('span', 'midrath-sky-forecast-when'));
            w.appendChild(el('span', 'midrath-sky-forecast-at', localTime.format(new Date(p[i].start)) +
                ' · ' + Math.round((p[i].end - p[i].start) / 60000) + ' 分'));
            w.appendChild(this.timer(this.weatherTimers, el('span', 'midrath-sky-forecast-in'), p[i].start, '剩余 '));
        }
    };

    // ------------------------------------------------------------
    // Live values for {{#invoke:MidrathSky|weather}} placeholders
    // ------------------------------------------------------------

    // Current + next weather period, shared by every placeholder on the page.
    var shared = { periods: null };

    function periodsAt(nowMs) {
        var p = shared.periods;
        if (!p || nowMs < p[0].start || nowMs >= p[0].end) p = shared.periods = forecast(nowMs, 1);
        return p;
    }

    function percent(x) {
        return typeof x === 'number' ? Math.round(x * 100) + '%' : '—';
    }

    // ".midrath-now": any element with [data-field] children, whose text is
    // set every second. The same values also land on the root as data-*
    // attributes, so other scripts and CSS can react to them.
    function Now(root) {
        this.root = root;
        this.types = JSON.parse(root.getAttribute('data-weather') || '{}');
        this.tiers = JSON.parse(root.getAttribute('data-tiers') || '{}');
        this.phases = JSON.parse(root.getAttribute('data-phases') || '[]');
        this.fields = root.querySelectorAll('[data-field]');
    }

    Now.prototype.values = function (nowMs) {
        var sec = nowMs / 1000, clock = clockAt(sec);
        var phase = this.phases[clock.phase] || {}, next = this.phases[(clock.phase + 1) % 3] || {};
        var vals = {
            phase: phase.name, 'phase-message': phase.message, hour: gameTime(clock.hour),
            'phase-ends': countdown(clock.remaining), 'next-phase': next.name, 'next-phase-message': next.message
        };
        var attrs = { phase: ['dawn', 'noon', 'nightfall'][clock.phase] };
        try {
            var p = periodsAt(nowMs), id = p[0].id, tierKey = id.split('.')[0];
            var cur = this.types[id] || { name: id }, key = cur.preset || {}, effects = cur.effects || [];
            var rainbow = 0;
            effects.forEach(function (e) {
                if (e.id === 'rainbow') rainbow = e.chance;
            });
            var active = ['overcast', 'wind', 'rain', 'lightning'].filter(function (k) {
                return key[k];
            });
            var cut = TIER_NAMES.indexOf(tierKey);
            var upcoming = this.types[p[1].id] || { name: p[1].id };
            Object.assign(vals, {
                weather: cur.name, preset: id, tier: (this.tiers[tierKey] || {}).name || tierKey,
                epithet: cur.epithet, blurb: cur.blurb, effects: stripTags(effectsLine({ effects: effects }, false)),
                overcast: percent(key.overcast), wind: percent(key.wind), rain: percent(key.rain),
                lightning: percent(key.lightning), rainbow: percent(rainbow),
                conditions: active.join(', ') || 'clear',
                noise: noiseValue(Math.floor(sec)).toFixed(3),
                'tier-range': cut < 0 ? '' : TIER_CUTS[cut].toFixed(2) + '–' + TIER_CUTS[cut + 1].toFixed(2),
                'ends-in': countdown((p[0].end - nowMs) / 1000), 'ends-at': localTime.format(new Date(p[0].end)),
                'next-weather': upcoming.name, 'next-in': countdown((p[1].start - nowMs) / 1000)
            });
            Object.assign(attrs, {
                preset: id, tier: tierKey, overcast: key.overcast, wind: key.wind,
                rain: key.rain, lightning: key.lightning, rainbow: rainbow,
                conditions: active.join(' ') || 'clear'
            });
        } catch (e) {
            vals.weather = '不可用';
        }
        return { vals: vals, attrs: attrs };
    };

    Now.prototype.render = function (nowMs) {
        var out = this.values(nowMs);
        for (var i = 0; i < this.fields.length; i++) {
            var v = out.vals[this.fields[i].getAttribute('data-field')];
            this.fields[i].textContent = v === undefined || v === null || v === '' ? '—' : v;
        }
        for (var k in out.attrs) {
            if (this.root.getAttribute('data-' + k) !== String(out.attrs[k])) {
                this.root.setAttribute('data-' + k, out.attrs[k]);
            }
        }
    };

    // ------------------------------------------------------------
    // Wiring: one clock, one ticker, every widget on the page
    // ------------------------------------------------------------

    var widgets = [];
    var timer = null;

    function tick() {
        var now = serverNowMs(); // one sample shared by every widget
        widgets.forEach(function (w) {
            w.render(now);
        });
    }

    // A sync can move the clock by minutes (device -> server time), so drop
    // the cached phase/forecast whose countdowns were anchored to the old one.
    function resync() {
        return sync().then(function () {
            shared.periods = null;
            widgets.forEach(function (w) {
                w.phase = null;
                w.periods = null;
            });
            tick();
        });
    }

    mw.hook('wikipage.content').add(function ($content) {
        $content.find('.midrath-sky, .midrath-now').each(function () {
            if (this.getAttribute('data-ready')) return;
            this.setAttribute('data-ready', '1');
            widgets.push(this.classList.contains('midrath-sky') ? new Widget(this) : new Now(this));
        });
        if (!widgets.length || timer) return;
        tick();
        resync();
        timer = setInterval(tick, 1000);
        setInterval(resync, 3600 * 1000);
        document.addEventListener('visibilitychange', function () {
            if (!document.hidden) resync();
        });
    });

    // Console access for debugging and checking predictions.
    mw.midrathSky = { serverNowMs: serverNowMs, clockAt: clockAt, weatherAt: weatherAt, forecast: forecast };
}());