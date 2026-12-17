# Changelog

## [0.1.2] - 2026-12-17

### Added

- **Real active-session evidence for DSH `0.3.0-rc.2`:** verified the official `conversation.input.overlay` path in an isolated real DSH Web profile (seeded preview workspace + local OpenAI-compatible mock model). Captured real snow/rain light/dark screenshots and two 3.2-second GIFs in `docs/media/`, plus [docs/VERIFICATION.md](docs/VERIFICATION.md) with environment and result details.
- Storefront assets: `docs/icon-180.png` (raster 180×180 tile) and `screenshots.json` listing the four real active-session screenshots.
- npm distribution metadata: package is public (`private` removed) so `dsh plugin ... add dsh-composer-weather` and storefronts can use the registry.

### Changed

- README hero now opens with the real snow/rain GIFs, a concise “what it is / what it deliberately isn't” positioning, npm-first install choices and the actual verification scope; English README mirrors it.
- Version `0.1.2`; test/docs checks extended for the new media, icon, screenshots declaration and verification record.

### Verified

- Real DSH Web active conversation: Canvas 774×260 in the official overlay anchor, card `isolation: isolate`, Canvas `z-index:-1`, toolbar row/dock `auto`; no blank fallback; real Plugins card switch to rain persisted and repainted; dark/light host attribute repaint; zero runtime exceptions / console errors / warnings.
- Still not separately tested: Desktop / Electron UI, DSH versions other than `0.3.0-rc.2`, real third-party model APIs in the live session (local mock used), long-running power and low-end GPU frame rate.

## [0.1.1] - 2026-12-16

### Fixed

- **Session stacking:** replaced the fragile `:last-child` toolbar rule with an isolated composer-card stacking context and a `z-index: -1` weather Canvas. The card's real `row` + `dock` structure is now reproduced in the harness and covered by composited screenshot pixel checks: both rows paint above the snow layer.
- **Real frost caching:** the complete corner frost texture is rasterized once per geometry, radius, DPR and theme into an offscreen canvas. Animation frames only blit that texture plus the changing snow/rain; settled dark snow no longer redraws frost vectors. DPR changes now invalidate geometry and the cache.
- **Blank-home layering:** removed the app-wide `shell.overlay` fixed Canvas. The fallback now mounts through the official `conversation.hero.frame` HOC only on the blank home: the sky band is a mirrored background Canvas behind all conversation content, while the local Canvas is portaled into the card, clipped to the card region, above its background and below its controls. Host layout observers keep both layers aligned; everything unmounts when a Session starts or the view leaves.
- **Config contrast:** weather descriptions and the saved/failure status now use `--dsw-alias-label-secondary`, meeting WCAG AA 4.5:1 on both themes (verified against harness tokens and real DSH light theme).
- **Lost observer work outside the blank home:** the fallback's DOM observer, resize observers and engine exist only while `hero === true`; a Session has only the official overlay engine.

### Added

- Static, theme-aware snow and rain swatches on the weather picker cards, so the choices can be compared without leaving Plugins.
- Regression coverage for composited row/dock pixels, cached frost draw counts, the real `row` + `dock` DOM order, visibility and off-screen pause/resume, render-rate cap, live theme palette changes, WCAG contrast, failed `localStorage.setItem`, invalid stored values, blank-home layout shifts, and post-unmount frame silence (67 browser checks).
- English README, design notes, CI workflow, issue templates, contributing guide and this changelog.

### Changed

- Removed the unused `@deepseek-ai/dsh-client-ui-layout` client injection; the hero frame comes from `@deepseek-ai/dsh-client-ui-conversation`.
- Manifest version bumped to `0.1.1`.

## [0.1.0] - 2026-12-16

- First public release: restrained snow and fine rain above the DSH `0.3.0-rc.2` composer; picker on the bundle page; light/dark palettes; reduced-motion still frames; local persistence; bilingual metadata.
