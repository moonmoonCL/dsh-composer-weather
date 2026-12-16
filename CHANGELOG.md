# Changelog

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
