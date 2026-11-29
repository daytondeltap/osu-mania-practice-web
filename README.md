# ManiaLab — v0.2

An independent browser-based mania training workspace. [Play on GitHub Pages](https://daytondeltap.github.io/osu-mania-practice-web/).

## Features

- 34 generated pattern families, adjustable tempo, key mode and speed.
- Local .osu / .osz import, optional music, chart timeline and lane or hand isolation.
- Silent drills, automated visual preview, section loops, and adaptive rate.
- Reworked player with rate-scaled OD hit windows, queued per-lane input, separate long-note head/tail judgement, ScoreV2-style score/accuracy, real hit-error samples and unstable rate.
- Integrated timing-point/SV displacement rather than endpoint SV approximation.
- Animated receptor lighting, press/release easing, hit pulses, four note shapes, color palettes, customizable widths, upscroll, and compact HUD.
- Primary/secondary keybinds and gamepad input, local settings and practice history.

## Run

The root is a static site. GitHub Pages deploys it automatically from main using the existing workflow. For local development, serve the root with any static HTTP server.

## Credits

Adapted MIT-licensed mechanics and settings conventions from [HecticKiwi/Web-Osu-Mania](https://github.com/HecticKiwi/Web-Osu-Mania), Danny Duong, revision 6735b28ff131586493d7c407b586f9e862c0e096. See LICENSE-upstream.txt. The renderer, practice runtime, drill generator, and workbench are original and do not include third-party skin assets. This is a practice tool, not an official osu! score submission client.

## Regression checks

Run `npm test` with Node.js 20+; no package installation is required. The suite covers key-input queues, long-note heads/releases, playback-rate timing windows, integrated SV, and 102 generated chart playback fixtures.
