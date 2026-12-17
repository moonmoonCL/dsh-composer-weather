import { readFileSync, existsSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(resolve(root, rel), 'utf8');
const json = (rel) => JSON.parse(read(rel));
let passed = 0;
const failures = [];

function check(name, condition, detail = '') {
  if (condition) {
    passed += 1;
  } else {
    failures.push(`${name}${detail ? ` — ${detail}` : ''}`);
  }
}

const pkg = json('package.json');
check('package name', pkg.name === 'dsh-composer-weather', pkg.name);
check('version is 0.1.x', /^0\.1\.\d+$/.test(pkg.version), pkg.version);
check('type module', pkg.type === 'module');
check('license declared', pkg.license === 'MIT');
check('engines.dsh accepts the running version line', pkg.engines?.dsh === '^0.3.0-rc.2', pkg.engines?.dsh);
check('bundle patch declared', pkg.dsh?.bundle?.patch === './cordis.patch.yml');
check('client platform is web', pkg.dsh?.client?.platform === 'web');
check('client loads immediately', pkg.dsh?.client?.immediately === true);
for (const dep of ['@deepseek-ai/dsh-client-locale', '@deepseek-ai/dsh-client-ui-conversation', '@deepseek-ai/dsh-client-ui-plugin-manager']) {
  check(`client inject lists ${dep}`, pkg.dsh?.client?.inject?.includes(dep));
}
check('client no longer injects the unused ui-layout package', !pkg.dsh?.client?.inject?.includes('@deepseek-ai/dsh-client-ui-layout'));

for (const exportKey of ['.', './client', './locale/*.json', './icon', './package.json']) {
  check(`exports has ${exportKey}`, Object.hasOwn(pkg.exports ?? {}, exportKey));
}
for (const file of ['index.js', 'client.js', 'cordis.patch.yml', 'locale/en.json', 'locale/zh.json', 'icon.svg', 'LICENSE', 'README.md', 'README.en.md', 'CHANGELOG.md', 'CONTRIBUTING.md', 'docs/DESIGN.md', 'docs/VERIFICATION.md', 'docs/icon-180.png', 'docs/icon-180.svg', 'docs/media/snow.gif', 'docs/media/rain.gif', 'docs/media/active-session-snow-light.png', 'docs/media/active-session-rain-light.png', 'docs/media/active-session-snow-dark.png', 'docs/media/active-session-rain-dark.png', 'screenshots.json', '.github/workflows/test.yml', '.github/ISSUE_TEMPLATE/bug_report.yml', '.github/ISSUE_TEMPLATE/feature_request.yml']) {
  check(`required resource ${file} exists`, existsSync(resolve(root, file)));
}
for (const entry of ['index.js', 'client.js', 'cordis.patch.yml', 'locale/*.json', 'icon.svg', 'docs', 'screenshots.json', 'README.md', 'README.en.md', 'CHANGELOG.md', 'LICENSE']) {
  check(`files includes ${entry}`, pkg.files?.includes(entry));
}
for (const file of ['index.js', 'client.js']) {
  const result = spawnSync(process.execPath, ['--check', resolve(root, file)], { encoding: 'utf8' });
  check(`node --check ${file}`, result.status === 0, result.stderr.trim().split('\n')[0]);
}

const patch = read('cordis.patch.yml');
check('patch ids the row composer-weather', /^\s*-\s*id:\s*composer-weather\s*$/m.test(patch));
check('patch names the package dsh-composer-weather', /^\s*name:\s*dsh-composer-weather\s*$/m.test(patch));
check('patch inserts into the loader', /^-\s*insert:/m.test(patch));

const host = read('index.js');
check('Host half exports apply', /export\s+function\s+apply\s*\(/.test(host));

const client = read('client.js');
check('client module id equals the package name', client.includes("id: 'dsh-composer-weather'"));
check('client uses only snow and rain', /return value === 'snow' \|\| value === 'rain' \? value : null/.test(client));
check('client does not read the draft', !/\buseInput\b|data-composer-input|innerText|\.textContent(?!\s*=)/.test(client));
check('client has no network calls', !/\bfetch\s*\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon/.test(client));
check('client has no pointer / keyboard / wheel / click handlers', !/onPointer|onMouse|onKey|onWheel|onClick|addEventListener\(['"](key|pointer|mouse|wheel|click)/.test(client));
check('client registers conversation.input.overlay', client.includes("ctx.slots.inject('conversation.input.overlay'"));
check('client registers bundle config keyed by package name', client.includes("key: PACKAGE") && client.includes("ctx.slots.inject('plugins.bundle.config'"));
check('client registers the blank-home fallback through conversation.hero.frame', client.includes("ctx.slots.inject('conversation.hero.frame'") && client.includes('function HeroWeatherFrame'));
check('client no longer registers an app-wide shell.overlay', !client.includes("ctx.slots.inject('shell.overlay'"));
check('configurable weather is persisted locally', client.includes("localStorage.setItem(STORAGE_KEY, valid)"));
check('reduced-motion preference is respected', client.includes("window.matchMedia('(prefers-reduced-motion: reduce)')"));
check('visibility is respected', client.includes("document.addEventListener('visibilitychange'"));
check('DPR is capped at 2', /Math\.min\(window\.devicePixelRatio \|\| 1, 2\)/.test(client));
check('no external assets are loaded by the client', !/https?:\/\//.test(client));
check('card isolation and canvas z-index replace the toolbar :last-child hack', client.includes('[data-composer-card]:has([data-dcw-session])') && client.includes('isolation: isolate') && client.includes('zIndex: -1') && !client.includes('> :last-child'));
check('frost is cached as an offscreen layer and blitted', client.includes('function paintFrostLayer') && client.includes('function ensureFrostLayer') && client.includes('ctx.drawImage(frostLayer') && !client.includes('function renderFrost'));
check('blank home uses a card portal and a mirrored background sky canvas', client.includes('createPortal') && client.includes("'data-dcw-blank-session'") && client.includes("'data-dcw-blank-sky'") && client.includes('skyCanvas') && client.includes('mirrorSky'));
check('blank local layer is clipped below the sky band', client.includes('clipPath: `inset(${BAND}px 0 0 0)`'));
check('config descriptions and footer use the AA secondary label token', /\.dcw-option-desc\s*\{[^}]*var\(--dsw-alias-label-secondary/.test(client) && /\.dcw-config-foot\s*\{[^}]*var\(--dsw-alias-label-secondary/.test(client) && !/\.dcw-config-foot\s*\{[^}]*label-tertiary/.test(client));
check('config includes static weather swatches', client.includes('function WeatherSwatch') && client.includes('className: \'dcw-swatch\'') && client.includes('h(WeatherSwatch, { kind: option.value })'));
check('browser harness reproduces the real row then dock order', /data-harness-toolbar[\s\S]*?data-harness-dock/.test(read('test/harness.js')));
check('browser tests assert composited pixels, caching, pause/resume and storage failures', ['Page.captureScreenshot', 'stroke === 0', 'fillRect === 0', 'visibilitychange', 'IntersectionObserver', 'localStorage.setItem', 'stays above', 'conversation.hero.frame'].every((needle) => read('test/browser-test.mjs').includes(needle)));
check('CHANGELOG records the current version', read('CHANGELOG.md').includes(`## [${pkg.version}]`));
check('READMEs and manifest agree on version', read('README.md').includes(`v${pkg.version}`) && read('README.en.md').includes(`v${pkg.version}`) && read('docs/VERIFICATION.md').includes('0.3.0-rc.2'));
check('README leads with real active-session GIF evidence, not harness renders', read('README.md').includes('](docs/media/snow.gif)') && read('README.md').includes('](docs/media/rain.gif)') && /真实 DSH/.test(read('README.md')) && read('README.en.md').includes('](docs/media/snow.gif)'));
check('README keeps clear unofficial-community and unverified-scope statements', read('README.md').includes('非官方 MIT 社区插件') && read('README.md').includes('仍未单独验收') && read('README.en.md').includes('Unofficial MIT community plugin') && read('README.en.md').includes('Not separately verified'));
check('verification record discloses mock model and active-session checks', read('docs/VERIFICATION.md').includes('mock 模型') && read('docs/VERIFICATION.md').includes('有会话页面（本次新增）') && read('docs/VERIFICATION.md').includes('conversation.input.overlay'));
const screenshots = json('screenshots.json');
check('screenshots.json declares 1-8 relative real screenshots', Array.isArray(screenshots) && screenshots.length === 4 && screenshots.every((entry) => typeof entry === 'string' && !entry.startsWith('/') && !entry.includes('..') && existsSync(resolve(root, entry)) && entry.includes('active-session-')));
for (const media of ['docs/media/snow.gif', 'docs/media/rain.gif']) {
  const bytes = readFileSync(resolve(root, media));
  check(`${media} is a non-empty GIF89a animation asset`, bytes.length > 20 * 1024 && bytes.length < 1024 * 1024 && bytes.subarray(0, 6).toString('ascii') === 'GIF89a', `${bytes.length} bytes`);
}
const iconPng = readFileSync(resolve(root, 'docs/icon-180.png'));
check('storefront tile is a 180x180 PNG', iconPng.subarray(1, 4).toString('ascii') === 'PNG' && iconPng.readUInt32BE(16) === 180 && iconPng.readUInt32BE(20) === 180);
check('package is ready for public npm publication', pkg.private !== true && /^\d+\.\d+\.\d+$/.test(pkg.version));
check('CI runs npm test on pushes and pull requests', /npm test/.test(read('.github/workflows/test.yml')) && /pull_request/.test(read('.github/workflows/test.yml')));

const zh = json('locale/zh.json');
const en = json('locale/en.json');
for (const [name, locale] of [['zh', zh], ['en', en]]) {
  check(`${name} meta title`, typeof locale.meta?.title === 'string' && locale.meta.title.length > 0);
  check(`${name} meta description`, typeof locale.meta?.description === 'string' && locale.meta.description.length > 20);
}
check('zh title is the agreed name', zh.meta.title === '输入框天气', zh.meta.title);
check('en title is sentence case', en.meta.title === 'Composer weather', en.meta.title);
check('en description mentions both weathers', /snow/i.test(en.meta.description) && /rain/i.test(en.meta.description));
check('zh description mentions both weathers', zh.meta.description.includes('细雪') && zh.meta.description.includes('细雨'));

const icon = read('icon.svg');
check('icon is 36×36 artwork', /<svg[^>]*width="36"[^>]*height="36"[^>]*viewBox="0 0 36 36"/.test(icon));
check('icon is self-contained', !/<script|<style|<foreignObject|<image|href=|url\(['"]?http/i.test(icon));
check('icon has no animation or text', !/<animate|@keyframes|<text/i.test(icon));
const svgBytes = statSync(resolve(root, 'icon.svg')).size;
check('icon below 256 KiB', svgBytes < 256 * 1024, `${svgBytes} bytes`);

if (failures.length > 0) {
  console.error(`validate: ${passed} checks passed, ${failures.length} failed`);
  for (const failure of failures) console.error(`  FAIL  ${failure}`);
  process.exit(1);
}
console.log(`validate: ${passed} checks passed`);
