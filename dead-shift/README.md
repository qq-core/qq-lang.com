# Dead Shift

Survive five waves in a crumbling fortress. The gates open after the first wave. Take the long way around to pick up a gold crystal, fight from the high terraces or stay in the yard. Beat the Warden and clear the fifth wave to see daylight. **Play on** starts the next night with your weapons and points intact.

## Play

[Play and edit Dead Shift](https://qq-lang.com/?example=dead-shift) in a browser with WebGL 2. To play offline, build the source and open **index.html**.

| Action | Keyboard and mouse | Touch |
| --- | --- | --- |
| Move and look | WASD and mouse, or arrows to look | Drag on the left to move and on the right to look |
| Fire | Left mouse or Ctrl | Hold the crosshair |
| Aim | Hold right mouse or Shift | Tap Aim |
| Reload | R | Tap the ammo counter |
| Bunny hop | Hold Space | Hold the up arrow |
| Buy and heal | B, then click or use arrows and Enter | Tap Armory |
| Switch weapons | 1, 2, 3, Q or mouse wheel | Tap Swap |
| Pause | Esc or P | Tap pause |

M toggles sound and F toggles fullscreen when the browser supports it. Press Enter between waves to start the next one early. To gain speed, run forward, hold Space, release W and turn left with A or right with D. Match your turns to your strafes.

## Armory

Open the armory at any time. The fight pauses while you shop. Buying fills the first empty slot. If you have three guns, the armory names the one in your hands before you replace it. Each gun keeps its own magazine.

| Weapon | Cost | Use it for |
| --- | ---: | --- |
| Trench | Free | Close groups. A low blast turns a walker, runner or guard into a crawler. Finish it or leave it alive to buy yourself time. |
| Rook | 500 | Sustained fire. Aim or use short bursts to tighten the spread. |
| Pike | 900 | Headshots at range. One shot can pierce a whole line. |
| Arc | 1,800 | Crowds. A bolt chains through up to four targets with a clear path between them. |

A kill pays 100 points or 150 for a headshot. Making a crawler pays 25. Clearing a wave restores 20 health. Once per wave, 300 points buys a full heal. A gold crystal refills your gun and gives you six seconds of rapid fire without spending ammo. The timer waits for the next wave if you pick it up during a break.

The Warden has armoured legs. Aim for its head or glowing chest. When it marks the ground, move out of the ring or time a hop to clear the blast.

## Build and edit

Use [qq](https://qq-lang.com/install/) and Node.js 22 or later. Put `qq` on your PATH or set `QQ` to the compiler’s absolute path. No npm packages are needed.

```sh
node build.mjs
node test.mjs
```

The build produces `game.wasm` and the standalone `index.html`. The replay checks use the original game settings. Try changing `GRAVITY` or `DELAY` in `game.qq`, or `SKIN` in `art.qq`, then rebuild.

| File | What it does |
| --- | --- |
| [game.qq](game.qq) | Runs movement at 128 Hz, handles hits, weapon slots, rewards and waves. |
| [arena.qq](arena.qq) | Builds the fortress and handles collision, spawning and pursuit. The whole horde shares one route search per player cell. |
| [art.qq](art.qq) | Builds the characters, guns and effects from one instanced mesh. |
| [sound.qq](sound.qq) | Synthesises the audio clips once at startup. |
| [player.html](player.html) | Runs the game in a worker and handles input, WebGL 2, sound playback and the HUD. |

Air movement follows Valve’s [Source air acceleration](https://github.com/ValveSoftware/source-sdk-2013/blob/master/src/game/shared/gamemovement.cpp#L1585-L1624) and [30-unit projection cap](https://github.com/ValveSoftware/source-sdk-2013/blob/master/src/game/shared/gamemovement.h#L94). The bitmap font comes from the qq standard library.

© 2026 The qq contributors. [Apache License 2.0](LICENSE).
