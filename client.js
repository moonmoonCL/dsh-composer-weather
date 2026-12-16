/*
 * dsh-composer-weather — restrained ambient weather above the composer.
 *
 * Client-only DSH plugin. Two weathers are available: snow (default) and
 * fine rain. The effect lives in a 160px band above the composer card. It
 * never reads the draft, never handles pointer or keyboard input, never
 * changes host styles, and never talks to the network.
 */
window.__ModuleLoader__.load({
  id: 'dsh-composer-weather',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    // react-dom is part of the DSH browser shared-module table. Keep the
    // import optional so an unusual host without it still gets the session
    // overlay rather than failing the whole plugin.
    let createPortal = null;
    try {
      const ReactDOM = require('react-dom');
      if (ReactDOM && typeof ReactDOM.createPortal === 'function') createPortal = ReactDOM.createPortal;
    } catch {
      createPortal = null;
    }

    const PACKAGE = 'dsh-composer-weather';
    const NS = 'composer-weather';
    const STORAGE_KEY = 'dsh.composerWeather.v1';
    const DEFAULT_WEATHER = 'snow';
    const BAND = 160;
    const RIDGE_STEP = 2;
    const MAX_RIDGE = 4.6;
    const TAU = Math.PI * 2;

    /* ------------------------------------------------------------------ *
     * Bilingual runtime copy (configuration card)
     * ------------------------------------------------------------------ */

    const STRINGS = {
      en: {
        title: 'Weather',
        hint: 'Choose the weather above the composer. It is ambient animation only: it never reads your draft, never handles clicks or keys, and never restyles the composer.',
        snow: 'Snow',
        rain: 'Rain',
        snowDesc: 'Snow dust, a thin snow rim, and delicate frost in two corners. Quiet and cool.',
        rainDesc: 'Fine slanted rain with tiny rings where drops meet the top rim. Clear and light.',
        current: 'Current: ',
        saved: 'Saved in this browser.',
        saveFailed: 'Applied on this page, but the browser could not save this choice.',
      },
      zh: {
        title: '天气',
        hint: '选择输入框上方的天气。它只做纯氛围动画：不读取输入内容，不接管点击或按键，也不改动输入框样式。',
        snow: '细雪',
        rain: '细雨',
        snowDesc: '雪尘、薄雪檐与两角霜花，安静清冷。',
        rainDesc: '细斜雨丝落在上沿，溅起一圈圈很小的水环，清透轻盈。',
        current: '当前：',
        saved: '选择已保存在此浏览器。',
        saveFailed: '已在本页生效，但浏览器未能保存这个选择。',
      },
    };

    /* ------------------------------------------------------------------ *
     * Small shared preference store
     * ------------------------------------------------------------------ */

    function normalizeWeather(value) {
      return value === 'snow' || value === 'rain' ? value : null;
    }

    function readStoredWeather() {
      try {
        return normalizeWeather(window.localStorage.getItem(STORAGE_KEY)) || DEFAULT_WEATHER;
      } catch {
        return DEFAULT_WEATHER;
      }
    }

    let currentWeather = readStoredWeather();
    const weatherListeners = new Set();

    function getWeather() {
      return currentWeather;
    }

    function subscribeWeather(listener) {
      weatherListeners.add(listener);
      return () => {
        weatherListeners.delete(listener);
      };
    }

    function emitWeather() {
      for (const listener of Array.from(weatherListeners)) {
        try {
          listener();
        } catch {
          /* one bad subscriber must not stop the others */
        }
      }
    }

    function setWeather(next) {
      const valid = normalizeWeather(next);
      if (!valid) return false;
      let saved = true;
      try {
        window.localStorage.setItem(STORAGE_KEY, valid);
      } catch {
        saved = false;
      }
      if (valid !== currentWeather) {
        currentWeather = valid;
        emitWeather();
      }
      return saved;
    }

    function refreshWeatherFromStorage() {
      const next = readStoredWeather();
      if (next !== currentWeather) {
        currentWeather = next;
        emitWeather();
      }
    }

    function useWeather() {
      const [value, setValue] = React.useState(getWeather);
      React.useEffect(
        () => subscribeWeather(() => setValue(getWeather())),
        [],
      );
      return value;
    }

    /* ------------------------------------------------------------------ *
     * Math helpers
     * ------------------------------------------------------------------ */

    function mulberry32(seed) {
      let a = seed >>> 0;
      return function rand() {
        a |= 0;
        a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    }

    const clamp = (value, lo, hi) => Math.min(hi, Math.max(lo, value));

    function smoothstep(edge0, edge1, value) {
      const t = clamp((value - edge0) / (edge1 - edge0), 0, 1);
      return t * t * (3 - 2 * t);
    }

    function isDarkTheme() {
      return document.body.hasAttribute('data-ds-dark-theme');
    }

    /* ------------------------------------------------------------------ *
     * Pre-rendered sprites (one per theme, reused by every frame)
     * ------------------------------------------------------------------ */

    function makeSnowSprite(theme) {
      const cv = document.createElement('canvas');
      cv.width = 32;
      cv.height = 32;
      const g = cv.getContext('2d');
      if (!g) return cv;
      const grad = g.createRadialGradient(16, 16, 0, 16, 16, 16);
      if (theme === 'dark') {
        grad.addColorStop(0, 'rgba(255,255,255,1)');
        grad.addColorStop(0.2, 'rgba(255,255,255,0.96)');
        grad.addColorStop(0.42, 'rgba(242,249,255,0.52)');
        grad.addColorStop(0.7, 'rgba(226,241,255,0.12)');
        grad.addColorStop(1, 'rgba(226,241,255,0)');
      } else {
        grad.addColorStop(0, 'rgba(74,136,210,0.98)');
        grad.addColorStop(0.22, 'rgba(93,153,222,0.9)');
        grad.addColorStop(0.5, 'rgba(130,182,238,0.4)');
        grad.addColorStop(0.78, 'rgba(166,205,246,0.08)');
        grad.addColorStop(1, 'rgba(166,205,246,0)');
      }
      g.fillStyle = grad;
      g.fillRect(0, 0, 32, 32);
      return cv;
    }

    const snowSprites = {
      dark: makeSnowSprite('dark'),
      light: makeSnowSprite('light'),
    };

    function drawSoftHaze(target, cx, cy, rx, ry, rgb, peakAlpha) {
      target.save();
      target.translate(cx, cy);
      target.scale(1, ry / rx);
      const grad = target.createRadialGradient(0, 0, 0, 0, 0, rx);
      grad.addColorStop(0, `rgba(${rgb},${peakAlpha})`);
      grad.addColorStop(0.42, `rgba(${rgb},${(peakAlpha * 0.38).toFixed(4)})`);
      grad.addColorStop(1, `rgba(${rgb},0)`);
      target.fillStyle = grad;
      target.beginPath();
      target.arc(0, 0, rx, 0, TAU);
      target.fill();
      target.restore();
    }

    /* ================================================================== *
     * Ambient engine
     *
     * The canvas is local to the weather surface: y = 0..BAND is the sky
     * band above the composer; the composer card occupies y = BAND..BAND+h.
     * The session surface and the blank-session fallback share this engine.
     * ================================================================== */

    function createAmbientEngine(canvas, options = {}) {
      if (!canvas || typeof canvas.getContext !== 'function') return null;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;

      const getWeatherValue = typeof options.getWeather === 'function' ? options.getWeather : getWeather;
      const subscribeWeatherValue = typeof options.subscribeWeather === 'function'
        ? options.subscribeWeather
        : subscribeWeather;
      // Optional background slice for the blank home: the main Canvas owns the
      // full simulation, and this second Canvas mirrors only its sky band so
      // that it can sit behind the host's hero content.
      const skyCanvas = options.skyCanvas && typeof options.skyCanvas.getContext === 'function'
        ? options.skyCanvas
        : null;
      const skyCtx = skyCanvas ? skyCanvas.getContext('2d') : null;

      let width = 0;
      let height = 0;
      let radius = 24;
      let dpr = Math.min(window.devicePixelRatio || 1, 2);
      let weather = normalizeWeather(getWeatherValue()) || DEFAULT_WEATHER;
      let dark = isDarkTheme();
      let time = 0;
      let destroyed = false;
      let active = true;
      let running = false;
      let rafId = 0;
      let nextFrameAt = 0;
      let lastDrawAt = 0;
      let visible = true;

      const motionQuery = typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;
      let reduced = Boolean(motionQuery && motionQuery.matches);

      let snowFlakes = [];
      let ridge = [];
      let frostLayer = null;
      let frostLayerKey = '';
      let rainDrops = [];
      let rainRipples = [];

      /* ---------- local geometry ---------- */

      const bandBottom = () => BAND;
      const leftEdge = () => 10;
      const rightEdge = () => width - 10;

      function contourTop(x) {
        const r = Math.min(radius, width * 0.5, height * 0.5);
        if (x < r) {
          const dx = r - x;
          return BAND + r - Math.sqrt(Math.max(0, r * r - dx * dx));
        }
        if (x > width - r) {
          const dx = x - (width - r);
          return BAND + r - Math.sqrt(Math.max(0, r * r - dx * dx));
        }
        return BAND;
      }

      function shoulderEnvelope(localX) {
        const margin = 10;
        const ramp = 24;
        return smoothstep(margin, margin + ramp, localX)
          * smoothstep(margin, margin + ramp, width - localX);
      }

      /* ============================================================== *
       * SNOW
       * ============================================================== */

      function baselineAt(localX, t) {
        const drift = t * 0.03;
        const wave = 1.7
          + 0.46 * Math.sin(localX * 0.046 + 0.6 + drift)
          + 0.28 * Math.sin(localX * 0.112 + 2.1 - drift * 0.6)
          + 0.14 * Math.cos(localX * 0.205 + 0.4);
        return clamp(wave, 0.55, 2.8) * shoulderEnvelope(localX);
      }

      function resetRidge() {
        const cols = Math.max(8, Math.ceil(width / RIDGE_STEP) + 1);
        ridge = new Array(cols);
        for (let i = 0; i < cols; i += 1) {
          ridge[i] = baselineAt(Math.min(width, i * RIDGE_STEP), time);
        }
      }

      function ridgeHeightAt(x) {
        if (ridge.length < 3) return 0;
        if (x <= 10 || x >= width - 10) return 0;
        const pos = clamp(x / RIDGE_STEP, 0, ridge.length - 1);
        const i0 = Math.floor(pos);
        const i1 = Math.min(ridge.length - 1, i0 + 1);
        return Math.max(0, ridge[i0] * (1 - (pos - i0)) + ridge[i1] * (pos - i0));
      }

      function depositSnow(x, spriteSize) {
        if (ridge.length < 4) return;
        const env = shoulderEnvelope(x);
        if (env < 0.04) return;
        const center = Math.round(x / RIDGE_STEP);
        const cap = MAX_RIDGE * (0.35 + 0.65 * env);
        const gain = 0.2 + spriteSize * 0.042;
        for (let d = -3; d <= 3; d += 1) {
          const idx = center + d;
          if (idx < 0 || idx >= ridge.length) continue;
          const weight = Math.exp(-(d * d) / (2 * 1.55 * 1.55));
          const room = clamp(1 - ridge[idx] / cap, 0, 1);
          ridge[idx] = Math.min(cap, ridge[idx] + gain * weight * Math.pow(room, 1.25));
        }
      }

      function relaxRidge(dt) {
        if (ridge.length < 4) return;
        const smooth = Math.min(1, dt * 1.3);
        const melt = 1 - Math.exp(-dt * 0.72);
        const regrow = 1 - Math.exp(-dt * 0.18);
        for (let i = 1; i < ridge.length - 1; i += 1) {
          const localX = Math.min(width, i * RIDGE_STEP);
          const env = shoulderEnvelope(localX);
          const cap = MAX_RIDGE * (0.35 + 0.65 * env);
          const avg = (ridge[i - 1] + ridge[i + 1]) * 0.5;
          ridge[i] += (avg - ridge[i]) * smooth;
          const base = baselineAt(localX, time);
          if (ridge[i] > base) ridge[i] -= (ridge[i] - base) * melt;
          else ridge[i] += (base - ridge[i]) * regrow;
          ridge[i] = clamp(ridge[i], 0, cap);
        }
        ridge[0] = 0;
        ridge[ridge.length - 1] = 0;
      }

      function spawnSnowFlake(flake, initial) {
        const depth = 0.25 + Math.random() * 0.75;
        flake.depth = depth;
        flake.x = 12 + Math.random() * Math.max(1, width - 24);
        flake.y = initial
          ? -6 + Math.random() * (BAND - 2)
          : -4 - Math.random() * 26;
        flake.vy = (15 + depth * 24) * (0.9 + Math.random() * 0.2);
        flake.size = 3.2 + depth * 4.0;
        flake.alpha = 0.34 + depth * 0.58;
        flake.phase = Math.random() * TAU;
        flake.swayAmp = 5 + Math.random() * 11 * (0.62 + depth * 0.38);
        flake.swayFreq = 0.55 + Math.random() * 0.65;
        return flake;
      }

      function initSnow() {
        resetRidge();
        buildFrostSpec();
        const count = clamp(Math.round(32 * (width / 820)), 10, 60);
        snowFlakes = Array.from({ length: count }, () => spawnSnowFlake({}, true));
      }

      function stepSnow(dt) {
        const ambientWind = Math.sin(time * 0.19) * 4.2 + Math.sin(time * 0.07 + 1.1) * 2.2;
        const lo = leftEdge();
        const hi = rightEdge();
        for (let i = 0; i < snowFlakes.length; i += 1) {
          const f = snowFlakes[i];
          const swayV = Math.cos(time * f.swayFreq + f.phase) * f.swayAmp * f.swayFreq;
          f.x += (swayV + ambientWind * (0.45 + f.depth * 0.55)) * dt;
          f.y += f.vy * dt;
          if (f.x < lo) f.x += 2 * dt * 14;
          if (f.x > hi) f.x -= 2 * dt * 14;
          const surface = contourTop(f.x) - ridgeHeightAt(f.x) * 0.9;
          if (f.y >= surface) {
            if (f.x > lo && f.x < hi) depositSnow(f.x, f.size);
            spawnSnowFlake(f, false);
            continue;
          }
          if (f.y > BAND + 4 || f.y < -44) spawnSnowFlake(f, false);
        }
        relaxRidge(dt);
      }

      function drawSnowRidge() {
        if (ridge.length < 4) return;
        const cols = ridge.length;
        const bottom = new Array(cols);
        const top = new Array(cols);
        let peak = 0;
        for (let i = 0; i < cols; i += 1) {
          const x = Math.min(width, i * RIDGE_STEP);
          const y = contourTop(x) + 1.1;
          bottom[i] = y;
          top[i] = y - ridge[i] - 1.1;
          if (ridge[i] > peak) peak = ridge[i];
        }
        if (peak < 0.08) return;

        ctx.save();
        ctx.beginPath();
        ctx.moveTo(0.5, bottom[0]);
        ctx.lineTo(0.5, top[0]);
        for (let i = 1; i < cols - 1; i += 1) {
          const midX = (i + 0.5) * RIDGE_STEP;
          const midY = (top[i] + top[i + 1]) * 0.5;
          ctx.quadraticCurveTo(i * RIDGE_STEP, top[i], midX, midY);
        }
        ctx.lineTo(Math.min(width, (cols - 1) * RIDGE_STEP), top[cols - 1]);
        for (let i = cols - 1; i >= 0; i -= 1) {
          ctx.lineTo(Math.min(width, i * RIDGE_STEP), bottom[i]);
        }
        ctx.closePath();

        const grad = ctx.createLinearGradient(0, BAND - MAX_RIDGE, 0, BAND + 2);
        if (dark) {
          grad.addColorStop(0, 'rgba(255,255,255,0.99)');
          grad.addColorStop(0.62, 'rgba(246,250,255,0.97)');
          grad.addColorStop(1, 'rgba(213,228,246,0.93)');
          ctx.shadowColor = 'rgba(255,255,255,0.26)';
          ctx.shadowBlur = 5;
        } else {
          grad.addColorStop(0, 'rgba(235,247,255,0.99)');
          grad.addColorStop(0.55, 'rgba(192,225,252,0.97)');
          grad.addColorStop(1, 'rgba(141,191,241,0.93)');
          ctx.shadowColor = 'rgba(93,151,213,0.26)';
          ctx.shadowBlur = 4;
        }
        ctx.fillStyle = grad;
        ctx.fill();
        ctx.restore();

        if (!dark) {
          ctx.save();
          ctx.beginPath();
          for (let i = 1; i < cols - 1; i += 1) {
            const x = Math.min(width, i * RIDGE_STEP);
            const y = contourTop(x) - ridge[i];
            if (i === 1) ctx.moveTo(x, y);
            else {
              const px = (i - 1) * RIDGE_STEP;
              const py = contourTop(px) - ridge[i - 1];
              ctx.quadraticCurveTo(px, py, (px + x) * 0.5, (py + y) * 0.5);
            }
          }
          const crest = ctx.createLinearGradient(0, 0, width, 0);
          crest.addColorStop(0, 'rgba(92,148,210,0)');
          crest.addColorStop(0.09, 'rgba(92,148,210,0.42)');
          crest.addColorStop(0.91, 'rgba(92,148,210,0.42)');
          crest.addColorStop(1, 'rgba(92,148,210,0)');
          ctx.strokeStyle = crest;
          ctx.lineWidth = 0.7;
          ctx.lineCap = 'round';
          ctx.stroke();
          ctx.restore();
        }
      }

      function renderSnowDust() {
        const sprite = dark ? snowSprites.dark : snowSprites.light;
        for (let i = 0; i < snowFlakes.length; i += 1) {
          const f = snowFlakes[i];
          const fadeIn = smoothstep(0, 26, f.y);
          const fadeOut = 1 - smoothstep(BAND - 3, BAND + 5, f.y);
          const alpha = clamp(f.alpha * fadeIn * fadeOut, 0, 1);
          if (alpha < 0.012) continue;
          ctx.globalAlpha = alpha;
          ctx.drawImage(sprite, f.x - f.size * 0.5, f.y - f.size * 0.5, f.size, f.size);
        }
        ctx.globalAlpha = 1;
        drawSnowRidge();
      }

      /* ---------- corner frost: generated once per geometry, drawn under content ---------- */

      function buildFrostSpec() {
        const rand = mulberry32(0xF2057);
        const w = Math.max(1, width);
        const hh = Math.max(1, height);
        const needles = [];
        const grains = [];

        function addCorner(kind, cfg) {
          const r = Math.min(cfg.reachX, w * 0.44);
          const ry = Math.min(cfg.reachY, hh * 0.68);
          for (let i = 0; i < cfg.needles; i += 1) {
            let x;
            let y;
            let angle;
            let len;
            const edge = rand();
            if (kind === 'tr') {
              if (edge < 0.57) {
                const dist = Math.pow(rand(), 1.55) * r;
                x = w - dist;
                y = rand() * 1.8;
                angle = Math.PI / 2 + (rand() - 0.56) * 1.0;
                len = (12 + rand() * 52) * (0.5 + 0.5 * (1 - dist / r));
              } else if (edge < 0.955) {
                const dist = Math.pow(rand(), 1.5) * ry;
                x = w - rand() * 1.5;
                y = dist;
                angle = Math.PI - (rand() - 0.44) * 0.86;
                len = (10 + rand() * 40) * (0.48 + 0.52 * (1 - dist / ry));
              } else {
                x = w - 4 - rand() * 6;
                y = 4 + rand() * 6;
                angle = Math.PI * (0.7 + rand() * 0.4);
                len = 32 + rand() * 56;
              }
              x = Math.min(w - 0.5, Math.max(0.5, x));
              y = Math.min(hh - 0.5, Math.max(0.5, y));
            } else {
              if (edge < 0.56) {
                const dist = Math.pow(rand(), 1.5) * r;
                x = dist;
                y = hh - rand() * 1.5;
                angle = -Math.PI / 2 - (rand() - 0.45) * 0.92;
                len = (10 + rand() * 38) * (0.45 + 0.55 * (1 - dist / r));
              } else {
                const dist = Math.pow(rand(), 1.5) * ry;
                x = rand() * 1.5;
                y = hh - dist;
                angle = (rand() - 0.5) * 0.88;
                len = (10 + rand() * 34) * (0.45 + 0.55 * (1 - dist / ry));
              }
              x = Math.min(w - 0.5, Math.max(0.5, x));
              y = Math.min(hh - 0.5, Math.max(0.5, y));
            }
            needles.push({
              x, y, angle, len,
              width: 0.34 + rand() * 0.46,
              alpha: (0.15 + rand() * 0.27) * cfg.alphaScale,
              depth: rand() < cfg.branching ? 2 : 1,
              seed: Math.floor(rand() * 0x7fffffff),
            });
          }
          for (let i = 0; i < cfg.grains; i += 1) {
            let x;
            let y;
            let alpha;
            const dx = Math.pow(rand(), 2.0) * r * 1.18;
            const dy = Math.pow(rand(), 2.15) * ry * 1.12;
            if (kind === 'tr') {
              x = w - dx;
              y = dy;
              alpha = (0.1 + rand() * 0.34) * (1 - 0.5 * dx / (r * 1.18));
            } else {
              x = dx;
              y = hh - dy;
              alpha = (0.08 + rand() * 0.26) * (1 - 0.5 * dx / (r * 1.18));
            }
            if (x < 0 || x > w || y < 0 || y > hh) continue;
            grains.push({
              x, y,
              size: 0.34 + rand() * 0.82,
              alpha: alpha * 1.16 * cfg.alphaScale,
            });
          }
        }

        addCorner('tr', {
          reachX: 205, reachY: 92, needles: 58, grains: 250,
          alphaScale: 1, branching: 0.46,
        });
        addCorner('bl', {
          reachX: 112, reachY: 64, needles: 22, grains: 96,
          alphaScale: 0.72, branching: 0.32,
        });
        paintFrostLayer(needles, grains);
      }

      function drawFern(target, x, y, angle, len, lineWidth, alpha, depth, rand, rgb) {
        const bend = (rand() - 0.5) * 0.58;
        const segments = 5;
        let px = x;
        let py = y;
        target.beginPath();
        target.moveTo(px, py);
        for (let s = 1; s <= segments; s += 1) {
          const t = s / segments;
          const a = angle + bend * t;
          px += Math.cos(a) * (len / segments);
          py += Math.sin(a) * (len / segments);
          target.lineTo(px, py);
        }
        target.strokeStyle = `rgba(${rgb},${clamp(alpha, 0, 1).toFixed(4)})`;
        target.lineWidth = lineWidth;
        target.lineCap = 'round';
        target.lineJoin = 'round';
        target.stroke();
        if (depth > 0) {
          const childCount = 2 + Math.floor(rand() * 2);
          for (let k = 0; k < childCount; k += 1) {
            const t = 0.28 + 0.6 * ((k + rand()) / childCount);
            const a = angle + bend * t * t;
            const bx = x + Math.cos(angle + bend * t * 0.5) * len * t;
            const by = y + Math.sin(angle + bend * t * 0.5) * len * t;
            const side = (k % 2 === 0 ? 1 : -1) * (0.44 + rand() * 0.5);
            const branchLen = len * (0.22 + rand() * 0.3) * (1 - t * 0.35);
            drawFern(target, bx, by, a + side, branchLen, lineWidth * 0.72, alpha * 0.74, depth - 1, rand, rgb);
          }
        }
      }

      function traceCardPath(target, w, hh, r) {
        const rr = Math.min(r, w * 0.5, hh * 0.5);
        target.beginPath();
        target.moveTo(rr, 0);
        target.lineTo(w - rr, 0);
        target.quadraticCurveTo(w, 0, w, rr);
        target.lineTo(w, hh - rr);
        target.quadraticCurveTo(w, hh, w - rr, hh);
        target.lineTo(rr, hh);
        target.quadraticCurveTo(0, hh, 0, hh - rr);
        target.lineTo(0, rr);
        target.quadraticCurveTo(0, 0, rr, 0);
        target.closePath();
      }

      function frostKey() {
        return `${Math.round(width)}|${Math.round(height)}|${Math.round(radius)}|${dpr}|${dark ? 'dark' : 'light'}`;
      }

      function paintFrostLayer(needles, grains) {
        frostLayer = null;
        frostLayerKey = '';
        if (width <= 0 || height <= 0) return;
        const layer = document.createElement('canvas');
        layer.width = Math.max(1, Math.round(width * dpr));
        layer.height = Math.max(1, Math.round(height * dpr));
        const g = layer.getContext('2d');
        if (!g) return;
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        const pal = dark
          ? { haze: '196,224,255', needle: '232,243,255', grain: '236,246,255', hazePeak: 0.155 }
          : { haze: '104,158,222', needle: '52,112,184', grain: '58,120,192', hazePeak: 0.16 };

        // The whole frost texture is rasterised once into this offscreen layer.
        g.save();
        traceCardPath(g, width, height, radius);
        g.clip();
        drawSoftHaze(g, width, 0, Math.min(230, width * 0.4), Math.min(96, height * 0.7), pal.haze, pal.hazePeak);
        drawSoftHaze(g, 0, height, Math.min(126, width * 0.24), Math.min(68, height * 0.5), pal.haze, pal.hazePeak * (dark ? 0.68 : 0.72));
        for (let i = 0; i < needles.length; i += 1) {
          const n = needles[i];
          drawFern(g, n.x, n.y, n.angle, n.len, n.width, n.alpha, n.depth, mulberry32(n.seed), pal.needle);
        }
        g.fillStyle = `rgb(${pal.grain})`;
        for (let i = 0; i < grains.length; i += 1) {
          const grain = grains[i];
          g.globalAlpha = clamp(grain.alpha, 0, 1);
          g.fillRect(grain.x, grain.y, grain.size, grain.size * 0.9);
        }
        g.globalAlpha = 1;
        g.restore();
        frostLayer = layer;
        frostLayerKey = frostKey();
      }

      function ensureFrostLayer() {
        if (width <= 0 || height <= 0) return false;
        const key = frostKey();
        if (frostLayer && frostLayerKey === key) return true;
        frostLayer = null;
        frostLayerKey = '';
        buildFrostSpec();
        return Boolean(frostLayer && frostLayerKey === key);
      }

      /* ============================================================== *
       * RAIN
       * ============================================================== */

      function rainPalette() {
        return dark
          ? { streak: '176,212,244', rim: '184,220,250', ripple: '194,225,252', streakAlpha: 1.12, rimAlpha: 0.44, rippleAlpha: 0.62 }
          : { streak: '52,107,166', rim: '64,122,184', ripple: '54,114,178', streakAlpha: 0.94, rimAlpha: 0.38, rippleAlpha: 0.56 };
      }

      function spawnDrop(drop, initial) {
        const depth = Math.random();
        drop.x = 8 + Math.random() * Math.max(1, width - 16);
        drop.y = initial ? Math.random() * (BAND + 8) : -8 - Math.random() * 34;
        drop.len = 7 + depth * 10;
        drop.vy = 170 + depth * 160;
        drop.slant = 0.14 + depth * 0.05;
        drop.alpha = (0.16 + depth * 0.34) * rainPalette().streakAlpha;
        drop.width = 0.55 + depth * 0.6;
        return drop;
      }

      function initRain() {
        const count = clamp(Math.round(34 * (width / 820)), 11, 64);
        rainDrops = Array.from({ length: count }, () => spawnDrop({}, true));
        rainRipples = [];
      }

      function stepRain(dt) {
        for (let i = 0; i < rainDrops.length; i += 1) {
          const d = rainDrops[i];
          d.x -= d.vy * d.slant * dt;
          d.y += d.vy * dt;
          if (d.x < leftEdge()) {
            d.x = rightEdge();
            d.y = -Math.random() * 26;
          } else if (d.x > rightEdge()) {
            d.x = leftEdge();
            d.y = -Math.random() * 26;
          }
          const surface = contourTop(d.x);
          if (d.y >= surface) {
            if (d.x > 14 && d.x < width - 14 && d.y < BAND + 14 && rainRipples.length < 30) {
              const life = 0.32 + Math.random() * 0.28;
              rainRipples.push({ x: d.x, y: surface, life, maxLife: life, maxR: 4 + Math.random() * 7 });
            }
            spawnDrop(d, false);
          }
        }
        for (let i = rainRipples.length - 1; i >= 0; i -= 1) {
          const r = rainRipples[i];
          r.life -= dt;
          if (r.life <= 0) rainRipples.splice(i, 1);
        }
      }

      function seedStillRipples() {
        for (let i = 0; i < 4; i += 1) {
          const x = width * (0.18 + i * 0.21) + Math.random() * 30;
          const maxLife = 0.4 + Math.random() * 0.15;
          rainRipples.push({
            x,
            y: contourTop(x),
            life: maxLife * (0.24 + i * 0.15),
            maxLife,
            maxR: 5 + Math.random() * 5,
          });
        }
      }

      function renderRain() {
        const pal = rainPalette();

        // A faint wet sheen along the very top rim.
        ctx.save();
        const rimGrad = ctx.createLinearGradient(0, 0, width, 0);
        rimGrad.addColorStop(0, `rgba(${pal.rim},0)`);
        rimGrad.addColorStop(0.12, `rgba(${pal.rim},${pal.rimAlpha})`);
        rimGrad.addColorStop(0.5, `rgba(${pal.rim},${(pal.rimAlpha * 1.25).toFixed(3)})`);
        rimGrad.addColorStop(0.88, `rgba(${pal.rim},${pal.rimAlpha})`);
        rimGrad.addColorStop(1, `rgba(${pal.rim},0)`);
        ctx.strokeStyle = rimGrad;
        ctx.lineWidth = 1.0;
        ctx.beginPath();
        ctx.moveTo(16, BAND - 0.35);
        ctx.lineTo(width - 16, BAND - 0.35);
        ctx.stroke();
        ctx.restore();

        // Fine slanted streaks, each a small soft gradient.
        ctx.save();
        ctx.lineCap = 'round';
        for (let i = 0; i < rainDrops.length; i += 1) {
          const d = rainDrops[i];
          const fadeIn = smoothstep(0, 22, d.y);
          const fadeOut = 1 - smoothstep(BAND - 4, BAND + 2, d.y);
          const alpha = clamp(d.alpha * fadeIn * fadeOut, 0, 1);
          if (alpha < 0.012) continue;
          const tx = d.x + d.len * d.slant;
          const ty = d.y - d.len;
          const grad = ctx.createLinearGradient(tx, ty, d.x, d.y);
          grad.addColorStop(0, `rgba(${pal.streak},0)`);
          grad.addColorStop(0.35, `rgba(${pal.streak},${(alpha * 0.55).toFixed(3)})`);
          grad.addColorStop(1, `rgba(${pal.streak},${alpha.toFixed(3)})`);
          ctx.strokeStyle = grad;
          ctx.lineWidth = d.width;
          ctx.beginPath();
          ctx.moveTo(tx, ty);
          ctx.lineTo(d.x, d.y);
          ctx.stroke();
        }
        ctx.restore();

        // Tiny rings where drops meet the rim.
        ctx.save();
        for (let i = 0; i < rainRipples.length; i += 1) {
          const r = rainRipples[i];
          const p = 1 - clamp(r.life / r.maxLife, 0, 1);
          const ease = 1 - (1 - p) * (1 - p);
          const rr = 1 + (r.maxR - 1) * ease;
          const alpha = Math.pow(1 - p, 1.7) * pal.rippleAlpha * (dark ? 1 : 0.95);
          if (alpha < 0.01) continue;
          ctx.globalAlpha = alpha;
          ctx.strokeStyle = `rgb(${pal.ripple})`;
          ctx.lineWidth = 0.7;
          ctx.beginPath();
          ctx.ellipse(r.x, r.y + 0.4, rr, Math.max(0.8, rr * 0.3), 0, 0, TAU);
          ctx.stroke();
        }
        ctx.restore();
      }

      /* ============================================================== *
       * Simulation / render loop
       * ============================================================== */

      function resetWeather() {
        time = 0;
        if (weather === 'snow') {
          snowFlakes = [];
          ridge = [];
          frostLayer = null;
          frostLayerKey = '';
          initSnow();
          rainDrops = [];
          rainRipples = [];
        } else if (weather === 'rain') {
          snowFlakes = [];
          ridge = [];
          frostLayer = null;
          frostLayerKey = '';
          initRain();
        }
      }

      function step(dt) {
        time += dt;
        if (weather === 'snow') stepSnow(dt);
        else if (weather === 'rain') stepRain(dt);
      }

      function render() {
        if (destroyed || width <= 0 || height <= 0) return;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, width, BAND + height);
        ctx.globalAlpha = 1;
        if (weather === 'snow') {
          // Blit the cached frost texture first, then the volatile snow dust
          // and thin rim. No frost vectors are redrawn on animation frames.
          if (ensureFrostLayer() && frostLayer) {
            ctx.drawImage(frostLayer, 0, BAND, width, height);
          }
          renderSnowDust();
        } else if (weather === 'rain') {
          renderRain();
        }
        ctx.globalAlpha = 1;
        mirrorSky();
      }

      function mirrorSky() {
        if (!skyCanvas || !skyCtx || destroyed) return;
        try {
          const bandPx = Math.min(canvas.height, Math.max(1, Math.round(BAND * dpr)));
          if (skyCanvas.width !== canvas.width) skyCanvas.width = canvas.width;
          if (skyCanvas.height !== bandPx) skyCanvas.height = bandPx;
          skyCtx.setTransform(1, 0, 0, 1, 0, 0);
          skyCtx.clearRect(0, 0, skyCanvas.width, skyCanvas.height);
          skyCtx.drawImage(canvas, 0, 0, canvas.width, bandPx, 0, 0, skyCanvas.width, skyCanvas.height);
        } catch {
          // Mirroring only supplies the background band; a transient context
          // failure must never affect the local in-card weather.
        }
      }

      function settleStill() {
        if (weather === 'snow') {
          for (let i = 0; i < 144; i += 1) step(0.05);
        } else if (weather === 'rain') {
          for (let i = 0; i < 60; i += 1) step(0.05);
          rainRipples = [];
          seedStillRipples();
        }
        render();
      }

      function frame(now) {
        if (!running) return;
        rafId = window.requestAnimationFrame(frame);
        if (now + 0.5 < nextFrameAt) return;
        const elapsed = lastDrawAt > 0 ? (now - lastDrawAt) / 1000 : 1 / 60;
        const dt = clamp(elapsed, 0.001, 0.05);
        lastDrawAt = now;
        nextFrameAt = now + 1000 / 60;
        if (reduced || !active || !visible || document.hidden) return;
        step(dt);
        render();
      }

      function wantsToRun() {
        return active && !destroyed && !reduced && visible && !document.hidden;
      }

      function updateRunning() {
        const want = wantsToRun();
        if (want) {
          if (!running) {
            running = true;
            lastDrawAt = 0;
            nextFrameAt = performance.now();
            rafId = window.requestAnimationFrame(frame);
          }
        } else if (running || rafId) {
          running = false;
          if (rafId) window.cancelAnimationFrame(rafId);
          rafId = 0;
        }
      }

      /* ---------- geometry / lifecycle ---------- */

      function resize(nextWidth, nextHeight, nextRadius) {
        if (destroyed) return;
        if (!(Number.isFinite(nextWidth) && Number.isFinite(nextHeight))) return;
        const w = Math.max(1, nextWidth);
        const hh = Math.max(1, nextHeight);
        const r = Number.isFinite(nextRadius) ? Math.max(0, nextRadius) : 24;
        const nextDpr = Math.min(window.devicePixelRatio || 1, 2);
        const widthChanged = width === 0 || Math.abs(w - width) > 0.5;
        const geometryChanged = widthChanged
          || Math.abs(hh - height) > 0.5
          || Math.abs(r - radius) > 0.5
          || nextDpr !== dpr;
        if (!geometryChanged && canvas.width > 0) {
          if (!running) render();
          return;
        }
        width = w;
        height = hh;
        radius = r;
        dpr = nextDpr;
        canvas.width = Math.max(1, Math.round(width * dpr));
        canvas.height = Math.max(1, Math.round((BAND + height) * dpr));
        if (skyCanvas) {
          skyCanvas.width = canvas.width;
          skyCanvas.height = Math.max(1, Math.round(BAND * dpr));
        }
        if (widthChanged) {
          resetWeather();
          if (reduced) settleStill();
          else render();
        } else {
          // Height, radius and DPR changes preserve the running simulation;
          // the frost cache invalidates itself from frostKey().
          if (reduced) render();
          else render();
        }
      }

      const unsubscribePreference = subscribeWeatherValue(() => {
        if (destroyed) return;
        const next = normalizeWeather(getWeatherValue()) || DEFAULT_WEATHER;
        if (next === weather) return;
        weather = next;
        resetWeather();
        if (reduced) settleStill();
        else render();
        updateRunning();
      });

      const themeObserver = new MutationObserver(() => {
        if (destroyed) return;
        const next = isDarkTheme();
        if (next === dark) return;
        dark = next;
        render();
      });
      themeObserver.observe(document.body, { attributes: true, attributeFilter: ['data-ds-dark-theme'] });

      let intersectionObserver = null;
      if (options.target && typeof IntersectionObserver === 'function') {
        intersectionObserver = new IntersectionObserver(
          (entries) => {
            for (const entry of entries) {
              if (entry.target === options.target) visible = entry.isIntersecting;
            }
            updateRunning();
          },
          { rootMargin: '80px' },
        );
        intersectionObserver.observe(options.target);
      }

      const onVisibility = () => updateRunning();
      const onMotionChange = () => {
        reduced = Boolean(motionQuery && motionQuery.matches);
        if (reduced) {
          if (rafId) window.cancelAnimationFrame(rafId);
          running = false;
          rafId = 0;
          resetWeather();
          if (width > 0 && height > 0) settleStill();
        } else {
          updateRunning();
        }
      };

      document.addEventListener('visibilitychange', onVisibility);
      if (motionQuery) {
        if (typeof motionQuery.addEventListener === 'function') motionQuery.addEventListener('change', onMotionChange);
        else if (typeof motionQuery.addListener === 'function') motionQuery.addListener(onMotionChange);
      }

      return {
        resize,
        start() {
          active = true;
          updateRunning();
        },
        stop() {
          active = false;
          updateRunning();
        },
        destroy() {
          if (destroyed) return;
          destroyed = true;
          active = false;
          running = false;
          if (rafId) window.cancelAnimationFrame(rafId);
          rafId = 0;
          unsubscribePreference();
          themeObserver.disconnect();
          if (intersectionObserver) intersectionObserver.disconnect();
          document.removeEventListener('visibilitychange', onVisibility);
          if (motionQuery) {
            if (typeof motionQuery.removeEventListener === 'function') motionQuery.removeEventListener('change', onMotionChange);
            else if (typeof motionQuery.removeListener === 'function') motionQuery.removeListener(onMotionChange);
          }
          snowFlakes = [];
          ridge = [];
          frostLayer = null;
          frostLayerKey = '';
          rainDrops = [];
          rainRipples = [];
          if (skyCtx) {
            try { skyCtx.clearRect(0, 0, skyCanvas.width, skyCanvas.height); } catch { /* detached */ }
          }
        },
      };
    }

    /* ================================================================== *
     * React surfaces
     * ================================================================== */

    /**
     * Session composers: mounted through DSH's official
     * `conversation.input.overlay` slot inside the composer's overlay anchor.
     */
    function SessionWeather() {
      const canvasRef = React.useRef(null);

      React.useEffect(() => {
        const canvas = canvasRef.current;
        const card = canvas && canvas.closest('[data-composer-card]');
        if (!canvas || !card || typeof canvas.getContext !== 'function') return undefined;

        const engine = createAmbientEngine(canvas, { getWeather, subscribeWeather, target: card });
        if (!engine) return undefined;

        let resizeObserver = null;
        let scheduled = 0;

        const sync = () => {
          const rect = card.getBoundingClientRect();
          if (rect.width < 1 || rect.height < 1) return;
          const cs = window.getComputedStyle(card);
          const radius = parseFloat(cs.borderTopLeftRadius) || parseFloat(cs.borderTopRightRadius) || 24;
          canvas.style.height = `${BAND + rect.height}px`;
          engine.resize(rect.width, rect.height, radius);
          engine.start();
        };

        sync();
        if (typeof ResizeObserver === 'function') {
          resizeObserver = new ResizeObserver(sync);
          resizeObserver.observe(card);
        }
        const onResize = () => {
          if (scheduled) return;
          scheduled = window.requestAnimationFrame(() => {
            scheduled = 0;
            sync();
          });
        };
        window.addEventListener('resize', onResize);

        return () => {
          window.removeEventListener('resize', onResize);
          if (scheduled) window.cancelAnimationFrame(scheduled);
          if (resizeObserver) resizeObserver.disconnect();
          engine.destroy();
        };
      }, []);

      return h('canvas', {
        ref: canvasRef,
        'data-dcw-session': '',
        'aria-hidden': 'true',
        style: {
          position: 'absolute',
          left: '0px',
          top: `-${BAND}px`,
          width: '100%',
          height: `${BAND}px`,
          display: 'block',
          pointerEvents: 'none',
          zIndex: -1,
        },
      });
    }

    /**
     * Blank new-session composers have no `[data-composer-overlay]` anchor on
     * DSH 0.3.0-rc.2, so `conversation.input.overlay` is not mounted there.
     *
     * The official `conversation.hero.frame` HOC is rendered only inside the
     * Conversation view and receives `hero: true` only for that blank home.
     * While that condition holds:
     * - the main Canvas is portaled into the composer card, isolated above
     *   its background and clipped to the card's own region, below its text
     *   and controls;
     * - a background Canvas inside this layer mirrors only the sky band with
     *   negative z-index inside the positioned conversation body, so the
     *   host's hero headline, workspace row and card paint above it.
     * Everything follows layout by construction and unmounts entirely as soon
     * as the blank home ends — no app-wide fixed layer, no global observer
     * during a Session, and no retained engine.
     */
    function HeroWeatherFrame({ hero, children }) {
      const skyRef = React.useRef(null);
      return h(
        'div',
        { className: 'dcw-hero-frame', 'data-dcw-hero-frame': '' },
        hero
          ? h('canvas', {
              ref: skyRef,
              'data-dcw-blank-sky': '',
              'aria-hidden': 'true',
              style: {
                position: 'absolute',
                left: '0px',
                top: '0px',
                width: '0px',
                height: '0px',
                display: 'block',
                pointerEvents: 'none',
                zIndex: -1,
              },
            })
          : null,
        children,
        hero && createPortal ? h(BlankWeatherSurface, { skyRef }) : null,
      );
    }

    function BlankWeatherSurface({ skyRef }) {
      const [host, setHost] = React.useState(null);

      React.useEffect(() => {
        let stopped = false;
        let scheduled = 0;

        function pickBlankCard() {
          const cards = document.querySelectorAll('[data-composer-card]');
          let best = null;
          let bestArea = 0;
          for (const el of cards) {
            if (el.querySelector('[data-composer-overlay]')) continue;
            const rect = el.getBoundingClientRect();
            if (rect.width < 200 || rect.height < 40) continue;
            if (rect.bottom <= 0 || rect.top >= window.innerHeight || rect.right <= 0 || rect.left >= window.innerWidth) continue;
            const cs = window.getComputedStyle(el);
            if (cs.visibility === 'hidden' || cs.display === 'none') continue;
            const area = rect.width * rect.height;
            if (area > bestArea) {
              best = el;
              bestArea = area;
            }
          }
          return best;
        }

        function sync() {
          if (stopped) return;
          const next = pickBlankCard();
          setHost((previous) => (previous === next ? previous : next));
        }

        function schedule() {
          if (stopped || scheduled) return;
          scheduled = window.requestAnimationFrame(() => {
            scheduled = 0;
            sync();
          });
        }

        // This surface exists only while `hero === true`, so the observer is
        // alive only on the blank home — never during a Session.
        const observer = new MutationObserver(schedule);
        observer.observe(document.body, { childList: true, subtree: true });
        window.addEventListener('resize', schedule);
        sync();
        return () => {
          stopped = true;
          observer.disconnect();
          window.removeEventListener('resize', schedule);
          if (scheduled) window.cancelAnimationFrame(scheduled);
        };
      }, []);

      if (!host || !createPortal) return null;
      return createPortal(h(BlankWeatherCanvas, { card: host, skyRef }), host);
    }

    function BlankWeatherCanvas({ card, skyRef }) {
      const canvasRef = React.useRef(null);

      React.useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas || !card || typeof canvas.getContext !== 'function') return undefined;

        const skyCanvas = skyRef && skyRef.current;
        const skyHost = skyCanvas && typeof skyCanvas.closest === 'function'
          ? skyCanvas.closest('[data-conversation-content]')
          : null;
        const engine = createAmbientEngine(canvas, {
          getWeather,
          subscribeWeather,
          target: card,
          skyCanvas,
        });
        if (!engine) return undefined;

        let resizeObserver = null;
        let hostObserver = null;
        let scheduled = 0;

        function sync() {
          const rect = card.getBoundingClientRect();
          if (rect.width < 1 || rect.height < 1) return;
          const cs = window.getComputedStyle(card);
          const radius = parseFloat(cs.borderTopLeftRadius) || parseFloat(cs.borderTopRightRadius) || 24;
          canvas.style.height = `${BAND + rect.height}px`;
          if (skyCanvas && skyHost) {
            const hostRect = skyHost.getBoundingClientRect();
            skyCanvas.style.left = `${rect.left - hostRect.left + skyHost.scrollLeft}px`;
            skyCanvas.style.top = `${rect.top - BAND - hostRect.top + skyHost.scrollTop}px`;
            skyCanvas.style.width = `${rect.width}px`;
            skyCanvas.style.height = `${BAND}px`;
          }
          engine.resize(rect.width, rect.height, radius);
          engine.start();
        }

        function schedule() {
          if (scheduled) return;
          scheduled = window.requestAnimationFrame(() => {
            scheduled = 0;
            sync();
          });
        }

        sync();
        if (typeof ResizeObserver === 'function') {
          resizeObserver = new ResizeObserver(schedule);
          resizeObserver.observe(card);
          if (skyHost) {
            hostObserver = new ResizeObserver(schedule);
            hostObserver.observe(skyHost);
          }
        }
        window.addEventListener('resize', schedule);
        return () => {
          window.removeEventListener('resize', schedule);
          if (resizeObserver) resizeObserver.disconnect();
          if (hostObserver) hostObserver.disconnect();
          if (scheduled) window.cancelAnimationFrame(scheduled);
          engine.destroy();
        };
      }, [card, skyRef]);

      return h('canvas', {
        ref: canvasRef,
        'data-dcw-blank-session': '',
        'aria-hidden': 'true',
        style: {
          position: 'absolute',
          left: '0px',
          top: `-${BAND}px`,
          width: '100%',
          height: `${BAND}px`,
          display: 'block',
          pointerEvents: 'none',
          zIndex: -1,
          // The sky band above the card is supplied by the mirrored
          // background Canvas; this local layer shows only the card region.
          clipPath: `inset(${BAND}px 0 0 0)`,
        },
      });
    }

    /** A small static, theme-aware weather thumbnail for the picker. */
    function WeatherSwatch({ kind }) {
      const snow = kind === 'snow';
      return h('svg', {
        className: 'dcw-swatch',
        viewBox: '0 0 56 36',
        'aria-hidden': 'true',
        focusable: 'false',
      },
        h('rect', {
          x: 6, y: 24, width: 44, height: 9, rx: 4.5,
          fill: 'none', stroke: 'currentColor', strokeOpacity: 0.42, strokeWidth: 1.2,
        }),
        snow
          ? h(React.Fragment, null,
              h('g', { fill: 'currentColor' },
                h('circle', { cx: 12, cy: 8.5, r: 1.25, opacity: 0.9 }),
                h('circle', { cx: 19.5, cy: 16.5, r: 0.95, opacity: 0.66 }),
                h('circle', { cx: 27, cy: 10, r: 1.45, opacity: 0.82 }),
                h('circle', { cx: 34.5, cy: 18.5, r: 0.95, opacity: 0.62 }),
                h('circle', { cx: 23, cy: 21.5, r: 1.05, opacity: 0.75 }),
                h('circle', { cx: 37, cy: 7.5, r: 0.85, opacity: 0.55 }),
              ),
              h('path', {
                d: 'M9 23.3 Q14 21.7 18 22.4 T27 22.7 T37 22.1 T47 23.2',
                fill: 'none', stroke: 'var(--dsw-alias-brand-primary, #5b8fa8)',
                strokeWidth: 1.15, strokeLinecap: 'round', opacity: 0.8,
              }),
              h('g', {
                fill: 'none', stroke: 'var(--dsw-alias-brand-primary, #5b8fa8)',
                strokeWidth: 0.8, strokeLinecap: 'round', opacity: 0.55,
              },
                h('path', { d: 'M54 1 L45 12 M54 1 L50 14 M54 1 L40 7 M54 1 L52 10' }),
                h('path', { d: 'M7 34 L15 27 M7 34 L12 25 M7 34 L18 31' }),
              ),
            )
          : h(React.Fragment, null,
              h('g', {
                fill: 'none', stroke: 'var(--dsw-alias-brand-primary, #5b8fa8)',
                strokeWidth: 1.15, strokeLinecap: 'round', opacity: 0.78,
              },
                h('path', { d: 'M14 4.5 L11.7 10.7 M25 8.5 L22.7 14.8 M35 4.5 L32.7 10.7 M43 10 L40.8 15.5 M20 16.5 L18.2 21' }),
              ),
              h('g', {
                fill: 'none', stroke: 'currentColor', strokeWidth: 0.9, opacity: 0.55,
              },
                h('ellipse', { cx: 17, cy: 23.6, rx: 3.5, ry: 1.1 }),
                h('ellipse', { cx: 32, cy: 23.6, rx: 2.7, ry: 0.85 }),
                h('ellipse', { cx: 43.5, cy: 23.6, rx: 2.1, ry: 0.65 }),
              ),
              h('path', {
                d: 'M9 22.9 L47 22.9', fill: 'none',
                stroke: 'var(--dsw-alias-brand-primary, #5b8fa8)',
                strokeWidth: 1, strokeLinecap: 'round', opacity: 0.5,
              }),
            ),
      );
    }

    /**
     * Configuration card rendered on this bundle's page in Plugins.
     * The host supplies `t` through the slot's `locale` option.
     */
    function WeatherConfig(props) {
      const weather = useWeather();
      const fallback = (typeof navigator !== 'undefined' && navigator.language || '').toLowerCase().startsWith('zh')
        ? STRINGS.zh
        : STRINGS.en;
      const t = props && typeof props.t === 'function'
        ? props.t
        : (key) => fallback[key] ?? STRINGS.en[key] ?? key;
      const [failed, setFailed] = React.useState(false);

      const choose = (value) => {
        if (value === weather) return;
        setFailed(!setWeather(value));
      };

      const options = [
        { value: 'snow', name: 'snow', desc: 'snowDesc' },
        { value: 'rain', name: 'rain', desc: 'rainDesc' },
      ];

      return h('section', {
        className: 'dcw-config',
        'data-dcw-config': '',
        'aria-label': t('title'),
      },
        h('div', { className: 'dcw-config-head' },
          h('h3', { className: 'dcw-config-title' }, t('title')),
          h('p', { className: 'dcw-config-hint' }, t('hint')),
        ),
        h('div', {
          className: 'dcw-options',
          role: 'radiogroup',
          'aria-label': t('title'),
        }, options.map((option) => h('label', {
          key: option.value,
          className: 'dcw-option',
          'data-selected': String(weather === option.value),
        },
          h('input', {
            type: 'radio',
            name: 'dcw-weather',
            value: option.value,
            checked: weather === option.value,
            onChange: () => choose(option.value),
          }),
          h('span', { className: 'dcw-option-text' },
            h('span', { className: 'dcw-option-name' }, t(option.name)),
            h('span', { className: 'dcw-option-desc' }, t(option.desc)),
          ),
          h(WeatherSwatch, { kind: option.value }),
        ))),
        h('div', {
          className: 'dcw-config-foot',
          role: 'status',
          'aria-live': 'polite',
        }, failed
          ? t('saveFailed')
          : `${t('current')}${t(weather)} · ${t('saved')}`),
      );
    }

    /* ------------------------------------------------------------------ *
     * Styles owned by this plugin (removed with its activation)
     * ------------------------------------------------------------------ */

    const CSS_TEXT = `
/* Put each weather Canvas in the composer card's own stacking context:
   above the card background/shadows, below every text and control child. */
[data-composer-card]:has([data-dcw-session]),
[data-composer-card]:has([data-dcw-blank-session]) {
  isolation: isolate;
}

/* Layout-neutral HOC frame; its background sky Canvas sits behind all
   conversation content in the positioned conversation body, while the card
   portal stays clipped to the card's own region. */
.dcw-hero-frame {
  display: contents;
}

[data-conversation-content]:has([data-dcw-blank-sky]) {
  isolation: isolate;
}

.dcw-config {
  display: flex;
  flex-direction: column;
  gap: 14px;
  box-sizing: border-box;
  width: 100%;
  padding: 16px;
  border: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.24));
  border-radius: var(--dsw-radius-lg, 14px);
  background: var(--dsw-alias-bg-layer-1, transparent);
  color: var(--dsw-alias-label-primary, inherit);
  font-family: inherit;
}

.dcw-config-head {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.dcw-config-title {
  margin: 0;
  color: var(--dsw-alias-label-primary, inherit);
  font-size: 14px;
  font-weight: 600;
  line-height: 20px;
}

.dcw-config-hint {
  margin: 0;
  color: var(--dsw-alias-label-secondary, var(--dsw-alias-label-tertiary, #8b93a3));
  font-size: 12px;
  line-height: 18px;
}

.dcw-options {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

.dcw-option {
  position: relative;
  display: flex;
  align-items: flex-start;
  gap: 10px;
  min-width: 0;
  padding: 12px 13px;
  border: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.22));
  border-radius: var(--dsw-radius-md, 12px);
  background: transparent;
  cursor: pointer;
  transition: border-color 140ms ease, background-color 140ms ease;
}

.dcw-option:hover {
  background: var(--dsw-alias-interactive-bg-hover, rgba(128, 128, 128, 0.08));
}

.dcw-option[data-selected="true"] {
  border-color: var(--dsw-alias-brand-primary, #5b8def);
  background: color-mix(in srgb, var(--dsw-alias-brand-primary, #5b8def) 9%, transparent);
}

.dcw-option input {
  flex: none;
  width: 14px;
  height: 14px;
  margin: 3px 0 0;
  accent-color: var(--dsw-alias-brand-primary, #4c8bd8);
  cursor: pointer;
}

.dcw-option:has(input:focus-visible) {
  outline: 2px solid var(--dsw-alias-brand-primary, #5b8def);
  outline-offset: 2px;
}

.dcw-option-text {
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  gap: 3px;
  min-width: 0;
}

.dcw-option-name {
  color: var(--dsw-alias-label-primary, inherit);
  font-size: 13px;
  font-weight: 600;
  line-height: 19px;
}

.dcw-option-desc {
  color: var(--dsw-alias-label-secondary, #5f6f84);
  font-size: 12px;
  line-height: 18px;
}

.dcw-swatch {
  flex: none;
  align-self: center;
  width: 56px;
  height: 36px;
  margin-left: auto;
  color: var(--dsw-alias-label-secondary, #5f6f84);
}

.dcw-config-foot {
  color: var(--dsw-alias-label-secondary, #5f6f84);
  font-size: 11.5px;
  line-height: 16px;
}

@media (max-width: 520px) {
  .dcw-options { grid-template-columns: 1fr; }
}
`;

    /* ------------------------------------------------------------------ *
     * Plugin entry
     * ------------------------------------------------------------------ */

    function apply(ctx) {
      // Re-read the persisted choice each time the bundle (re)activates.
      currentWeather = readStoredWeather();

      ctx.effect(
        () => ctx.locale.register(NS, { zh: STRINGS.zh, en: STRINGS.en }),
        'composer-weather: locale dictionary',
      );

      ctx.effect(() => {
        const style = document.createElement('style');
        style.setAttribute('data-dcw-styles', '');
        style.textContent = CSS_TEXT;
        document.head.appendChild(style);
        return () => {
          style.remove();
        };
      }, 'composer-weather: styles');

      ctx.effect(() => {
        const onStorage = (event) => {
          if (event.key === STORAGE_KEY || event.key === null) refreshWeatherFromStorage();
        };
        window.addEventListener('storage', onStorage);
        return () => {
          window.removeEventListener('storage', onStorage);
        };
      }, 'composer-weather: cross-tab preference sync');

      ctx.slots.inject('conversation.input.overlay', () => ctx.slots.register({
        name: 'conversation.input.overlay',
        id: 'composer-weather',
        order: 0,
        locale: NS,
      }, SessionWeather));

      // Blank new-session fallback: the official HOC layer is mounted only in
      // the Conversation view and receives `hero: true` only on the blank home.
      ctx.slots.inject('conversation.hero.frame', () => ctx.slots.register({
        name: 'conversation.hero.frame',
        id: 'composer-weather-blank',
        order: 100,
        locale: NS,
      }, HeroWeatherFrame));

      // Weather picker on this bundle's page in Plugins.
      ctx.slots.inject('plugins.bundle.config', () => ctx.slots.register({
        name: 'plugins.bundle.config',
        key: PACKAGE,
        locale: NS,
      }, WeatherConfig));
    }

    return { inject: ['slots', 'locale'], apply };
  },
});
