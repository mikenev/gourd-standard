# Gourd Standard

An original county-fair produce inspector browser game. You knock, inspect and stamp suspiciously huge vegetables, and decide whether each entry is honest.

M5: QA pass and Pages-ready build, on top of M4: original art and audio, a day 1 tutorial and a result card, on top of envelopes, Heat, Trust, rent, the evening shop, the three endings, all four tools, 5 days, the rulebook and the day 5 amendment.

## Run

```bash
npm install
npm run dev
```

Open the URL Vite prints. Add `?seed=123` to reproduce a run; with no seed, each load picks a random one. Restarting from the results screen (Enter) replays the same seed.

## Test

```bash
npm test            # unit tests (Vitest)
npm run build
npm run test:e2e    # browser checks in headless Chrome (puppeteer-core, /usr/bin/google-chrome)
node tools/e2e-m3.mjs  # M3 browser checks
node tools/e2e-m4.mjs  # M4 browser checks (art, audio, mute, tutorial, result card, QA fixes)
node tools/e2e-m5.mjs  # M5 QA pass (controls, win/lose, endings, performance, clock end)
```

Set `CHROME=/path/to/chrome` if Chrome is elsewhere.

## Build

```bash
npm run build       # type-check and build to dist/
npm run preview     # serve dist/
```

The build uses a relative base (`./`), so `dist/` works when served from a subfolder such as `/gourd-standard/`.

## Controls

| Action | Mouse | Keyboard | Touch |
|---|---|---|---|
| Knock / Scale / Magnify / Swab | tool buttons | 1 / 2 / 3 / 4 | tap button |
| Flip vegetable (lens open) | FLIP button | F | tap FLIP |
| Close lens | CLOSE button | | tap CLOSE |
| Approve | APPROVE button | A | tap APPROVE |
| Reject | REJECT button | R | tap REJECT |
| Rulebook | BOOK button | H | tap BOOK |
| Pause | pause button | P or Esc | tap pause |
| Take envelope | click envelope | B | tap envelope |
| Shop and menus | click | arrows, Enter | tap |
| Mute | pause menu button | M | tap |
| Continue from the shop, or restart after the run | button | Enter | tap button |

Clues:

- Knock: straight rings and a THUNK mean honest; wavy rings and a SLOSH mean water-pumped.
- Scale: within 3% of the declared weight means honest; 10-25% over means rock-stuffed.
- Magnify: clean skin on both sides means honest; a zigzag glue seam on the front or back means glued together.
- Swab: a white swab means honest; a blue swab with a splat icon and PAINT means painted.

Days have 6, 7, 8, 8 and 9 entries. Day 1 is water only, day 2 adds rocks, day 3 glue, day 4 paint. On day 5 one cheat is legal, shown by a banner and struck through in the rulebook; those entries must be approved. Opening the rulebook does not stop the clock; pause does. Correct stamp +10 coins, wrong stamp +0. You start with 20 coins. Each day clock is 90 seconds. After each day you see the results, Heat falls (10, or 25 with Poker Face), and booth rent is paid (30, 40, 50, 60, 70). After days 1-4 the shop offers one upgrade. Envelopes appear on days 2-5: taking one (B) stamps APPROVE, pays 25 coins on days 2-3 or 40 on days 4-5 instead of the stamp fee, and adds 35 Heat. Trust starts at 100: approving a banned cheat costs 20, rejecting a legal entry costs 15. The run ends at once if Trust reaches 0 or Heat reaches 100, or at day end if coins are below rent. Paying rent after day 5 wins, with one of three endings: Blue Ribbon Inspector, Comfortably Crooked, or Still Employed. Best correct count, endings seen and mute are saved in localStorage.

## Art, audio and tutorial

Art lives in `public/art/` and audio in `public/audio/`, loaded with paths relative to the page so they work under a subfolder. Every PNG is 2x the 360x640 logical canvas and is drawn at half size. Audio starts only after the first pointer or key input. OGG is used when the browser can play it, otherwise MP3. Mute (M or the pause menu) silences everything and is remembered.

Day 1 is guided: the first two entries are training, and entries 3-6 keep a reminder of how to knock and which stamp goes with straight or wavy rings, without giving the answer. The day 1 evening explains rent, the shop and Continue. Every clue is shown on screen with text, so the game can be played muted.

When a run ends, a result card shows the ending (wins only), the correct count, envelopes taken and the seed, with a Copy as text button.

## Code layout

- `src/logic/`: pure game logic (seeded RNG, day generator, day state, scoring), no DOM.
- `src/render/`: Canvas 2D drawing and art loading. `src/audio.ts`: audio loading, playback and mute.
- `src/main.ts`: input, layout and screens.
- `tests/`: unit tests. `tools/e2e.mjs`, `tools/e2e-m3.mjs`, `tools/e2e-m4.mjs` and `tools/e2e-m5.mjs`: browser checks. `tools/screenshots.mjs` and `tools/screenshots-m2.mjs`: screenshots.

See [DESIGN.md](DESIGN.md) for the design.
