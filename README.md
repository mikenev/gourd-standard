# Gourd Standard

An original county-fair produce inspector browser game. You knock, inspect and stamp suspiciously huge vegetables, and decide whether each entry is honest.

M2: all four tools (knock, scale, magnify with flip, swab), 5 days, the rulebook and the day 5 amendment, placeholder art.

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
| Next day, or restart after day 5 | button | Enter | tap button |

Clues:

- Knock: straight rings and a THUNK mean honest; wavy rings and a SLOSH mean water-pumped.
- Scale: within 3% of the declared weight means honest; 10-25% over means rock-stuffed.
- Magnify: clean skin on both sides means honest; a zigzag glue seam on the front or back means glued together.
- Swab: a white swab means honest; a blue swab with a splat icon and PAINT means painted.

Days have 6, 7, 8, 8 and 9 entries. Day 1 is water only, day 2 adds rocks, day 3 glue, day 4 paint. On day 5 one cheat is legal, shown by a banner and struck through in the rulebook; those entries must be approved. Opening the rulebook does not stop the clock; pause does. Correct stamp +10 coins, wrong stamp +0. You start with 20 coins. Each day clock is 90 seconds. Between days you move straight on to the next day; after day 5 the results screen lets you inspect again.

## Code layout

- `src/logic/`: pure game logic (seeded RNG, day generator, day state, scoring), no DOM.
- `src/render/`: Canvas 2D drawing.
- `src/main.ts`: input, layout and screens.
- `tests/`: unit tests. `tools/e2e.mjs`: browser checks. `tools/screenshots.mjs` and `tools/screenshots-m2.mjs`: screenshots.

See [DESIGN.md](DESIGN.md) for the design.
