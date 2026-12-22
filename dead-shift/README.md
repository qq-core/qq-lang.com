# Dead Shift

[Play and edit Dead Shift](https://qq-lang.com/?example=dead-shift) in your browser. Hold the courtyard against waves of zombies. The gates open after the first wave. Pick up a gold crystal for six seconds of rapid fire.

Change `GRAVITY` in `game.qq` or `SKIN` in `art.qq`, then press **Rebuild**. **Download project** saves the four files as they are in your editor, including changes you haven’t built yet.

## Source

| File | What it does |
| --- | --- |
| [game.qq](game.qq) | Runs the 128 Hz simulation, combat, pickups and waves. |
| [arena.qq](arena.qq) | Handles collisions, ray tests and pursuit through the gates. |
| [art.qq](art.qq) | Builds the castle, characters and shotgun from one instanced prism mesh. |
| [sound.qq](sound.qq) | Synthesises the sound effects at startup. |
| [player.html](player.html) | Runs the game in a worker and handles WebGL 2, controls, audio and the HUD. |

## Build and play offline

Use [qq](https://qq-lang.com/install/) and Node.js 22 or later. Put `qq` on your PATH or set `QQ` to the compiler’s absolute path. No npm packages are needed. Run this in the project directory.

```sh
node build.mjs
```

Open `index.html` in a browser with WebGL 2. The page includes the compiled game and works offline. Run `node test.mjs` to replay the original game at several frame rates. The checks assume the original rules.

To serve the player and Wasm separately, run these commands and open [player.html](http://127.0.0.1:8000/player.html).

```sh
qq build -t wasm32 --release -o game.wasm game.qq
python3 -m http.server 8000 --bind 127.0.0.1
```

## Controls

Move with WASD, aim with the mouse or arrow keys, fire with a click or Ctrl, reload with R and hold Space to hop. Esc or P pauses, M toggles sound and F toggles fullscreen when available.

On a touchscreen, steer with the left stick and drag on the right to aim. Hold the arrow to hop or the crosshair to fire. Tap the shells to reload.

Air movement follows Valve’s [Source air acceleration](https://github.com/ValveSoftware/source-sdk-2013/blob/master/src/game/shared/gamemovement.cpp#L1585-L1624) and [30-unit projection cap](https://github.com/ValveSoftware/source-sdk-2013/blob/master/src/game/shared/gamemovement.h#L94). The bitmap font comes from the qq standard library.

© 2026 The qq contributors. [Apache License 2.0](https://github.com/qq-core/qq-lang.com/blob/main/LICENSE).
