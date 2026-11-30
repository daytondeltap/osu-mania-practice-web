# ManiaLab — v0.3

An independent browser-based mania training tool. [Play on GitHub Pages](https://daytondeltap.github.io/osu-mania-practice-web/).

## Features

- 34 generated pattern families, adjustable tempo, subdivisions, key mode and speed.
- Local .osu / .osz import, optional music, chart timeline and lane or hand isolation.
- Silent drills, watch mode, section loops, and adaptive speed.
- Rate-scaled OD hit windows, per-lane input queues, independent long-note head and tail judgement, weighted score/accuracy, real timing samples, KPS and unstable rate.
- Timing-point/SV displacement integration and gradual media clock sync.
- Default lane widths derived from the upstream 1K–18K profile; responsive automatic and manual sizing.
- Separate bar thickness (0.4 × lane width by default), shape scale, note outlines, centered non-bar targets, leading-edge bar alignment, and shape-specific hold widths.
- Cached procedurally drawn note sprites, animated receptor lighting, configurable stage and HUD geometry, four skins, palettes and a live settings preview.
- Compact list/grid pattern browser, persistent settings, primary/secondary bindings and local progress.

## Three improvement passes

1. **Engine and geometry:** adapted the reference's numeric layout rules, hit target anchoring, lane width table and shape dimensions. Cached note sprites; optimized scoring statistics and clock correction.
2. **UI and configuration:** live animated geometry preview, sliders, independently configurable bar/shape size, target opacity, stage positioning, and grid/list and filter controls.
3. **Validation and refinement:** regression tests for placement, timing, KPS and sprite caching; rendered all four note styles to check their geometry, corrected edge cases and refined responsive HUD sizing.

## Run

The root is a static site. GitHub Pages deploys it automatically from main using the existing workflow. For local development, serve the root with any static HTTP server.

Run `npm test` on Node.js 20+ (no package installation required).

## Credits

Adapted MIT-licensed numerical mechanics and settings conventions from [HecticKiwi/Web-Osu-Mania](https://github.com/HecticKiwi/Web-Osu-Mania), Danny Duong, revision 6735b28ff131586493d7c407b586f9e862c0e096. See LICENSE-upstream.txt. The practice renderer and workbench use independent artwork; no external skin assets or proprietary interface are copied. The static practice runtime is a portable adaptation rather than a bundle of the upstream PixiJS/React game.
