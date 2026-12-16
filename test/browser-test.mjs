/**
 * Offline integration test for dsh-composer-weather.
 *
 * Loads the real client.js in headless Chrome through test/harness.html, which
 * reproduces the DSH 0.3.0-rc.2 composer DOM shape and the slot/locale APIs
 * the plugin uses. It verifies the actual Canvas rendering, weather picker,
 * persistence, theme switch, reduced-motion freeze, blank-session fallback,
 * and cleanup without touching the user's DSH profile.
 */
import { spawn } from 'node:child_process';
import { existsSync, rmSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import os from 'node:os';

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

  await send('Runtime.enable');
  await send('Page.enable');
  await waitFor('Boolean(window.__harness && window.__harness.ready)');

  // Helpers installed in the page for repeated pixel inspection.
  const installHelpers = `(() => {
    window.__t = {
      canvasStats(selector) {
        const canvas = document.querySelector(selector);
        if (!canvas) return null;
        const rect = canvas.getBoundingClientRect();
        const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
        let painted = 0, minY = canvas.height, maxY = -1, hash = 2166136261;
        for (let i = 0; i < data.length; i += 4) {
          if (data[i + 3] > 0) {
            painted += 1;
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
          left: Math.round(canvas.getBoundingClientRect().left),
          top: Math.round(canvas.getBoundingClientRect().top),
          painted, minY, maxY, hash: (hash >>> 0).toString(16),
          display: getComputedStyle(canvas).display,
        };
      },
      async fingerprint(selector, delay = 0) {
        if (delay) await new Promise((r) => setTimeout(r, delay));
        const c = document.querySelector(selector);
        return window.__t.canvasStats(selector)?.hash ?? null;
      },
      config() {
        const panel = document.querySelector('[data-dcw-config]');
        if (!panel) return null;
        const radios = [...panel.querySelectorAll('input[type="radio"]')];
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
        };
      },
    };
  })()`;
  await evaluate(installHelpers);

  console.log('1. Registration and default session surface');
  const registration = await evaluate(`(() => ({
    names: window.__harness.registrations.map((r) => r.name).sort(),
    overlayId: window.__harness.registrations.find((r) => r.name === 'conversation.input.overlay')?.id,
    configKey: window.__harness.registrations.find((r) => r.name === 'plugins.bundle.config')?.key,
    shellId: window.__harness.registrations.find((r) => r.name === 'shell.overlay')?.id,
    styleCount: window.__harness.styleCount,
    dict: Object.keys(window.__harness.dictionaries.get('composer-weather') || {}).sort(),
    stored: localStorage.getItem('dsh.composerWeather.v1'),
  }))()`);
  check('registers overlay, shell fallback, and bundle config', registration.names.join(',') === 'conversation.input.overlay,plugins.bundle.config,shell.overlay', registration.names.join(','));
  check('overlay id is composer-weather', registration.overlayId === 'composer-weather', String(registration.overlayId));
  check('bundle config is keyed by package name', registration.configKey === 'dsh-composer-weather', String(registration.configKey));
  check('shell fallback id is composer-weather-blank', registration.shellId === 'composer-weather-blank', String(registration.shellId));
  check('injects exactly one owned style element', registration.styleCount === 1, String(registration.styleCount));
  check('registers zh + en dictionaries', registration.dict.join(',') === 'en,zh', registration.dict.join(','));
  check('no preference written until the user chooses', registration.stored === null, String(registration.stored));

  const snowSurface = await evaluate(`(() => {
    const session = window.__t.canvasStats('canvas[data-dcw-session]');
    const fallback = window.__t.canvasStats('canvas[data-dcw-blank]');
    const card = document.querySelector('[data-composer-card]').getBoundingClientRect();
    const canvasRect = document.querySelector('canvas[data-dcw-session]').getBoundingClientRect();
    return { session, fallbackDisplay: fallback?.display, cardTop: Math.round(card.top), cardLeft: Math.round(card.left), canvas: { top: Math.round(canvasRect.top), left: Math.round(canvasRect.left), width: Math.round(canvasRect.width), height: Math.round(canvasRect.height) }, toolbarZ: getComputedStyle(document.querySelector('[data-harness-toolbar]')).zIndex, textPos: getComputedStyle(document.querySelector('.grow')).position };
  })()`);
  check('session canvas is present and sized for band + card', snowSurface.session && snowSurface.session.width >= 300 && snowSurface.session.height > 160, JSON.stringify(snowSurface.session));
  check('session snow frame has painted pixels', snowSurface.session.painted > 400, String(snowSurface.session.painted));
  check('snow frost is painted inside the card area', snowSurface.session.maxY > 160, String(snowSurface.session.maxY));
  check('session canvas sits 160px above card top and matches card left', snowSurface.canvas.top === snowSurface.cardTop - 160 && snowSurface.canvas.left === snowSurface.cardLeft, JSON.stringify(snowSurface));
  check('blank fallback is hidden while a session overlay exists', snowSurface.fallbackDisplay === 'none', String(snowSurface.fallbackDisplay));
  check('toolbar row is promoted above the frost layer', snowSurface.toolbarZ === '0', String(snowSurface.toolbarZ));
  check('draft container stays positioned for text-above-frost order', snowSurface.textPos === 'relative', String(snowSurface.textPos));

  console.log('2. Ambient animation');
  const snowHashA = await evaluate(`window.__t.fingerprint('canvas[data-dcw-session]')`);
  const snowHashB = await evaluate(`window.__t.fingerprint('canvas[data-dcw-session]', 280)`);
  check('snow animates over time', snowHashA !== snowHashB, `${snowHashA} -> ${snowHashB}`);

  console.log('3. Configuration card and weather switch');
  const configZh = await evaluate(`window.__t.config()`);
  check('config card renders in zh', configZh && configZh.title === '天气', JSON.stringify(configZh?.title));
  check('config offers exactly snow and rain', configZh.names.join(',') === 'snow,rain', configZh.names.join(','));
  check('snow is the default selection', configZh.checked.join(',') === 'snow', configZh.checked.join(','));
  check('radio group is labelled and footer is live', configZh.role === 'radiogroup' && configZh.live === 'polite', `${configZh.role}/${configZh.live}`);
  check('zh descriptions mention snow and rain imagery', configZh.labels.join(',') === '细雪,细雨' && configZh.descs[0].includes('霜花') && configZh.descs[1].includes('雨丝'), `${configZh.labels.join(',')} | ${configZh.descs.join(' | ')}`);
  check('zh footer shows current weather and saved state', configZh.footer.includes('当前：细雪') && configZh.footer.includes('保存在此浏览器'), configZh.footer);

  await evaluate(`document.querySelector('input[name="dcw-weather"][value="rain"]').click()`);
  await evaluate(`new Promise((r) => setTimeout(r, 280))`);
  const configRain = await evaluate(`window.__t.config()`);
  const storedAfterRain = await evaluate(`localStorage.getItem('dsh.composerWeather.v1')`);
  const rainSurface = await evaluate(`window.__t.canvasStats('canvas[data-dcw-session]')`);
  check('clicking rain updates the radios', configRain.checked.join(',') === 'rain' && configRain.selectedAttrs.join(',') === 'false,true', `${configRain.checked.join(',')} / ${configRain.selectedAttrs.join(',')}`);
  check('rain choice is persisted', storedAfterRain === 'rain', String(storedAfterRain));
  check('footer announces the new weather', configRain.footer.includes('当前：细雨') && configRain.footer.includes('保存在此浏览器'), configRain.footer);
  check('rain frame has painted pixels', rainSurface.painted > 100, String(rainSurface.painted));
  check('rain does not paint snow frost deep inside the card', rainSurface.maxY <= 160 + 20, String(rainSurface.maxY));
  const rainHashA = await evaluate(`window.__t.fingerprint('canvas[data-dcw-session]')`);
  const rainHashB = await evaluate(`window.__t.fingerprint('canvas[data-dcw-session]', 220)`);
  check('rain animates over time', rainHashA !== rainHashB, `${rainHashA} -> ${rainHashB}`);

  console.log('4. Light / dark theme');
  const darkRainHash = await evaluate(`window.__t.fingerprint('canvas[data-dcw-session]')`);
  await evaluate(`document.body.removeAttribute('data-ds-dark-theme')`);
  await evaluate(`new Promise((r) => setTimeout(r, 200))`);
  const lightRainStats = await evaluate(`window.__t.canvasStats('canvas[data-dcw-session]')`);
  check('light theme redraws with painted pixels', lightRainStats.painted > 100, String(lightRainStats.painted));
  check('light theme changes the rendered frame', lightRainStats.hash !== darkRainHash, `${darkRainHash} -> ${lightRainStats.hash}`);
  await evaluate(`document.body.setAttribute('data-ds-dark-theme', '')`);
  await evaluate(`new Promise((r) => setTimeout(r, 200))`);
  const backToDarkHash = await evaluate(`window.__t.fingerprint('canvas[data-dcw-session]')`);
  check('returning to dark redraws again', backToDarkHash !== lightRainStats.hash, `${lightRainStats.hash} -> ${backToDarkHash}`);

  console.log('5. Reduced motion');
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await evaluate(`new Promise((r) => setTimeout(r, 260))`);
  const stillA = await evaluate(`window.__t.canvasStats('canvas[data-dcw-session]')`);
  await evaluate(`new Promise((r) => setTimeout(r, 340))`);
  const stillB = await evaluate(`window.__t.canvasStats('canvas[data-dcw-session]')`);
  check('reduced motion still shows a representative frame', stillA.painted > 100, String(stillA.painted));
  check('reduced motion frame stays still', stillA.hash === stillB.hash, `${stillA.hash} -> ${stillB.hash}`);
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
  await evaluate(`new Promise((r) => setTimeout(r, 260))`);
  const resumedA = await evaluate(`window.__t.fingerprint('canvas[data-dcw-session]')`);
  const resumedB = await evaluate(`window.__t.fingerprint('canvas[data-dcw-session]', 240)`);
  check('animation resumes when reduced motion is lifted', resumedA !== resumedB, `${resumedA} -> ${resumedB}`);

  console.log('6. Blank new-session fallback');
  await evaluate(`window.__harness.remount('blank', 'zh', 'dark')`);
  await evaluate(`new Promise((r) => setTimeout(r, 380))`);
  const blank = await evaluate(`(() => {
    const c = document.querySelector('canvas[data-dcw-blank]');
    const stats = window.__t.canvasStats('canvas[data-dcw-blank]');
    const card = document.querySelector('[data-composer-card]').getBoundingClientRect();
    return { stats, hasSession: Boolean(document.querySelector('canvas[data-dcw-session]')), hasAnchor: Boolean(document.querySelector('[data-composer-overlay]')), card: { left: Math.round(card.left), top: Math.round(card.top), width: Math.round(card.width), height: Math.round(card.height) }, style: c ? { left: c.style.left, top: c.style.top, width: c.style.width, height: c.style.height } : null, position: c ? getComputedStyle(c).position : null };
  })()`);
  check('blank composer has no official overlay anchor in this state', blank.hasAnchor === false && blank.hasSession === false);
  check('blank fallback canvas is visible', blank.stats && blank.stats.display === 'block', JSON.stringify(blank.stats));
  check('blank fallback paints a frame', blank.stats && blank.stats.painted > 100, String(blank.stats?.painted));
  check('blank fallback is fixed and sits 160px above the card', blank.position === 'fixed' && Math.abs(parseFloat(blank.style.top) - (blank.card.top - 160)) <= 1 && Math.abs(parseFloat(blank.style.left) - blank.card.left) <= 1, JSON.stringify(blank.style));
  check('blank fallback matches card width and band + card height', Math.abs(parseFloat(blank.style.width) - blank.card.width) <= 1 && Math.abs(parseFloat(blank.style.height) - (blank.card.height + 160)) <= 1, JSON.stringify(blank.style));

  await evaluate(`window.__harness.remount('session', 'zh', 'dark')`);
  await evaluate(`new Promise((r) => setTimeout(r, 300))`);
  const afterBlank = await evaluate(`({ fallbackDisplay: window.__t.canvasStats('canvas[data-dcw-blank]')?.display, sessionPainted: window.__t.canvasStats('canvas[data-dcw-session]')?.painted, checked: window.__t.config()?.checked })`);
  check('session overlay takes over again after leaving blank', afterBlank.fallbackDisplay === 'none' && afterBlank.sessionPainted > 100, JSON.stringify(afterBlank));
  check('rain choice survived the remount', afterBlank.checked.join(',') === 'rain', afterBlank.checked.join(','));

  console.log('7. Reload persistence and English locale');
  await send('Page.reload', { ignoreCache: true });
  await waitFor('Boolean(window.__harness && window.__harness.ready)', 8000);
  await evaluate(installHelpers);
  await evaluate(`new Promise((r) => setTimeout(r, 220))`);
  const afterReload = await evaluate(`({ config: window.__t.config(), stored: localStorage.getItem('dsh.composerWeather.v1') })`);
  check('rain preference is restored on reload', afterReload.stored === 'rain' && afterReload.config?.checked?.join(',') === 'rain' && afterReload.config?.footer?.includes('当前：细雨'), JSON.stringify(afterReload));

  await evaluate(`window.__harness.remount('session', 'en', 'dark')`);
  await evaluate(`new Promise((r) => setTimeout(r, 220))`);
  const configEn = await evaluate(`window.__t.config()`);
  check('English locale renders Weather', configEn.title === 'Weather', configEn.title);
  check('English option labels are Snow and Rain', configEn.labels.join(',') === 'Snow,Rain', configEn.labels.join(','));
  check('English footer shows current Rain and saved state', configEn.footer.includes('Current: Rain') && configEn.footer.includes('Saved in this browser.'), configEn.footer);

  console.log('8. Teardown');
  await evaluate(`window.__harness.unmountAll()`);
  await evaluate(`new Promise((r) => setTimeout(r, 120))`);
  const afterUnmount = await evaluate(`({ session: Boolean(document.querySelector('canvas[data-dcw-session]')), blank: Boolean(document.querySelector('canvas[data-dcw-blank]')), config: Boolean(document.querySelector('[data-dcw-config]')) })`);
  check('unmounting removes every plugin surface', !afterUnmount.session && !afterUnmount.blank && !afterUnmount.config, JSON.stringify(afterUnmount));
  await evaluate(`window.__harness.disposePlugin()`);
  await evaluate(`new Promise((r) => setTimeout(r, 80))`);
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
