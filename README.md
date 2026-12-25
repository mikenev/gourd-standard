# Gourd Standard

An original county-fair produce inspector browser game. You knock, inspect and stamp suspiciously huge vegetables, and decide whether each entry is honest.

M1: one day of 6 entries, knock plus approve/reject, placeholder art.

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
| Knock | KNOCK button | 1 | tap KNOCK |
| Approve | APPROVE button | A | tap APPROVE |
| Reject | REJECT button | R | tap REJECT |
| Pause | pause button | P or Esc | tap pause |
| Restart on results | button | Enter | tap button |

Straight rings and a THUNK mean honest: approve. Wavy rings and a SLOSH mean water-pumped: reject. Correct stamp +10 coins, wrong stamp +0. You start with 20 coins. The day clock is 90 seconds.

## Code layout

- `src/logic/`: pure game logic (seeded RNG, day generator, day state, scoring), no DOM.
- `src/render/`: Canvas 2D drawing.
- `src/main.ts`: input, layout and screens.
- `tests/`: unit tests. `tools/e2e.mjs`: browser checks.

See [DESIGN.md](DESIGN.md) for the design.
