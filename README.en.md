# Composer weather · 输入框天气

[中文](README.md) | **English**

A small, restrained patch of ambient weather above the DeepSeek Harness composer. The current release offers **Snow (default)** and **Rain**, appears as soon as the plugin is enabled, and is decoration only.

[GitHub](https://github.com/moonmoonCL/dsh-composer-weather) · [Releases](https://github.com/moonmoonCL/dsh-composer-weather/releases) · [Issues](https://github.com/moonmoonCL/dsh-composer-weather/issues)

> Package / bundle: `dsh-composer-weather` · Host patch row id: `composer-weather` · Version: `0.1.1`  
> Target host: DeepSeek Harness `0.3.0-rc.2` (`engines.dsh: ^0.3.0-rc.2`)

## Preview

The screenshots below load the real `client.js` inside an offline harness that mirrors the DSH `0.3.0-rc.2` composer DOM. They are not live DSH screenshots.

| Snow · dark | Rain · dark |
| --- | --- |
| ![Snow dust, thin snow rim and two corner frosts](docs/preview-snow-dark.png) | ![Fine slanted rain streaks and tiny rings on the top rim](docs/preview-rain-dark.png) |
| **Snow · light** | **Weather picker · light** |
| ![Snow in the light theme](docs/preview-snow-light.png) | ![Weather picker with Snow and Rain choices and static swatches](docs/preview-config-light.png) |

## What it does

- **Local band only:** about 160px above the composer, matching the composer card width. It does not reserve page height, cover text or restyle host surfaces, controls or fonts.
- **Snow:** sparse drifting dust, a breathing 1–3px snow rim, fast-settling local deposits (capped at 4.6px), and fine fern-like frost with soft haze in the top-right and bottom-left corners.
- **Rain:** thin slanted streaks, tiny expanding rings where drops meet the top rim, and a faint wet highlight along that rim. No snow cap, no puddle, no storm.
- **Ambient only:** no draft access, no keyboard/pointer/wheel interception, no send/Enter response, no hover buttons, no sound and no network requests.
- **Theme aware:** follows DSH dark/light attributes; `prefers-reduced-motion` draws representative still frames.
- **Frugal rendering:** pauses when hidden or offscreen; DPR capped at 2; animation limited to about 60fps. The complete frost texture is cached offscreen per geometry, radius, DPR and theme and only blitted on animation frames.
- **On by enabling:** no expiry date, no seasonal switching. The picker is on the bundle page and its choice persists in this browser's `localStorage`.

## Install

In DeepSeek Harness open **Plugins → Add plugin** and enter:

```text
https://github.com/moonmoonCL/dsh-composer-weather
```

Or use the DSH CLI:

```sh
dsh plugin --profile web add github:moonmoonCL/dsh-composer-weather
```

You can also download the `.tgz` from the [v0.1.1 Release](https://github.com/moonmoonCL/dsh-composer-weather/releases/tag/v0.1.1) and select it in **Add plugin**.

Then confirm and enable **Composer weather / 输入框天气**.

## Switch weather

1. Open **Plugins → Composer weather**.
2. In the **Weather** card below the README, choose **Snow** or **Rain**. The static swatches show the difference without leaving the page; the choice applies immediately and is stored under `dsh.composerWeather.v1`.
3. Turning the bundle off removes the weather completely. Re-enabling it restores the last saved choice (Snow by default).

## Integration and limitations

- **Session composers** use DSH's official `conversation.input.overlay` slot. The Canvas sits in the card's isolated stacking context at `z-index:-1`: above the background, below text and the real toolbar `row` and trailing `dock`.
- **Blank new-session home** has no official overlay anchor in `0.3.0-rc.2`. It uses the official `conversation.hero.frame` HOC (`hero: true` only on the blank home): the local Canvas is portaled into the card and clipped to the card region, while a mirrored background Canvas paints the sky band behind all conversation content. Both layers follow host layout observers and unmount when a Session starts or the view leaves.
- **Verification scope:** the blank home, plugin list, bundle config, persistence and real light-theme colors were exercised in an isolated real DSH `0.3.0-rc.2` profile. The official session-overlay path is covered by host-source checks, the offline harness and composited pixel assertions, but has not yet been visually confirmed inside a real active-session page.
- Web/Chromium only (DSH Desktop is Electron). Long-session power use and low-end GPU frame rates are not measured. Preferences are local to one browser. UI copy is available in Chinese and English; other DSH locales fall back to English.
- Only Snow and Rain ship. Research concepts such as petals, autumn leaves, mist or sunlight are not part of the plugin.

## Privacy

No network access, no reading of drafts or conversation text, no telemetry and no history changes. The plugin only reads the composer card geometry/radius and the DSH theme attribute to align and color itself. The locally stored weather choice is the only persistence.

## Development

```sh
npm test
```

This runs manifest/static checks plus a headless Chrome integration suite against the real `client.js` in the offline harness. Chrome/Chromium is required; override its path with `CHROME_PATH`. See [CONTRIBUTING.md](CONTRIBUTING.md), [CHANGELOG.md](CHANGELOG.md) and [design notes](docs/DESIGN.md).

## License

MIT. The weather implementation, icon, copy and tests are original to this project; see [design notes](docs/DESIGN.md#来源与原创边界) for the community projects consulted during research.
