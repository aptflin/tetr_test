# 俄羅斯方塊 — mobile Tetris prototype

A phone-first Tetris prototype built to the spec in [PLAN.md](PLAN.md). Vanilla JS + Canvas, no framework, no build step. All player-facing text is Traditional Chinese; the code is English.

## Run it

```bash
python3 -m http.server 8123 --directory web
```

Then open `http://localhost:8123` — on a phone, or in a desktop browser at a mobile size (375×812). Keyboard controls work on desktop for quick checks: arrows move/rotate, `Z` rotates the other way, space hard-drops, `C` holds.

## Test it

```bash
node web/test.js
```

27 headless tests covering the 7-bag randomiser, SRS kicks, line-clear scoring, combo, lock delay, hard drop and the power. No dependencies.

## What is in here

| File | Job |
|---|---|
| `web/config.js` | Every tunable number **and** every UI string. Client tuning happens here and nowhere else. |
| `web/pieces.js` | The seven tetrominoes (4 rotation states each) and both SRS wall-kick tables. |
| `web/engine.js` | Pure game logic — no DOM, no canvas. This is what the tests exercise. |
| `web/render.js` | All canvas drawing. Reads state, never writes it. |
| `web/input.js` | Buttons (with DAS/ARR repeat) and the gesture layer. |
| `web/main.js` | Screens, the fixed-timestep loop, the HUD. |
| `web/test.js` | Headless engine tests. |

## The three client requirements

1. **Two grids.** The app opens on a chooser showing 10×15 and 10×20 side by side at true relative scale; both are fully playable. The choice is remembered, but the chooser always appears at launch so the two can be compared.
2. **掃底 — the bottom sweep.** Charges from **either** a 3-clear combo streak **or** 90 seconds of survival, whichever lands first; one meter shows whichever source is nearer. It **fires automatically** the moment it charges, flashing and removing the bottom 4 rows. Swept rows pay a flat bonus but do not count as lines, so they do not advance the level.
3. **Buttons *and* gestures, both live at once.** Tap = rotate · drag left/right = move · drag down = soft drop **while still steering left/right** · long-press = hold. **Hard drop is button-only.** Buttons can be hidden in 設定; gestures always work.

**On the gesture design (revised 2026-08-17):** the double-tap hard drop was removed, so a tap rotates with nothing to wait for — two quick taps simply rotate twice. There is also no axis lock: one drag reads both axes at once, so dragging a piece down still lets you aim it left and right. Controls are icons; their Chinese names live in `aria-label`.

## Look

Dark theme taken from the client's concept deck (`ALENZA_LX200_LIFF遊戲視覺示意.pptx`): near-black surfaces, one Bridgestone-red accent (`#D71920`), no second hue. Piece colours are re-tuned for a dark board.

## Tuning notes for the client session

Everything worth arguing about is a constant in `config.js`:

- `POWER_COMBO_TRIGGER` (2 = three clears in a row) and `POWER_TIME_TRIGGER_MS` (90s)
- `POWER_ROWS` (4) and `POWER_SCORE_BONUS` (600 × level)
- `DAS_MS` / `ARR_MS` — how fast the left/right buttons repeat
- `TAP_MAX_PX`, `DRAG_START_PX`, `DRAG_SOFT_DROP_PX`, `LONG_PRESS_MS` — gesture feel
- `LOCK_DELAY_MS`, `LOCK_RESET_CAP` — how forgiving landing is

## ⚠️ Open: the concept deck specifies gameplay this build does not have

`ALENZA_LX200_LIFF遊戲視覺示意.pptx` was supplied as a visual reference, but it also fixes gameplay rules that contradict the approved plan — a 60-second countdown, 10×15 only, a power that unlocks at 15s and is fired *by the player* (max 2 per game, +300), and 1 point per cleared cell instead of Guideline scoring. None of that is implemented; see PLAN.md §10 for the full list. Decide before the client review.

## Known scope limits

- T-spin detection is not implemented (deliberately out of scope for the prototype).
- 180° rotation is not bound to any control.
- The power sweeps the bottom 4 rows **unconditionally**, filled or not — worth re-checking with the client after a playtest, since it can fire into a nearly empty board.
- No sound, no scoreboard persistence beyond the current session.
