/**
 * Offline integration test for dsh-composer-weather.
 *
 * Loads the real client.js in headless Chrome through test/harness.html, which
 * reproduces the DSH 0.3.0-rc.2 composer DOM shape and the slot/locale APIs
 * the plugin uses. It verifies the real Canvas rendering, stacking/compositing,
 * cached frost, animation pausing, theme and reduced-motion changes, the
 * portal-based blank-home fallback, persistence/failure paths, and cleanup
 * without touching the user's DSH profile.
 */
import { spawn } from 'node:child_process';
import { existsSync, rmSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import os from 'node:os';

const STORAGE_KEY = 'dsh.composerWeather.v1';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const harnessUrl = pathToFileURL(resolve(root, 'test/harness.html')).href;
const chromeCandidates = [
  process.env.CHROME_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
].filter(Boolean);
const chromePath = chromeCandidates.find((candidate) => existsSync(candidate));
if (!chromePath) {
  console.error('browser-test: Chrome/Chromium not found; set CHROME_PATH to run this test.');
  process.exit(2);
}

const port = Number(process.env.DCW_TEST_PORT || 9371);
const profileDir = resolve(os.tmpdir(), `dcw-browser-test-${process.pid}`);
const child = spawn(chromePath, [
  '--headless=new',
  '--no-sandbox',
  '--disable-gpu',
  '--hide-scrollbars',
  '--no-first-run',
  '--no-default-browser-check',
  `--remote-debugging-port=${port}`,
  `--user-data-dir=${profileDir}`,
  '--window-size=1440,900',
  `${harnessUrl}?mode=session&lang=zh&theme=dark`,
], { stdio: ['ignore', 'ignore', 'ignore'] });

const sleep = (ms) => new Promise((resolvePromise) => setTimeout(resolvePromise, ms));
const failures = [];
let passed = 0;

function check(name, condition, detail = '') {
  if (condition) {
    passed += 1;
    console.log(`  ✓ ${name}`);
  } else {
    failures.push(`${name}${detail ? ` — ${detail}` : ''}`);
    console.error(`  ✗ ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

let ws = null;
let msgId = 0;
const pending = new Map();
const runtimeErrors = [];
const consoleProblems = [];

try {
  let targets = null;
  for (let i = 0; i < 60; i += 1) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json/list`);
      targets = await response.json();
      if (targets.some((target) => target.type === 'page')) break;
    } catch {
      /* browser is still starting */
    }
    await sleep(150);
  }
  const pageTarget = targets && targets.find((target) => target.type === 'page');
  if (!pageTarget) throw new Error('could not connect to the headless browser page');

  ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
  await new Promise((resolvePromise, reject) => {
    ws.onopen = resolvePromise;
    ws.onerror = reject;
  });
  ws.onmessage = (event) => {
    const message = JSON.parse(event.data);
    if (message.id && pending.has(message.id)) {
      const handler = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) handler.reject(new Error(JSON.stringify(message.error)));
      else handler.resolve(message.result);
    }
    if (message.method === 'Runtime.exceptionThrown') {
      const details = message.params.exceptionDetails;
      runtimeErrors.push(details?.exception?.description || details?.text || 'unknown exception');
    }
    if (message.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(message.params.type)) {
      consoleProblems.push(message.params.args.map((arg) => arg.value ?? arg.description).join(' '));
    }
  };

  const send = (method, params = {}) => new Promise((resolvePromise, reject) => {
    const id = ++msgId;
    pending.set(id, { resolve: resolvePromise, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async (expression) => {
    const response = await send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    if (response.exceptionDetails) {
      throw new Error(response.exceptionDetails.exception?.description || response.exceptionDetails.text);
    }
    return response.result.value;
  };
  const waitFor = async (expression, timeoutMs = 5000) => {
    const started = Date.now();
    let lastError = null;
    while (Date.now() - started < timeoutMs) {
      try {
        if (await evaluate(expression)) return true;
      } catch (error) {
        lastError = error;
      }
      await sleep(80);
    }
    throw new Error(`waitFor timed out: ${expression}${lastError ? ` (${lastError.message})` : ''}`);
  };
  const remount = (mode, lang, theme) => evaluate(
    `window.__harness.remount(${JSON.stringify(mode)}, ${JSON.stringify(lang)}, ${JSON.stringify(theme)})`,
  );

  await send('Runtime.enable');
  await send('Page.enable');
  await waitFor('Boolean(window.__harness && window.__harness.ready)');

  // Helpers installed in the page for canvas, style, contrast and frame probes.
  const installHelpers = `(() => {
    window.__t = {
      canvasStats(selector) {
        const canvas = document.querySelector(selector);
        if (!canvas) return null;
        const rect = canvas.getBoundingClientRect();
        const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
        let painted = 0, minY = canvas.height, maxY = -1, hash = 2166136261;
        let sumR = 0, sumG = 0, sumB = 0;
        for (let i = 0; i < data.length; i += 4) {
          if (data[i + 3] > 0) {
            painted += 1;
            sumR += data[i]; sumG += data[i + 1]; sumB += data[i + 2];
            const y = Math.floor((i / 4) / canvas.width);
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
          hash ^= data[i] + (data[i + 1] << 8) + (data[i + 2] << 16) + (data[i + 3] << 24);
          hash = Math.imul(hash, 16777619);
        }
        return {
          width: canvas.width, height: canvas.height,
          cssWidth: Math.round(rect.width), cssHeight: Math.round(rect.height),
          left: Math.round(rect.left), top: Math.round(rect.top),
          painted, minY, maxY, hash: (hash >>> 0).toString(16),
          meanR: painted ? Math.round(sumR / painted) : 0,
          meanG: painted ? Math.round(sumG / painted) : 0,
          meanB: painted ? Math.round(sumB / painted) : 0,
          display: getComputedStyle(canvas).display,
        };
      },
      async fingerprint(selector, delay = 0) {
        if (delay) await new Promise((r) => setTimeout(r, delay));
        return window.__t.canvasStats(selector)?.hash ?? null;
      },
      config() {
        const panel = document.querySelector('[data-dcw-config]');
        if (!panel) return null;
        const radios = [...panel.querySelectorAll('input[type="radio"]')];
        const swatches = [...panel.querySelectorAll('svg.dcw-swatch')];
        return {
          title: panel.querySelector('.dcw-config-title')?.textContent ?? '',
          hint: panel.querySelector('.dcw-config-hint')?.textContent ?? '',
          names: radios.map((r) => r.value),
          checked: radios.filter((r) => r.checked).map((r) => r.value),
          labels: [...panel.querySelectorAll('.dcw-option-name')].map((n) => n.textContent),
          descs: [...panel.querySelectorAll('.dcw-option-desc')].map((n) => n.textContent),
          footer: panel.querySelector('.dcw-config-foot')?.textContent ?? '',
          selectedAttrs: [...panel.querySelectorAll('.dcw-option')].map((n) => n.getAttribute('data-selected')),
          role: panel.querySelector('.dcw-options')?.getAttribute('role'),
          live: panel.querySelector('.dcw-config-foot')?.getAttribute('aria-live'),
          swatches: swatches.map((s) => ({
            decoration: s.getAttribute('aria-hidden'),
            focusable: s.getAttribute('focusable'),
            shapes: s.childElementCount,
          })),
        };
      },
      contrast(selector) {
        const parse = (value) => (value.match(/[\\d.]+/g) || []).slice(0, 3).map(Number);
        const lum = ([r, g, b]) => {
          const f = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
          return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
        };
        const el = document.querySelector(selector);
        const panel = document.querySelector('[data-dcw-config]');
        if (!el || !panel) return null;
        const fg = getComputedStyle(el).color;
        const bg = getComputedStyle(panel).backgroundColor;
        const l1 = lum(parse(fg));
        const l2 = lum(parse(bg));
        return {
          fg, bg,
          ratio: Number(((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)).toFixed(2)),
        };
      },
    };
    window.__probe = {
      counts: { clearRect: 0, stroke: 0, fillRect: 0, drawImage: 0 },
      installed: false,
      reset() { for (const key of Object.keys(this.counts)) this.counts[key] = 0; },
      install() {
        if (this.installed) return;
        const counts = this.counts;
        for (const name of Object.keys(counts)) {
          const original = CanvasRenderingContext2D.prototype[name];
          CanvasRenderingContext2D.prototype[name] = function (...args) {
            counts[name] += 1;
            return original.apply(this, args);
          };
        }
        this.installed = true;
      },
    };
    window.__probe.install();
  })()`;
  await evaluate(installHelpers);

  console.log('1. Registration and session surface');
  const registration = await evaluate(`(() => ({
    names: window.__harness.registrations.map((r) => r.name).sort(),
    overlayId: window.__harness.registrations.find((r) => r.name === 'conversation.input.overlay')?.id,
    frameId: window.__harness.registrations.find((r) => r.name === 'conversation.hero.frame')?.id,
    frameOrder: window.__harness.registrations.find((r) => r.name === 'conversation.hero.frame')?.order,
    configKey: window.__harness.registrations.find((r) => r.name === 'plugins.bundle.config')?.key,
    styleCount: window.__harness.styleCount,
    dict: Object.keys(window.__harness.dictionaries.get('composer-weather') || {}).sort(),
    stored: localStorage.getItem('${STORAGE_KEY}'),
  }))()`);
  check('registers overlay, hero.frame fallback, and bundle config', registration.names.join(',') === 'conversation.hero.frame,conversation.input.overlay,plugins.bundle.config', registration.names.join(','));
  check('registers no app-wide shell.overlay layer', !registration.names.includes('shell.overlay'));
  check('overlay id is composer-weather', registration.overlayId === 'composer-weather', String(registration.overlayId));
  check('blank hero.frame id and order are composer-weather-blank / 100', registration.frameId === 'composer-weather-blank' && registration.frameOrder === 100, JSON.stringify([registration.frameId, registration.frameOrder]));
  check('bundle config is keyed by package name', registration.configKey === 'dsh-composer-weather', String(registration.configKey));
  check('injects exactly one owned style element', registration.styleCount === 1, String(registration.styleCount));
  check('registers zh + en dictionaries', registration.dict.join(',') === 'en,zh', registration.dict.join(','));
  check('no preference written until the user chooses', registration.stored === null, String(registration.stored));

  const initialSurface = await evaluate(`(() => {
    window.__probe.reset();
    const card = document.querySelector('[data-composer-card]');
    const canvas = document.querySelector('canvas[data-dcw-session]');
    const cr = card.getBoundingClientRect();
    const cv = canvas.getBoundingClientRect();
    const row = document.querySelector('[data-harness-toolbar]');
    const dock = document.querySelector('[data-harness-dock]');
    return {
      session: window.__t.canvasStats('canvas[data-dcw-session]'),
      hasBlankCanvas: Boolean(document.querySelector('canvas[data-dcw-blank-session]')),
      card: { top: Math.round(cr.top), left: Math.round(cr.left), width: Math.round(cr.width), height: Math.round(cr.height) },
      canvas: { top: Math.round(cv.top), left: Math.round(cv.left), width: Math.round(cv.width), height: Math.round(cv.height) },
      isolation: getComputedStyle(card).isolation,
      canvasZ: getComputedStyle(canvas).zIndex,
      inOverlayAnchor: canvas.parentElement.hasAttribute('data-composer-overlay'),
      rowZ: getComputedStyle(row).zIndex,
      dockZ: getComputedStyle(dock).zIndex,
      lastIsDock: card.lastElementChild === dock,
      textPos: getComputedStyle(document.querySelector('.grow')).position,
    };
  })()`);
  check('session canvas is present and sized for band + card', initialSurface.session && initialSurface.session.width >= 300 && initialSurface.session.height > 160, JSON.stringify(initialSurface.session));
  check('session snow frame paints pixels inside card area', initialSurface.session.painted > 400 && initialSurface.session.maxY > 160, JSON.stringify(initialSurface.session));
  check('session canvas sits 160px above card and matches its width', initialSurface.canvas.top === initialSurface.card.top - 160 && initialSurface.canvas.left === initialSurface.card.left && initialSurface.canvas.width === initialSurface.card.width && initialSurface.canvas.height === initialSurface.card.height + 160, JSON.stringify(initialSurface));
  check('session canvas stays inside the official overlay anchor', initialSurface.inOverlayAnchor === true);
  check('blank fallback canvas is absent in a session', initialSurface.hasBlankCanvas === false);
  check('real InputBar order ends with row + dock; row stays z-index auto', initialSurface.lastIsDock && initialSurface.rowZ === 'auto' && initialSurface.dockZ === 'auto', JSON.stringify([initialSurface.rowZ, initialSurface.dockZ]));
  check('card isolates its stacking context and canvas uses z-index -1', initialSurface.isolation === 'isolate' && initialSurface.canvasZ === '-1', JSON.stringify([initialSurface.isolation, initialSurface.canvasZ]));
  check('draft container stays positioned for text-above-frost order', initialSurface.textPos === 'relative');

  console.log('2. Composite pixels prove text/controls paint above weather');
  await evaluate(`(() => {
    const style = document.createElement('style');
    style.id = 'dcw-layer-probe';
    style.textContent = [
      'body.layering-probe [data-composer-card] { background: rgb(255,255,255) !important; }',
      'body.layering-probe [data-harness-toolbar] { background: rgb(255,0,255) !important; }',
      'body.layering-probe [data-harness-toolbar] * { color: transparent !important; background: transparent !important; border-color: transparent !important; box-shadow: none !important; }',
      'body.layering-probe [data-harness-dock] { background: rgb(0,255,0) !important; }',
      'body.layering-probe [data-harness-dock] * { color: transparent !important; }',
    ].join('\\n');
    document.head.appendChild(style);
    document.body.classList.add('layering-probe');
  })()`);
  await sleep(140);
  const screenshot = await send('Page.captureScreenshot', { format: 'png' });
  await evaluate(`new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = img.width; c.height = img.height;
      c.getContext('2d').drawImage(img, 0, 0);
      window.__shotCanvas = c;
      resolve(true);
    };
    img.onerror = () => reject(new Error('screenshot decode failed'));
    img.src = 'data:image/png;base64,' + ${JSON.stringify(screenshot.data)};
  })`);
  const layerProbe = await evaluate(`(() => {
    const c = window.__shotCanvas;
    const g = c.getContext('2d');
    const sx = c.width / window.innerWidth;
    const sy = c.height / window.innerHeight;
    function scan(selector, rgb, insetX = 4) {
      const r = document.querySelector(selector).getBoundingClientRect();
      let total = 0, bad = 0, example = null;
      for (let x = Math.ceil(r.left + insetX); x < Math.floor(r.right - insetX); x += 4) {
        for (let y = Math.ceil(r.top + 3); y < Math.floor(r.bottom - 3); y += 3) {
          const d = g.getImageData(Math.min(c.width - 1, Math.round(x * sx)), Math.min(c.height - 1, Math.round(y * sy)), 1, 1).data;
          total += 1;
          if (Math.abs(d[0] - rgb[0]) > 2 || Math.abs(d[1] - rgb[1]) > 2 || Math.abs(d[2] - rgb[2]) > 2) {
            bad += 1;
            if (!example) example = [x, y, d[0], d[1], d[2]];
          }
        }
      }
      return { total, bad, example, rect: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)] };
    }
    return {
      shot: [c.width, c.height], viewport: [innerWidth, innerHeight],
      toolbar: scan('[data-harness-toolbar]', [255, 0, 255]),
      // Skip the rounded-card corner anti-aliasing at the outer 26px edges.
      dock: scan('[data-harness-dock]', [0, 255, 0], 30),
    };
  })()`);
  check('toolbar row paints above the snow Canvas (pure magenta pixels)', layerProbe.toolbar.total > 100 && layerProbe.toolbar.bad === 0, JSON.stringify(layerProbe));
  check('trailing dock row also paints above the snow Canvas (pure green pixels)', layerProbe.dock.total > 80 && layerProbe.dock.bad === 0, JSON.stringify(layerProbe));
  await evaluate(`document.getElementById('dcw-layer-probe')?.remove(); document.body.classList.remove('layering-probe'); true`);
  await sleep(140);

  console.log('3. Frost is cached; animation, rate limit, visibility and offscreen pause');
  await evaluate(`window.__probe.reset()`);
  await sleep(450);
  const cacheCounts = await evaluate(`({ ...window.__probe.counts })`);
  check('settled dark snow draws no per-frame frost vectors (stroke/fillRect = 0)', cacheCounts.stroke === 0 && cacheCounts.fillRect === 0, JSON.stringify(cacheCounts));
  check('settled snow still blits dust/ridge frames each tick', cacheCounts.clearRect > 8 && cacheCounts.drawImage > cacheCounts.clearRect * 8, JSON.stringify(cacheCounts));

  const snowHashA = await evaluate(`window.__t.fingerprint('canvas[data-dcw-session]')`);
  const snowHashB = await evaluate(`window.__t.fingerprint('canvas[data-dcw-session]', 280)`);
  check('snow animates over time', snowHashA !== snowHashB, `${snowHashA} -> ${snowHashB}`);

  await evaluate(`window.__probe.reset(); window.__rateStart = performance.now(); true`);
  await sleep(1100);
  const rate = await evaluate(`({ frames: window.__probe.counts.clearRect, elapsed: performance.now() - window.__rateStart })`);
  const framesPerSecond = rate.frames / (rate.elapsed / 1000);
  check('render loop stays above 20fps and capped near 60fps', framesPerSecond > 20 && framesPerSecond <= 68, JSON.stringify({ ...rate, framesPerSecond: Math.round(framesPerSecond * 10) / 10 }));

  await evaluate(`(() => {
    window.__probe.reset();
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    document.dispatchEvent(new Event('visibilitychange'));
  })()`);
  await sleep(180);
  await evaluate(`window.__probe.reset(); true`);
  await sleep(360);
  const hiddenFrames = await evaluate(`window.__probe.counts.clearRect`);
  await evaluate(`(() => {
    delete document.hidden;
    document.dispatchEvent(new Event('visibilitychange'));
  })()`);
  await sleep(360);
  const resumedAfterHidden = await evaluate(`window.__probe.counts.clearRect`);
  check('hidden document pauses animation frames', hiddenFrames === 0, String(hiddenFrames));
  check('animation resumes when document becomes visible', resumedAfterHidden > 3, String(resumedAfterHidden));

  await evaluate(`document.querySelector('.composer-seat').style.bottom = '-3000px'; true`);
  await sleep(480);
  await evaluate(`window.__probe.reset(); true`);
  await sleep(360);
  const offscreenFrames = await evaluate(`window.__probe.counts.clearRect`);
  await evaluate(`document.querySelector('.composer-seat').style.bottom = ''; true`);
  await sleep(480);
  const resumedAfterOffscreen = await evaluate(`window.__probe.counts.clearRect`);
  check('offscreen composer pauses animation frames via IntersectionObserver', offscreenFrames === 0, String(offscreenFrames));
  check('animation resumes when composer is back on screen', resumedAfterOffscreen > 3, String(resumedAfterOffscreen));

  console.log('4. Weather config: accessibility, contrast, labels, swatches');
  const configDark = await evaluate(`({
    config: window.__t.config(),
    descContrast: window.__t.contrast('.dcw-option-desc'),
    footContrast: window.__t.contrast('.dcw-config-foot'),
  })`);
  check('dry-run form opens with snow selected and no stored choice', configDark.config.checked.join(',') === 'snow' && configDark.config.labels.join(',') === '细雪,细雨', JSON.stringify(configDark.config));
  check('config uses radiogroup, live status and explains its privacy boundary', configDark.config.role === 'radiogroup' && configDark.config.live === 'polite' && configDark.config.hint.includes('不读取输入内容'));
  check('config includes two static aria-hidden weather swatches', configDark.config.swatches.length === 2 && configDark.config.swatches.every((s) => s.decoration === 'true' && s.focusable === 'false' && s.shapes === 4), JSON.stringify(configDark.config.swatches));
  check('dark theme description and status contrast reaches 4.5:1', configDark.descContrast.ratio >= 4.5 && configDark.footContrast.ratio >= 4.5, JSON.stringify({ desc: configDark.descContrast, foot: configDark.footContrast }));
  check('dark theme footer reports current Snow is saved locally', configDark.config.footer === '当前：细雪 · 选择已保存在此浏览器。', configDark.config.footer);

  await evaluate(`document.querySelector('input[name="dcw-weather"][value="rain"]').click(); true`);
  await sleep(300);
  const rainDark = await evaluate(`({
    config: window.__t.config(),
    stats: window.__t.canvasStats('canvas[data-dcw-session]'),
    stored: localStorage.getItem('${STORAGE_KEY}'),
    selectedAttrs: [...document.querySelectorAll('.dcw-option')].map((n) => n.getAttribute('data-selected')),
  })`);
  check('selecting rain updates radio state, footer and local storage', rainDark.config.checked.join(',') === 'rain' && rainDark.config.footer === '当前：细雨 · 选择已保存在此浏览器。' && rainDark.stored === 'rain' && rainDark.selectedAttrs.join(',') === 'false,true', JSON.stringify(rainDark));
  check('rain switches to finer slanted streaks with no full-card frost', rainDark.stats && rainDark.stats.painted > 120 && rainDark.stats.maxY < 190 && rainDark.stats.maxY > 159, JSON.stringify(rainDark.stats));
  const rainHashA = await evaluate(`window.__t.fingerprint('canvas[data-dcw-session]')`);
  const rainHashB = await evaluate(`window.__t.fingerprint('canvas[data-dcw-session]', 280)`);
  check('rain animates over time', rainHashA !== rainHashB, `${rainHashA} -> ${rainHashB}`);

  console.log('5. Live theme switch changes both Canvas palette and config tokens');
  await evaluate(`document.body.removeAttribute('data-ds-dark-theme'); true`);
  await sleep(320);
  const rainLight = await evaluate(`({
    stats: window.__t.canvasStats('canvas[data-dcw-session]'),
    descContrast: window.__t.contrast('.dcw-option-desc'),
    footContrast: window.__t.contrast('.dcw-config-foot'),
    stored: localStorage.getItem('${STORAGE_KEY}'),
  })`);
  check('light theme repaints rain with a measurably darker ink palette', rainLight.stats && rainLight.stats.painted > 80 && rainDark.stats.meanR - rainLight.stats.meanR > 25, JSON.stringify({ dark: rainDark.stats, light: rainLight.stats }));
  check('light theme description and status contrast reaches 4.5:1', rainLight.descContrast.ratio >= 4.5 && rainLight.footContrast.ratio >= 4.5, JSON.stringify({ desc: rainLight.descContrast, foot: rainLight.footContrast }));
  check('theme changes never overwrite the stored weather choice', rainLight.stored === 'rain');
  await evaluate(`document.body.setAttribute('data-ds-dark-theme', ''); true`);
  await sleep(320);
  const rainDarkAgain = await evaluate(`window.__t.canvasStats('canvas[data-dcw-session]')`);
  check('returning to dark restores the cooler, brighter rain palette', rainDarkAgain.meanR - rainLight.stats.meanR > 25, JSON.stringify({ again: rainDarkAgain, light: rainLight.stats }));

  console.log('6. Reduced motion freezes and resumes the same engine');
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await sleep(300);
  const stillA = await evaluate(`({ hash: window.__t.fingerprint('canvas[data-dcw-session]'), stats: window.__t.canvasStats('canvas[data-dcw-session]') })`);
  const stillB = await evaluate(`({ hash: window.__t.fingerprint('canvas[data-dcw-session]'), stats: window.__t.canvasStats('canvas[data-dcw-session]') })`);
  check('reduced motion draws a painted rain still frame and stops changing', stillA.stats.painted > 80 && stillA.stats.hash === stillB.stats.hash, JSON.stringify({ a: stillA.stats, b: stillB.stats }));
  await send('Emulation.setEmulatedMedia', { features: [] });
  await sleep(360);
  const resumedMotion = await evaluate(`window.__t.fingerprint('canvas[data-dcw-session]')`);
  check('resuming motion restarts rain animation', resumedMotion !== stillB.stats.hash, `${stillB.stats.hash} -> ${resumedMotion}`);

  console.log('7. Blank home uses a portal inside the card, not a fixed top layer');
  await remount('blank', 'zh', 'dark');
  await sleep(260);
  const blankSurface = await evaluate(`(() => {
    const card = document.querySelector('[data-composer-card]');
    const canvas = document.querySelector('canvas[data-dcw-blank-session]');
    const sky = document.querySelector('canvas[data-dcw-blank-sky]');
    if (!card || !canvas || !sky) return null;
    const cr = card.getBoundingClientRect();
    const cv = canvas.getBoundingClientRect();
    const sr = sky.getBoundingClientRect();
    return {
      stats: window.__t.canvasStats('canvas[data-dcw-blank-session]'),
      skyStats: window.__t.canvasStats('canvas[data-dcw-blank-sky]'),
      hasSession: Boolean(document.querySelector('canvas[data-dcw-session]')),
      hasAnchor: Boolean(card.querySelector('[data-composer-overlay]')),
      parentIsCard: canvas.parentElement === card,
      isolation: getComputedStyle(card).isolation,
      position: getComputedStyle(canvas).position,
      z: getComputedStyle(canvas).zIndex,
      clip: getComputedStyle(canvas).clipPath,
      skyZ: getComputedStyle(sky).zIndex,
      skyPosition: getComputedStyle(sky).position,
      skyWrapperDisplay: getComputedStyle(sky.parentElement).display,
      skyHostIsolation: getComputedStyle(document.querySelector('[data-conversation-content]')).isolation,
      skyIsBackground: sky.closest('[data-conversation-content]') !== null && sky.parentElement.hasAttribute('data-dcw-hero-frame'),
      frameChild: Boolean(document.querySelector('[data-harness-frame-child]')),
      noShellCanvas: !document.querySelector('[data-dcw-blank]'),
      card: { top: Math.round(cr.top), left: Math.round(cr.left), width: Math.round(cr.width), height: Math.round(cr.height) },
      canvas: { top: Math.round(cv.top), left: Math.round(cv.left), width: Math.round(cv.width), height: Math.round(cv.height) },
      sky: { top: Math.round(sr.top), left: Math.round(sr.left), width: Math.round(sr.width), height: Math.round(sr.height) },
    };
  })()`);
  check('blank home mounts the local Canvas inside its composer card, clipped to the card region', blankSurface && blankSurface.parentIsCard && blankSurface.position === 'absolute' && blankSurface.z === '-1' && blankSurface.isolation === 'isolate' && blankSurface.clip.includes('160px'), JSON.stringify(blankSurface));
  check('blank home has no official overlay anchor and no shell.overlay canvas', blankSurface && !blankSurface.hasAnchor && blankSurface.noShellCanvas);
  check('blank fallback is still hosted by the hero.frame HOC and has no session canvas', blankSurface && blankSurface.frameChild && !blankSurface.hasSession);
  check('blank Canvas top-left is exactly band + card rect', blankSurface && blankSurface.canvas.top === blankSurface.card.top - 160 && blankSurface.canvas.left === blankSurface.card.left && blankSurface.canvas.width === blankSurface.card.width && blankSurface.canvas.height === blankSurface.card.height + 160, JSON.stringify(blankSurface));
  check('blank sky is a mirrored background Canvas inside an isolated conversation host', blankSurface && blankSurface.skyIsBackground && blankSurface.skyPosition === 'absolute' && blankSurface.skyZ === '-1' && blankSurface.skyWrapperDisplay === 'contents' && blankSurface.skyHostIsolation === 'isolate', JSON.stringify(blankSurface));
  check('blank sky rect is exactly the 160px band above the card and paints its own pixels', blankSurface && blankSurface.sky.top === blankSurface.card.top - 160 && blankSurface.sky.left === blankSurface.card.left && blankSurface.sky.width === blankSurface.card.width && blankSurface.sky.height === 160 && blankSurface.skyStats.painted > 100, JSON.stringify(blankSurface));
  check('blank home starts with persisted rain and paints only its thin streaks', blankSurface && blankSurface.stats.painted > 100 && blankSurface.stats.maxY < 190, JSON.stringify(blankSurface?.stats));

  await evaluate(`document.querySelector('[data-dcw-config] input[value="snow"]').click(); true`);
  await sleep(340);
  const blankSnow = await evaluate(`window.__t.canvasStats('canvas[data-dcw-blank-session]')`);
  check('blank home snow paints frost inside the card below its dock, not over the hero', blankSnow && blankSnow.painted > 500 && blankSnow.maxY > blankSurface.card.height + 80, JSON.stringify({ ...blankSnow, cardHeight: blankSurface.card.height }));
  // Paint an opaque yellow probe over the whole blank conversation body. If
  // any animated sky pixel were in front of the host's hero content, it would
  // show up as a non-yellow pixel in this band above the card.
  await evaluate(`(() => {
    const style = document.createElement('style');
    style.id = 'dcw-blank-layer-probe';
    style.textContent = 'body.layering-blank [data-harness-hero] { display: block !important; position: absolute !important; inset: 0 !important; background: rgb(255,255,0) !important; color: transparent !important; }';
    document.head.appendChild(style);
    document.body.classList.add('layering-blank');
  })()`);
  await sleep(140);
  const blankScreenshot = await send('Page.captureScreenshot', { format: 'png' });
  await evaluate(`new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = img.width; c.height = img.height;
      c.getContext('2d').drawImage(img, 0, 0);
      window.__shotCanvas = c;
      resolve(true);
    };
    img.onerror = () => reject(new Error('blank screenshot decode failed'));
    img.src = 'data:image/png;base64,' + ${JSON.stringify(blankScreenshot.data)};
  })`);
  const blankLayerProbe = await evaluate(`(() => {
    const c = window.__shotCanvas;
    const g = c.getContext('2d');
    const sx = c.width / window.innerWidth;
    const sy = c.height / window.innerHeight;
    const r = document.querySelector('[data-composer-card]').getBoundingClientRect();
    let total = 0, bad = 0, example = null;
    // Stop short of the card: its own soft box-shadow legitimately paints over
    // the background above the card. The upper sky band is pure host content.
    for (let x = Math.ceil(r.left + 6); x < Math.floor(r.right - 6); x += 5) {
      for (let y = Math.ceil(r.top - 150); y < Math.floor(r.top - 44); y += 4) {
        const d = g.getImageData(Math.round(x * sx), Math.round(y * sy), 1, 1).data;
        total += 1;
        if (Math.abs(d[0] - 255) > 2 || Math.abs(d[1] - 255) > 2 || Math.abs(d[2] - 0) > 2) {
          bad += 1;
          if (!example) example = [x, y, d[0], d[1], d[2]];
        }
      }
    }
    return { total, bad, example, band: [Math.round(r.left), Math.round(r.top - 150), Math.round(r.width), 106] };
  })()`);
  await evaluate(`document.getElementById('dcw-blank-layer-probe')?.remove(); document.body.classList.remove('layering-blank'); true`);
  check('opaque hero/body paints above the entire snow sky band (zero non-yellow pixels)', blankLayerProbe.total > 2000 && blankLayerProbe.bad === 0, JSON.stringify(blankLayerProbe));
  await sleep(140);
  await evaluate(`document.querySelector('[data-dcw-config] input[value="rain"]').click(); true`);
  await sleep(300);

  const measureBlank = `(() => {
    const c = document.querySelector('canvas[data-dcw-blank-session]').getBoundingClientRect();
    const sky = document.querySelector('canvas[data-dcw-blank-sky]').getBoundingClientRect();
    const r = document.querySelector('[data-composer-card]').getBoundingClientRect();
    return { c: [c.left, c.top], sky: [sky.left, sky.top, sky.width, sky.height], r: [r.left, r.top] };
  })()`;
  const beforeMove = await evaluate(measureBlank);
  // Simulate a sidebar-width layout change: the conversation viewport narrows
  // and shifts while the card keeps its max width. Neither the card size nor a
  // window resize event changes, so the host observer must reposition the sky.
  await evaluate(`document.getElementById('conversation').style.cssText = 'margin-left: 48px; width: calc(100% - 48px)'; true`);
  await sleep(300);
  const afterMove = await evaluate(measureBlank);
  await evaluate(`document.getElementById('conversation').style.cssText = ''; true`);
  await sleep(300);
  const shift = afterMove.r[0] - beforeMove.r[0];
  check('layout shift moves the card while keeping both Canvas layers aligned', shift > 4 && Math.abs((afterMove.c[0] - afterMove.sky[0])) < 1 && Math.abs(afterMove.sky[1] - (afterMove.r[1] - 160)) < 1 && Math.abs((afterMove.c[0] - afterMove.r[0])) < 1, JSON.stringify({ beforeMove, afterMove }));
  check('sky background follows the shifted card without a window resize', Math.abs(afterMove.sky[0] - beforeMove.sky[0] - shift) < 1 && Math.abs(afterMove.sky[1] - beforeMove.sky[1]) < 1, JSON.stringify({ beforeMove, afterMove }));

  await remount('session', 'zh', 'dark');
  await sleep(260);
  const afterBlank = await evaluate(`({
    session: Boolean(document.querySelector('canvas[data-dcw-session]')),
    blank: Boolean(document.querySelector('canvas[data-dcw-blank-session]')),
    frameStillWraps: Boolean(document.querySelector('[data-harness-frame-child]')),
  })`);
  check('leaving the blank home unmounts the portal and restores the session Canvas', afterBlank.session && !afterBlank.blank && afterBlank.frameStillWraps, JSON.stringify(afterBlank));
  await evaluate(`window.__probe.reset(); true`);
  await sleep(500);
  const postBlankRate = await evaluate(`({ frames: window.__probe.counts.clearRect, install: window.__probe.installed })`);
  check('after blank-home teardown only one animation loop remains (≤ 60fps, no blank engine leak)', postBlankRate.install && postBlankRate.frames > 5 && postBlankRate.frames <= 39, JSON.stringify(postBlankRate));

  console.log('8. English locale and reload persistence');
  await remount('session', 'en', 'dark');
  await sleep(260);
  const configEn = await evaluate(`window.__t.config()`);
  check('English locale renders Weather', configEn.title === 'Weather', configEn.title);
  check('English option labels are Snow and Rain', configEn.labels.join(',') === 'Snow,Rain', configEn.labels.join(','));
  check('English footer shows current Rain and saved state', configEn.footer === 'Current: Rain · Saved in this browser.', configEn.footer);
  await send('Page.reload', { ignoreCache: true });
  await sleep(260);
  await waitFor('Boolean(window.__harness && window.__harness.ready)');
  await evaluate(installHelpers);
  await sleep(300);
  const reloaded = await evaluate(`({ config: window.__t.config(), stats: window.__t.canvasStats('canvas[data-dcw-session]'), stored: localStorage.getItem('${STORAGE_KEY}') })`);
  check('reload restores the saved rain choice without writing defaults', reloaded.stored === 'rain' && reloaded.config.checked.join(',') === 'rain' && reloaded.config.footer === '当前：细雨 · 选择已保存在此浏览器。', JSON.stringify(reloaded));
  check('reloaded session paints rain again', reloaded.stats && reloaded.stats.painted > 80 && reloaded.stats.maxY < 190, JSON.stringify(reloaded.stats));

  console.log('9. Storage failure and invalid stored values degrade safely');
  await evaluate(`(() => {
    window.__probe.install();
    window.__origSetItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function () { throw new DOMException('quota exceeded', 'QuotaExceededError'); };
    document.querySelector('input[name="dcw-weather"][value="snow"]').click();
  })()`);
  await sleep(320);
  const failed = await evaluate(`({ config: window.__t.config(), stored: localStorage.getItem('${STORAGE_KEY}'), stats: window.__t.canvasStats('canvas[data-dcw-session]') })`);
  check('failed persistence still applies snow in memory on this page', failed.config.checked.join(',') === 'snow' && failed.config.footer.includes('已在本页生效，但浏览器未能保存这个选择。') && failed.stats && failed.stats.maxY > 260, JSON.stringify({ config: failed.config, maxY: failed.stats?.maxY }));
  check('failed persistence leaves the previous stored choice untouched', failed.stored === 'rain', String(failed.stored));
  await evaluate(`Storage.prototype.setItem = window.__origSetItem; localStorage.setItem('${STORAGE_KEY}', 'storm'); true`);
  await send('Page.reload', { ignoreCache: true });
  await sleep(260);
  await waitFor('Boolean(window.__harness && window.__harness.ready)');
  await evaluate(installHelpers);
  await sleep(320);
  const invalidStored = await evaluate(`({ config: window.__t.config(), stored: localStorage.getItem('${STORAGE_KEY}'), stats: window.__t.canvasStats('canvas[data-dcw-session]') })`);
  check('invalid stored weather falls back to default snow', invalidStored.stored === 'storm' && invalidStored.config.checked.join(',') === 'snow' && invalidStored.config.footer === '当前：细雪 · 选择已保存在此浏览器。', JSON.stringify(invalidStored.config));
  check('invalid stored weather paints default snow, not broken state', invalidStored.stats && invalidStored.stats.painted > 400 && invalidStored.stats.maxY > 260, JSON.stringify(invalidStored.stats));

  console.log('10. Teardown and resource cleanup');
  await evaluate(`window.__harness.unmountAll()`);
  await sleep(140);
  await evaluate(`window.__probe.reset(); true`);
  await sleep(320);
  const afterUnmount = await evaluate(`({
    session: Boolean(document.querySelector('canvas[data-dcw-session]')),
    blank: Boolean(document.querySelector('canvas[data-dcw-blank-session]')),
    config: Boolean(document.querySelector('[data-dcw-config]')),
    frames: window.__probe.counts.clearRect,
  })`);
  check('unmounting removes every plugin surface', !afterUnmount.session && !afterUnmount.blank && !afterUnmount.config, JSON.stringify(afterUnmount));
  check('unmounted surfaces schedule no further render frames', afterUnmount.frames === 0, String(afterUnmount.frames));
  await evaluate(`window.__harness.disposePlugin()`);
  await sleep(80);
  const afterDispose = await evaluate(`({ styles: window.__harness.styleCount, dicts: window.__harness.dictionaries.size })`);
  check('plugin disposal removes its style and locale', afterDispose.styles === 0 && afterDispose.dicts === 0, JSON.stringify(afterDispose));

  check('no uncaught runtime errors', runtimeErrors.length === 0, runtimeErrors.join(' | '));
  check('no console errors or warnings', consoleProblems.length === 0, consoleProblems.join(' | '));
} catch (error) {
  failures.push(`test crashed: ${error.stack || error.message}`);
  console.error(error);
} finally {
  try { if (ws) ws.close(); } catch { /* ignore */ }
  try { child.kill('SIGTERM'); } catch { /* ignore */ }
  await sleep(250);
  try { rmSync(profileDir, { recursive: true, force: true }); } catch { /* ignore */ }
}

if (failures.length > 0) {
  console.error(`\nbrowser-test: ${passed} passed, ${failures.length} failed`);
  for (const failure of failures) console.error(`  FAIL  ${failure}`);
  process.exit(1);
}
console.log(`\nbrowser-test: ${passed} checks passed`);
process.exit(0);
