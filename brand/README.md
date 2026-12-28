# The qq brand

[![Cocoa the quokka plants the qq flag at the summit.](share.png)](share.svg)

**A general-purpose language for coding agents.** The goal is less time from edit to tested code, with fewer tokens along the way.

Write **qq** in lowercase. Show a working program, what it prints and where to try it. When quoting a benchmark, say what the program did and link to [the results](https://qq-lang.com/benchmarks/).

## The mark

<a href="qq.svg"><img src="qq.svg" alt="qq" width="108"></a> &nbsp;&nbsp;&nbsp; <a href="qq-quokka.svg"><img src="qq-quokka.svg" alt="Cocoa waving over the qq mark" width="113"></a>

Use [the two q’s](qq.svg) at small sizes. They share an arrow. Keep the gap open and the proportions intact. The standalone SVG switches colour on dark backgrounds. The [README mark](qq-quokka.svg) includes Cocoa. Both files also live in the [compiler repository](https://github.com/qq-core/qq/tree/main/.github).

## Cocoa the quokka

| [At the summit](pack.svg) | [Reading](reader.svg) | [With the sign](quokka.svg) | [Waving](wave.svg) | [At the keyboard](terminal.svg) |
| --- | --- | --- | --- | --- |
| <img src="pack.svg" width="156" alt="Planting the flag"> | <img src="reader.svg" width="92" alt="Reading a handbook"> | <img src="quokka.svg" width="112" alt="Holding the qq sign"> | <img src="wave.svg" width="120" alt="Waving hello"> | <img src="terminal.svg" width="180" alt="Pressing Enter"> |

Keep the face, paws and props in view. Cocoa’s fur is `#895742` and the outline is `#1C2224`. The homepage positions Cocoa and the [landscape](alpine.svg) on the same 1600 × 510 scene. The forest extends beyond both edges for wide displays. The build [changes the colours](night.cjs) for dark mode.

The [ferry](ferry.svg) appears on the ticket in the [memory safety example](https://qq-lang.com/safety/). [Dead Shift](../dead-shift/) uses the [courtyard](dead-shift/court.jpg) and three pixel icons for [mint zombies](dead-shift/zombie.svg), [moon gravity](dead-shift/moon.svg) and [rapid fire](dead-shift/shells.svg).

The [Built with qq thumbnails](examples/) show the orbit simulation, terrain route and flame graph from the [live examples](https://qq-lang.com/?example=links).

## Type and colour

Use [IBM Plex Sans](ibmplexsans.woff2) for headings, controls and prose. Use [IBM Plex Mono](ibmplexmono.woff2) for code, commands and versions. Keep the [Sans](ibmplexsans-OFL.txt) and [Mono](ibmplexmono-OFL.txt) licences with the fonts.

| Use | Light | Dark |
| --- | --- | --- |
| Page and editor | `#FFFAF0` | `#11221E` |
| Headings | `#10362E` | `#FAF6E4` |
| Text | `#172E29` | `#E7E7D9` |
| Notes | `#565F59` | `#B6C4B8` |
| Links and headline accent | `#116B52` | `#92DFB9` |
| Run | `#126C50` | `#93DDB8` |
| Get started | `#FFCA51` | `#FFCA51` |

Use the [shared CSS variables](../src/site.css) and [icons](../src/icons.cjs). Keep labels and values legible without relying on colour.

## Link previews

[share.svg](share.svg) is the self-contained 1200 × 630 master for the homepage. Open it in a browser, wait for IBM Plex Sans to load and export the full frame at 1× to [share.png](share.png).

Other pages use the headings and layout in [cards.cjs](cards.cjs), the [illustrations](scenes.svg) and Cocoa’s SVGs. From the repository root, render the cards with the same Playwright and Chromium paths as the [browser checks](../README.md).

```sh
node brand/cards.cjs /path/to/playwright /path/to/chromium
```

The renderer writes standalone SVGs to `tmp/cards/`. Commit the [PNGs](cards/) with any changes to their sources. The site build publishes one image beside each page.
