# ManiaLab — v0.4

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

## Metronome and Beatmap Cropper (v0.4)

- Configurable Web Audio beat scheduling: follow the chart and its BPM changes, or fix the audible click tempo at 30–400 BPM. Supports quarter, eighth, triplet and sixteenth note subdivisions, accents, tap tempo, click volume, and a test preview. Clicks stop when paused or exiting.
- Cropper: import local mania maps, play full charts or choose exact start/end times. Drag the overview or note view; zoom, pan, beat-snap and inspect original note timestamps and long-note lengths.
- Set playback to 25–200%, or convert a target BPM at the beginning of the selection into a playback percentage. Original BPM changes remain proportional. A fixed click tempo may be independent of playback.
- Complete or trim crossing holds, practice isolated lanes or hands, listen to imported song audio, and save named selections locally by chart fingerprint without editing the original map.
- Single attempts, fixed rep counts, continuous loops, and consecutive-accuracy mastery mode. Adjustable rest and auto-repeat cancellation; per-rep accuracy/speed, session progress, and optional adaptive speed.

### 0.4.1 — Smoother playback
- Native-refresh gameplay, frame-budget-aware optional effects and device-aware backing resolution. Manual Performance mode forces lightweight rendering.
- Cached canvas dimensions, note sprites and receptor gradients; stable, throttled HUD nodes and compositor-friendly progress.
- Deadline-aware judgement queues, no autoplay event allocation for manual sessions, and indexed note-window queries for larger imported maps.
- Enable Settings → Play → FPS counter for rolling frame-time p95 and spike counts (past 120 frames). These are browser frame intervals, not measured keyboard input latency.

### 0.5.0 — Training tools
Open **Training tools** from Patterns or Beatmap Cropper. Six deterministic practice modes:
- **BPM ladder:** select start/goal BPM, increment, accuracy target and consecutive passes. Missed targets hold the current BPM; mastering the goal completes the ladder.
- **Weak section replay:** actual note-time judgements rank four-second playback passages; crossing holds remain intact. Diagnostic run → focus repetitions → full retest. Any imperfect manual run also offers a direct three-repetition focus action.
- **Pattern chain:** store and reorder up to 16 patterns with a common tempo/subdivision/block size, continuous transitions.
- **Endurance:** 30 seconds–10 minutes, single pattern or chain rotation, exact duration.
- **Hand isolation:** left/right, odd-mode center lane or individual lane; supports current cropped map, keeping physical columns and timing.
- **Pattern editor:** tappable, keyboard-navigable grid, taps and variable-length holds, repeats, local draft, example fill and undo. Chain, endurance, isolation and editor sessions include Watch mode.

All modes use the same judgement, rendering, metronome and input path as normal practice. No AI or external services.

### 0.5.1 — Practice speed correction
Playback percentage now scales the song clock and on-screen note movement together. Note spacing stays unchanged at a fixed chart time; the separate scroll speed setting still controls visual spacing. Works with constant scroll and beatmap SV.

### 0.5.2 — Tempo-only practice speed
Practice speed now changes the tempo of actual song audio, note timing, and chart-following metronome together, leaving the selected visual scroll speed unchanged. At 50% speed, note gaps and hold lengths double visually; at 200%, they halve. Audio playback retains pitch where supported, including crop listening, repeat and resume. Song audio requires an imported beatmap containing audio.
