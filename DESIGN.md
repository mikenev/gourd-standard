# Gourd Standard: Game Design Doc
_2026-12-25 · working title_

## 1. Pitch
**One line:** You are the county fair's produce inspector: knock, weigh, magnify and swab suspiciously huge vegetables, stamp them, and decide whether to pocket the grower's envelope.

**Originality:** our own theme, rules, characters, art and audio. Family friendly.

## 2. Core loop
1. A grower rolls a vegetable onto the table with a card: name, vegetable, declared weight.
2. Use any tools (each takes time) to look for cheats in today's rulebook.
3. Stamp APPROVE or REJECT, or take the envelope if one is offered.
4. When the day clock ends (or the queue is empty), see results, pay booth rent, buy an upgrade.
5. Survive 5 days. A run lasts 6-8 minutes.

## 3. Controls
| Action | Mouse | Keyboard | Touch |
|---|---|---|---|
| Knock / Scale / Magnify / Swab | button | 1 / 2 / 3 / 4 | tap button |
| Flip vegetable (magnifier open) | click Flip | F | tap Flip |
| Approve / Reject | stamp buttons | A / R | tap stamp |
| Take envelope | click envelope | B | tap envelope |
| Rulebook | button | H | tap button |
| Pause / mute | buttons | P or Esc / M | buttons |
| Menus and shop | click | arrows, Enter | tap |

Every button is at least 48x48 CSS px. 360x640 portrait logical canvas, scaled to fit and centered on desktop. Block page scroll, double-tap zoom and long-press menu. Input during a tool or stamp animation is ignored (no queueing). Opening the rulebook does not stop the clock; pause does. Tab blur pauses.

## 4. Mechanics and starting numbers
**Day clock:** 90 s. Entry slide-in 0.4 s, stamp 0.5 s, clock running.
**Entries per day:** 6, 7, 8, 8, 9.
**Cheaters per day:** round(entries x 0.45), shuffled with a seeded RNG. Each has exactly one cheat from the cheats introduced so far; the day's new cheat appears at least twice.

| Cheat | Tool and time | Clue (always visible, sound is a bonus) | Honest result |
|---|---|---|---|
| Water-pumped | Knock, 1.0 s | wavy ripple rings and slosh | straight rings and thunk |
| Rock-stuffed | Scale, 1.5 s | reads 10-25% over declared | within 3% of declared |
| Glued together | Magnify, 2.0 s (includes one flip) | zigzag glue seam on front or back, 50/50 | clean skin on both sides |
| Painted | Swab, 1.5 s | swab comes up bright blue | swab stays white |

Honest entries never show a cheat clue, and a cheater never shows a second cheat's clue. Magnify: front shows after 1.0 s; Flip takes another 1.0 s. Closing the lens is instant. A used tool's result stays as an icon on the card.

**Money:** starting coins 20. Correct stamp +10 coins, wrong stamp +0. Entries left when the clock ends give nothing and cost nothing.
**Trust:** starts 100. Approving a banned cheat -20. Rejecting a legal entry -15.
**Envelope (days 2-5):** offered by 40% of cheaters (round half up, at least 1 per day) and 15% of honest growers (round half up), so it is not proof. Taking it = stamps APPROVE, pays 25 coins (days 2-3) or 40 (days 4-5) instead of the stamp fee, Heat +35. Trust is not reduced: that is the temptation.
**Heat:** starts 0, -10 at each day end, minimum 0.
**Rent at day end:** 30, 40, 50, 60, 70. Coins carry over.

## 5. Content
- **Vegetables:** pumpkin, marrow, beet, onion (cosmetic; declared weights 20-400 lb, 5-40 lb for beet and onion).
- **Growers:** 8 original portraits, each a name and one line, e.g. "Marge Pettibone: 'I sang to it nightly.'"
- **Days:**
  1. Water only. Guided first two entries (one honest, one pumped).
  2. Adds rocks and envelopes.
  3. Adds glue.
  4. Adds paint.
  5. Amendment: one of the four cheats, chosen by seed, is legal today (banner plus rulebook strike-through). Such entries must be APPROVED.
- **Upgrades** (one purchase per evening, offered days 1-4, each once): Good Ear 40 (knock 0.5 s); Quick Scale 40 (0.75 s); Twin Lens 60 (both sides in 1.0 s, no flip); Poker Face 50 (Heat falls 25 per day, not 10).

## 6. Win, lose, progression
- **Lose immediately:** Trust 0 or less, or Heat 100 or more.
- **Lose at day end:** coins below rent.
- **Win:** pay rent after day 5.
- **Endings:** Blue Ribbon Inspector (no envelopes and at least 34 of 38 correct); Comfortably Crooked (3 or more envelopes); otherwise Still Employed. Endings are shown only on a win.
- **Saved in localStorage:** best correct count, endings seen, mute. No accounts.
- **Result card:** ending, correct count, envelopes taken; copy-as-text button.

## 7. Art and audio
**Art:** warm county-fair storybook: thick outlines, flat colors, gingham tablecloth, wooden booth. Vegetables are oversized with personality-free, readable surfaces. Cream #F6EBD3, pumpkin #E8792B, leaf #4F7D3A, ribbon blue #2F5FA8, stamp red #B93A32. Clues differ by shape and motion, never color alone (swab also shows a blue splat icon with "PAINT").
**Audio:** original audio, added later. Loose banjo-and-tuba style loop; knock thunk and slosh, scale creak and ding, lens pop, swab squeak, stamp thud, envelope rustle, win and lose stings. Audio starts after the first input. Every cue has a visual equivalent.

## 8. Tech
TypeScript, Vite and plain Canvas 2D (with DOM buttons). Static build with a relative base path. Pure game logic (generator, scoring) separate from rendering and unit tested. Seeded RNG; `?seed=123` reproduces a run; no seed means a random one. Target under 5 MB and 60 FPS on a mid-range phone.

## 9. MVP and cuts
**MVP:** 5 days, 4 cheats, envelopes, Heat, Trust, rent, 4 upgrades, 1 vegetable shape per type, 4 growers, endings.
**Cut first, in order:** music; result card; growers beyond 4; marrow and onion; upgrades (then remove the shop screen).
**Later, not now:** daily seed mode, two cheats on one vegetable, endless mode.

## 10. Milestones and acceptance
| M | Deliverable | Accept when |
|---|---|---|
| M1 | One day, knock + approve/reject, placeholder art | 6 entries score correctly by mouse, keys and touch; same seed gives same queue |
| M2 | All tools, 5 days, rulebook | each cheat is detectable only by its own tool; day 5 amendment flips the correct answer |
| M3 | Envelopes, Heat, Trust, rent, shop, endings | every lose condition and all 3 endings reachable |
| M4 | Art, audio, tutorial, result card | a new player finishes day 1 without outside help; all cues readable muted |
| M5 | QA pass and release-ready build | section 11 passes |

## 11. QA
**Test plan:** unit tests on generator and scoring across 1,000 seeds; scripted browser playthroughs; manual play on desktop Chrome, Firefox and Safari, iOS Safari and Android Chrome.
- [ ] M1: queue, scoring and seed reproduction
- [ ] M2: 1,000 seeds: correct entry and cheater counts, new cheat at least twice, no false clues, weights inside the stated ranges
- [ ] M2: amendment day approve/reject scoring
- [ ] M3: envelope counts, payouts, Heat at 99/100, Trust at 0, coins equal to rent (pays and survives)
- [ ] M3: each upgrade changes its stated number; only one buy per evening
- [ ] M4: tutorial, muted play, color-blind check, audio unlock on iOS
- [ ] Controls: every table row by mouse, keyboard only (full run) and touch only (full run); 48 px targets; no scroll or zoom; rapid double input cannot stamp two entries
- [ ] Performance: 60 FPS target, no growth in memory over 3 runs, load under 5 s on 4G throttle
- [ ] Win/lose: win, each lose path, each ending, restart fully resets state, pause and tab blur freeze the clock
- [ ] If the clock ends during a stamp animation, the stamp counts; during a tool animation, the entry is unscored
- [ ] No console errors; works from a subfolder URL

## 12. Decisions on design gaps
- **Honest growers offering envelopes:** 15% rounded down is always 0 on days 2-5, which would make an envelope proof of cheating. Use round half up instead.
- **Starting coins:** 20.
- **Cheater envelope count:** round half up of 40%, minimum 1 per day from day 2.
- **Envelope payout** replaces the stamp fee in every case. A bribed approval of a banned cheat does not count as correct for endings.
- **Endings** are shown only on a win.
- **Guided entries:** the guided first two day-1 entries count toward the 6 entries, and the clock runs during them, with clear prompts.
- **Restart/continue** uses Enter on results screens. Do not use R, because R is Reject.

## 13. M1 implementation notes
- Day 1 only: 6 entries, water-pumped cheat only, 3 cheaters.
- The guided pair is one honest and one water-pumped entry, in an order chosen by the seed. The prompt asks the player to knock first, then explains the clue and the right stamp.
- Knocking is optional: a stamp without a knock is allowed and scored the same way.
- A knock that has already been done cannot be repeated on the same entry.
- Clock end during the slide-in counts like a tool animation: the entry is unscored.
- Restart (Enter on results) replays the same seed, so `?seed=123` keeps reproducing the same queue.
- Placeholder art is drawn with Canvas 2D in the section 7 palette. No audio yet.

## 14. M2 implementation notes
- All four tools, 5 days and the rulebook. No envelopes, Heat, Trust, rent, shop or endings yet.
- Days 2-5: each cheater gets one cheat from those introduced so far. On days 2-4 the day's new cheat is placed twice first, then the remaining cheaters are drawn from the day's pool.
- Scale readings are stored in tenths of a pound, picked inside the band, so rounding never pushes a reading out of its range.
- Glue side is 50/50 per glued entry.
- Magnify: first use takes 1.0 s and opens the lens on the front. Each flip takes 1.0 s and turns the vegetable over (flip works both ways). Closing is instant. Reopening a lens that was already used on this entry is instant and shows the last side.
- The large clue shows the most recently used tool. Every used tool's result also stays as a small icon on the card.
- The rulebook lists the four cheats; cheats not yet introduced show as "not yet seen". While it is open, tool and stamp input is ignored, and the clock keeps running. Esc closes the rulebook.
- Between days, the day results screen offers "Next day" (Enter). After day 5 it shows the run totals and "Inspect again" (Enter). No rent or shop.
- The read-only `window.__gourd.snapshot()` now shows only what is on screen: no upcoming entries and no hidden cheat status. Browser checks compute expected queues from the generator source instead.
- Layout: button rows are stacked from the bottom so the 48 px minimum does not cause overlaps on short landscape screens. The canvas backing store is refreshed when the display pixel ratio changes without a resize.

## 15. M3 implementation notes
- Envelopes are assigned from a separate seeded stream, so the M1/M2 queues are unchanged. Days 2-5 only.
- Taking an envelope stamps APPROVE. The payout replaces the stamp fee whether or not APPROVE was the right stamp. A bribed approval of a legal entry (honest, or the day 5 amended cheat) counts as correct; a bribed approval of a banned cheat does not. Trust never changes when an envelope is taken.
- Trust and Heat are checked right after each stamp. Trust 0 or less, or Heat 100 or more, ends the day and the run immediately; no rent is charged.
- Otherwise, at day end Heat falls by 10 (25 with Poker Face), minimum 0, then rent is due. Coins equal to rent pays and survives. After days 1-4 the shop opens; after day 5 the run is won and the ending is chosen.
- The shop allows one purchase per evening. Bought upgrades stay for the rest of the run. Twin Lens shows both sides after the 1.0 s magnify and hides Flip.
- The evening screen settles rent as soon as the day ends, so it shows the rent already paid.
- Mute is a button in the pause menu and the M key. There is no audio yet, so it only stores the preference.
- Day 5's 9th entry is a returning grower, never the same grower as the 8th entry.
- On short landscape screens the card moves down below the enlarged BOOK and pause buttons, and the coins readout sits left of BOOK.

## 16. M4 implementation notes
- Art: all 55 manifest PNGs are copied into `public/art/` with the manifest. Images are drawn at half size. The booth background, vegetables (front and back), grower portraits, entry card, clue art, stamp marks, HUD icons and panel, tool buttons, stamps, flip and envelope use the art. The growers sheet and the single result icon files are shipped but the game draws the individual portraits and the result icon sheet.
- Growers: the eight growers from the art set are used, one portrait each.
- Audio: `public/audio/` holds the 17 sounds as OGG and MP3. The browser loads OGG when it can play Vorbis, otherwise MP3. Nothing loads or plays before the first pointer or key input. Title music plays on the title, game music during play, both looping. Stamp approve and stamp reject already include the thud, so stamp thud is never played (its files are shipped but unused).
- Mute sets the master gain to 0, so it silences music and effects. The setting is saved.
- Tutorial: day 1 entries 1-2 are the existing guided training. Entries 3-6 show a reminder of the day 1 rule, how to knock, and which rings go with which stamp, without revealing the entry. The day 1 evening shop note explains that rent is paid, that one upgrade can be bought, and that Continue starts day 2. All clues have a visible shape and text, so muted play does not depend on sound.
- Result card: when the run ends, the card shows the ending on a win (or the day the run ended), correct count, envelopes taken and the seed, plus a Copy as text button. Endings stay win-only.
- M3 QA fixes: shop buttons are at least 48 CSS px on short screens (the shop uses two columns and hides the heading there); an envelope cannot be taken while the lens is open; the displayed Trust is clamped at 0; the clock bar stops before BOOK on short landscape screens; `tools/e2e-m3.mjs` creates its screenshot folder if it is missing.

## M5 implementation notes

- QA pass over the section 11 checklist. Unit tests in `tests/m5.test.ts` score every entry of every day across 1,000 seeds, both the correct and the wrong stamp, and recheck the clock-end rules and restart.
- `tools/e2e-m5.mjs` is one bounded browser suite (stops itself after 13 minutes). It plays full runs by mouse, keyboard only and touch only, and checks every controls row, 48 px targets, scroll and zoom, rapid double input, the win and all three lose paths, all three endings, restart, pause and tab blur, the clock ending during a stamp or a tool animation, frame rate, memory over 3 runs, load on a 4G throttle, and the subfolder URL.
- The art PNGs are stored as 256-color palette images. They look the same, and the smaller files bring the load under 5 s on a 4G throttle.
- Hidden tab or window blur now suspends audio, so music stops while the tab is away. A failed copy shows the result text in a selectable box. Art buttons get a border and visible text in forced-colors mode. `menu_move` and `menu_select` play in the shop. Unused art, the unused `stamp_thud` files and unused code were removed. The lens result label sits further from the left edge. On short day 5 screens, the knock label moves to the left side when it would otherwise reach the knock rings. The banner position is defined once. In the shop, Enter uses the arrow-key selection even if a shop button has focus.
