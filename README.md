# ManiaLab

A standalone browser practice tool. Open ManiaLab.html in Chrome, Edge, or a recent Firefox browser. No network or music is required.
The hosted source is in dist/ and can be served as static files.

Includes 34 generated practice families; 4�9-key generation; imported .osu and .osz mania maps (1�18 key modes); note and hold parsing; approximate overlapping pattern classification; range selection; hands/lane/tap/hold isolation; optional audio and metronome; retry, looping, adaptive rate, and local progress.

Adapted the upstream Web-Osu-Mania parser conventions and persisted settings schema/default keybinds from HecticKiwi/Web-Osu-Mania at revision 6735b28ff131586493d7c407b586f9e862c0e096 (MIT). The practice renderer and scorer are independent lightweight implementations, not the full upstream game runtime. Classification heuristics and grading are training estimates rather than official scoring.

Validation: 34 base pattern families generated and analyzed across 4K, 7K and 9K; raw chart, hold, SV and compressed OSZ fixture parsed; JavaScript syntax checks passed. Interactive browser timing has not been manually verified.