# Composer weather · 输入框天气

[中文](README.md) | **English**

[GitHub](https://github.com/moonmoonCL/dsh-composer-weather) · [Releases](https://github.com/moonmoonCL/dsh-composer-weather/releases) · [npm](https://www.npmjs.com/package/dsh-composer-weather) · [Issues](https://github.com/moonmoonCL/dsh-composer-weather/issues) · [CHANGELOG](CHANGELOG.md) · [Design notes](docs/DESIGN.md)

> Not a theme, not a forecast, not a game. Just a small, quiet weather band about 160px above the DSH composer: **fine snow (default) or fine rain only**.

**Current version: `v0.1.2`** · Target host: DeepSeek Harness `0.3.0-rc.2` (`engines.dsh: ^0.3.0-rc.2`) · Package / bundle: `dsh-composer-weather` · Unofficial MIT community plugin

This project authorizes [DSH Plugin](https://dsh-plugin.org/) to list this repository and display its plugin information on that site.

## See it in motion

| Fine snow (default) | Fine rain |
| --- | --- |
| ![Real DSH conversation: fine snow above the composer](docs/media/snow.gif) | ![Real DSH conversation: fine rain above the composer](docs/media/rain.gif) |

*These 3.2-second GIFs were recorded from a **real DSH `0.3.0-rc.2` conversation page** (isolated profile, local mock model endpoint, Web/Chromium 1440×757 viewport), cropped to the composer area. They are not offline harness renders and contain no real user data.*

Real static screenshots (snow / rain × light / dark): [snow light](docs/media/active-session-snow-light.png) · [rain light](docs/media/active-session-rain-light.png) · [snow dark](docs/media/active-session-snow-dark.png) · [rain dark](docs/media/active-session-rain-dark.png). Offline harness config preview: [weather picker, light](docs/preview-config-light.png). Full validation record: [docs/VERIFICATION.md](docs/VERIFICATION.md).

## Install

In DeepSeek Harness open **Plugins → Add plugin** and use either:

```text
dsh-composer-weather                 # npm package name (v0.1.2)
https://github.com/moonmoonCL/dsh-composer-weather
```

Or download `dsh-composer-weather-0.1.2.tgz` from the Release and select it in **Add plugin**.

Web CLI:

```sh
dsh plugin --profile web add dsh-composer-weather
# or install from GitHub:
dsh plugin --profile web add github:moonmoonCL/dsh-composer-weather
```

Confirm and enable **Composer weather / 输入框天气**. It shows immediately, with fine snow by default; there is no seasonal or expiry window. On Desktop, prefer the in-app **Plugins → Add plugin** flow.

## Switch weather

1. Open **Plugins → Composer weather**.
2. In the **Weather** card below the README, choose **Snow** or **Rain**. Each choice has a static, theme-aware swatch. The change applies immediately and is saved in this browser's `localStorage` (`dsh.composerWeather.v1`).
3. If saving fails, the choice still applies on this page and the card says it was not saved. An invalid stored value falls back to Snow. Turning the bundle off removes the effect; enabling again restores the last saved choice.

Weather is the only setting. There are no composer buttons or hover controls.

## What it does — and deliberately doesn't

- **Above the composer only:** a local band about 160px tall, matching the composer card's width. It does not reserve page height, lower transcript opacity, or change the host theme, layout, borders, controls or fonts.
- **Fine snow:** sparse drifting dust, a breathing 1–3px snow ridge, fast-settling local deposits (capped at 4.6px), and fern-like frost in two corners.
- **Fine rain:** thin diagonal streaks, tiny expanding rings where drops meet the top edge, and a faint wet highlight. No snow cap, no puddle, no storm.
- **Dark / light themes:** follows DSH's `data-ds-dark-theme`; config descriptions and status meet WCAG AA 4.5:1 in both themes.
- **Ambient and input-safe:** never reads draft or conversation text, never reacts to sends or Enter, never captures keyboard, mouse, wheel or clicks; no sound and no network requests.
- **Reduced motion:** under `prefers-reduced-motion: reduce` it paints representative still frames only.
- **Throttling choices, not a power-use claim:** pauses when hidden or offscreen; DPR ≤ 2; ~60fps cap; the complete frost texture is cached offscreen per geometry, radius, DPR and theme and only blitted on frames. Long-running power and low-end GPU frame rate were not measured.

## How it attaches in DSH

- **Session / selected-workspace composer:** official `conversation.input.overlay` slot inside `[data-composer-overlay]`. The card uses `isolation: isolate`; the Canvas sits at `z-index: -1`, above the card background and below text, the real toolbar row and the trailing dock.
- **Blank home:** the official overlay anchor is absent. The plugin uses the official `conversation.hero.frame` HOC (`hero === true` only). The local Canvas is portaled into the card and clipped to the card region; a second mirrored sky Canvas sits behind all conversation content in an isolated background layer. Two `ResizeObserver`s follow layout changes; everything unmounts when a Session starts or the view leaves.
- Web / Chromium rendering only. Re-check these host contracts after DSH upgrades.

## What has been verified

- **Automated:** `npm test` runs manifest/static checks and **67 headless-Chrome integration checks**; GitHub Actions runs the same tests and `npm pack --dry-run` on Ubuntu.
- **Real DSH `0.3.0-rc.2` on 2026-12-17 in an isolated temporary profile:**
  - **Active-session page verified live:** after sending a message and receiving a local mock assistant reply through the real UI, the Canvas was mounted in the official overlay slot (774×260, 160px above the card plus the card height). The card had `isolation: isolate`, Canvas `z-index:-1`, and `row` / `dock` stayed at `auto`; no blank-home fallback remained.
  - Real Plugins card switch to Rain updated `localStorage=rain` and the status line; returning to the active conversation repainted rain and rings. Light/dark repaint worked. No runtime exceptions, console errors or warnings.
  - A separate blank-home profile verified the card-clipped local Canvas, background sky layer and layering below hero content; switching to Rain persisted and repainted.
- **Not separately verified:** the DSH Desktop / Electron window, other host versions such as `0.3.0-rc.3`, a real third-party model API end-to-end (the live session used a local mock model endpoint, not a model-quality test), other DSH locales, mobile, long-running power or low-end GPU frame rate.
- UI copy is Chinese and English; other DSH locales fall back to English. Preferences stay in one browser.

See [docs/VERIFICATION.md](docs/VERIFICATION.md) for environments, evidence and limits.

## Development and checks

```sh
npm test                       # static validation + headless Chrome integration suite
node test/validate.mjs         # manifest, resources and static boundaries only
node test/browser-test.mjs     # offline harness browser regression only
```

Chrome / Chromium is required; override it with `CHROME_PATH`. `test/harness.html` and `test/vendor/` are test-only and not published in the package or installed into a DSH profile. See [CONTRIBUTING.md](CONTRIBUTING.md), [CHANGELOG.md](CHANGELOG.md) and [docs/DESIGN.md](docs/DESIGN.md).

## Files

| File | Purpose |
| --- | --- |
| `index.js` | Empty Host entry that lets the Loader mount the Client bundle |
| `client.js` | Weather engine, cached frost layer, theme, preference, slots and config card |
| `cordis.patch.yml`, `package.json` | Host patch row; bundle / Client manifest, version, exports, packed files |
| `locale/zh.json`, `locale/en.json` | Plugin list and detail title/description |
| `icon.svg`, `docs/icon-180.png` | Original 36×36 vector icon and 180×180 storefront tile |
| `screenshots.json` | Storefront declarations for four real conversation screenshots |
| `docs/media/` | Real-session snow/rain GIFs and light/dark screenshots |
| `docs/VERIFICATION.md`, `docs/DESIGN.md` | Real validation record; design and source notes |
| `test/` | Static validation, offline harness and browser regression (not published) |

## License

MIT (see [LICENSE](LICENSE)). Implementation, icon, copy and tests are original; community projects consulted during research are listed in [docs/DESIGN.md](docs/DESIGN.md#来源与原创边界).
