# 俄羅斯方塊 — mobile Tetris prototype

A phone-first Tetris prototype. Rules reference and decision log: [SPEC.md](SPEC.md). Vanilla JS + Canvas, no framework, no build step. All player-facing text is Traditional Chinese; the code is English.

## Run it on your phone

```bash
python3 serve.py
```

It prints a LAN address as well as localhost. **Open that address on your phone over the same Wi-Fi** — this is a phone game, and thumb reach, gesture feel and sound cannot be judged on a desktop.

The address changes when you rejoin a network:

```bash
ipconfig getifaddr en0
```

Keyboard controls work on a desktop for quick checks: arrows move/rotate, `Z` rotates the other way, space hard-drops.

### What was done for mobile browsers

- **`100dvh`, with `100vh` as the fallback — in that order.** Written the other way round (which it was), `100vh` wins and includes the strip behind the address bar, pushing the button row off the bottom of the screen. This is the single most common mobile-layout bug and it was live until 2026-08-18.
- **Safe-area insets on all four sides**, so nothing hides under a notch or a home indicator.
- **Relayout on `orientationchange` and `visualViewport` resize**, not just `resize` — mobile browsers resize the viewport when the address bar slides away, and plain `resize` does not always fire.
- **A rotate prompt** in landscape on short viewports: this is a portrait game, and a phone on its side leaves no room for a 15-row board.
- **No zoom, no pull-to-refresh, no text inflation, no tap highlight** — `user-scalable=no`, `overscroll-behavior:none`, `text-size-adjust:100%`, `touch-action:none` on everything interactive.
- **Audio starts on the first tap** (browsers refuse before a real gesture) and every call is guarded, so a blocked audio context cannot affect gameplay.
- **`navigator.vibrate`** is wrapped in try/catch — iOS Safari does not support it and other browsers reject it without a gesture.

There is no build step and no dependency: any static server works, and the whole thing is ~190KB, almost all of it the tyre PNG.

**Use `serve.py`, not `python3 -m http.server`.** The built-in server lets Chrome reuse files without revalidating, so after an edit you can end up running a new `index.html` against a cached old `main.js`. The mismatch throws during start-up and the game looks frozen on the grid-selection screen with no visible error. `serve.py` sends `no-store`, so a reload always gets what is on disk.

If the game ever does freeze on the chooser, that mismatch is the first thing to check: open DevTools → Console, then hard-reload with **Cmd+Shift+R**.

## Test it

```bash
node web/test.js
```

36 headless tests covering the 7-bag randomiser, SRS kicks, line-clear scoring, combo, lock delay, hard drop, the 60-second clock and the player-fired power. No dependencies.

## What is in here

| File | Job |
|---|---|
| `web/config.js` | Every tunable number **and** every UI string. Client tuning happens here and nowhere else. |
| `web/pieces.js` | The seven tetrominoes (4 rotation states each) and both SRS wall-kick tables. |
| `web/engine.js` | Pure game logic — no DOM, no canvas. This is what the tests exercise. |
| `web/render.js` | All canvas drawing. Reads state, never writes it. |
| `web/input.js` | Buttons (with DAS/ARR repeat) and the gesture layer. |
| `web/main.js` | Screens, the fixed-timestep loop, the HUD. |
| `web/sound.js` | Sound effects — kit C, synthesised live. No audio files. |
| `web/sound-preview.html` | All three kits, side by side, for re-auditioning. |
| `web/test.js` | Headless engine tests. |

## The three client requirements

1. **One grid: 10×15.** 10×20 was removed on 2026-08-18 at the owner's request, matching the deck ("原先是 10*20"). The app now boots straight into the game — with a single preset there is nothing to choose. **Add a second entry to `CONFIG.GRID_PRESETS` and the chooser screen comes back automatically**, along with the 更換場地 button; `main.js` skips both only while one preset exists.
2. **掃底 — the ALENZA bottom sweep.** A 60-second round. The power **unlocks at the 15-second mark** and the **player chooses when to fire it** by tapping the 「ALENZA LX200 已就緒」 pill under the board. **Two uses per game**, with a 3-second cooldown between them; unused charges do not carry over. Firing rolls the ALENZA tire across the bottom 4 rows, erasing them as it passes, and pays a **flat bonus** (`POWER_SCORE_BONUS`, currently 900 — the deck said 300; tuned up locally). Swept rows do not count as lines, so they do not advance the level — and the countdown **pauses** for the animation, per the deck.
3. **Buttons *and* gestures, both live at once.** Tap = rotate · drag left/right = move · drag down = soft drop **while still steering left/right**. **Hard drop is button-only.** Buttons can be hidden in 設定; gestures always work.

**On the gesture design:** the double-tap hard drop was removed (2026-08-17), so a tap rotates with nothing to wait for — two quick taps simply rotate twice. There is no axis lock: one drag reads both axes at once, so dragging a piece down still lets you aim it left and right. The long-press hold went with the hold feature (2026-08-18). Controls are icons; their Chinese names live in `aria-label`.

## Look

Dark theme and layout taken from the client's concept deck (`ALENZA_LX200_LIFF遊戲視覺示意.pptx`): near-black surfaces, one Bridgestone-red accent (`#D71920`), no second hue. The game screen follows the slide-4 mockup — one bar reading **剩餘 mm:ss | Next ▢▢▢ | N 分** across the top, then the board, then a row of icon controls (↶ ← → ↓ ⏬). The three next previews sit inline between the timer and the score (2026-08-18); `CONFIG.NEXT_QUEUE` controls how many.

**Hold was removed entirely** on 2026-08-18 with the owner's confirmation — the slot, the long-press gesture and the keyboard `C`. The client deck's mockup has no hold either. `Engine.holdPiece` is still in the engine and still exercised by the tests, so bringing it back is one binding in `input.js` plus somewhere to display it.

Removing the side rails gave the board its width back: **cell 35px at 375×812**, up from 24px when hold and next each had a rail of their own.

### Tire-impact shake

**The tire is drawn on its own full-screen overlay** (`#fx-canvas`), above the HUD and the buttons — it used to live inside the board canvas, which clipped it at the board's edge. `render.js` splits the sweep in two: the board erases up to the tire's leading edge (that part must stay clipped), and the overlay draws the tire and its ripples on top. `Render.powerGeometry()` computes one position that both consumers share, so they can never drift apart.

When the power fires, the screen lurches right and settles back — a fast attack (peak in ~8% of the run) then four decaying swings over `SHAKE_MS` (900ms), with a slight roll and a red impact wash sweeping in from the left. Reference the owner gave: [tetr.io](https://tetr.io/).

**It shakes in two layers, and that is the whole trick.** The screen moves `SHAKE_PX` (26px); the board moves a further 65% on top (≈43px total). A single-layer shake moves every pixel together against a uniform dark background, leaving nothing stationary to see it against — at 12px it was measurably correct and visually invisible. The board sliding against the button row is what the eye reads as impact.

### ⚠️ The shake is unconditional, by product decision (2026-08-18)

There is **no `prefers-reduced-motion` check** — not in `main.js`, not as a CSS media query. This is a campaign demo that has to show the effect on every device under every OS setting, and an earlier build that honoured the setting made the hero moment silently disappear for anyone with macOS "Reduce motion" on.

That is a deliberate accessibility trade-off, made by the owner with the alternative on the table. If a future reviewer wants it back, add the check in `main.js` only — never also in CSS, or the flag could not re-enable the shake. `SHAKE_FLASH: false` turns off just the red wash and leaves the movement.

## Sound

**Kit C ("機械"), chosen 2026-08-18.** Every effect is **synthesised live** from oscillators and filtered noise — there are no audio files at all, so nothing to download, nothing to license, and every value is tunable in `sound.js`.

Twelve cues: `move` · `rotate` · `softDrop` · `hardDrop` · `lock` · `clear1` · `clear3` · `tetris` · `powerReady` · `powerFire` · `warning` · `gameOver`.

**How it is driven.** `engine.js` stays pure — it pushes event *names* onto `g.events` and makes no noise. `main.js` drains that queue once per frame (`Engine.drainEvents`) and asks `Sound.play()` for each. One frame can produce several events, so duplicates are collapsed and `move` is dropped when a `lock` or `hardDrop` happened in the same frame — otherwise a hard drop would click twice.

**Browser rules.** Audio cannot start before a real user gesture, so the context is created on the first tap or key press and every call is wrapped — a blocked or unsupported audio context leaves the game completely unaffected.

**Turn it off** in 設定 (persisted), or set `SOUND_ON: false` / `SOUND_VOLUME` in `config.js`.

**To re-audition or change kit:** open `sound-preview.html` — kits A (街機, bright square waves) and B (沉穩, low and filtered) are still there in full, plus a scripted 8-second round so a kit can be judged in context rather than one sound at a time.

These are original effects. They are not taken from any existing game.

## Piece artwork — what to give the designer

Piece art is optional and drop-in. Until files exist, pieces render as flat colours; that fallback is permanent, not a placeholder to remove.

**Spec:** seven PNGs named `I.png O.png T.png S.png Z.png J.png L.png`, **256×256, PNG-24 with transparency**, dropped into `web/assets/pieces/`.

- The image is drawn once per **cell** — a T piece uses it four times — and scaled down to the live cell size (roughly 25–34 px). Bold, high-contrast art survives; fine detail will not.
- Full-bleed square art. Bake in any rounding or border you want.
- **Then list the letters you added in `CONFIG.ASSETS.pieces`** (e.g. `['I','O','T']`). Only listed files are requested, so a half-finished set never puts 404s in the client's console. Partial sets are fine — unlisted pieces stay flat.

The tire used by the sweep is `web/assets/power-tire.png` (extracted from the deck and background-removed). Replace it with the same spec: square, transparent, ≥256px.

## Tuning notes for the client session

Everything worth arguing about is a constant in `config.js`:

- `GAME_DURATION_MS` (60s round)
- `POWER_UNLOCK_MS` (15s), `POWER_MAX_USES` (2), `POWER_SCORE_BONUS` (300, flat)
- `POWER_COOLDOWN_MS` (3s) — **⚠️ not specified in the deck.** Added so two quick taps can't burn both charges at once. Confirm the value, or set it to 0, at the client review.
- `POWER_ROWS` (4) and `POWER_ANIM_MS` (900, the tire's travel time)
**The shake and the tire — the knobs you will actually reach for:**

| Constant | Now | What it does |
|---|---|---|
| `SHAKE_MS` | 900 | **How long the shake lasts. Raise it for slower and longer.** |
| `SHAKE_PX` | 26 | How far the whole screen lurches |
| `SHAKE_BOARD_EXTRA` | 0.65 | How much further the board goes than the rest (this is what makes it visible) |
| `SHAKE_TILT_DEG` | 0.7 | Roll angle |
| `SHAKE_FLASH` | true | The red impact wash; `false` keeps the movement only |
| `POWER_ANIM_MS` | 1100 | How long the tire takes to cross the screen |
| `TIRE_SCALE` | 1.6 | Tire size, as a multiple of the 4-row sweep height |

The swing *shape* (how many bounces, how sharp the attack) is the `@keyframes tire-hit` / `tire-hit-board` percentages in `index.html` — the percentages are of `SHAKE_MS`, so changing that one number rescales the whole motion without touching the curve.
- `DAS_MS` / `ARR_MS` — how fast the left/right buttons repeat
- `TAP_MAX_PX`, `DRAG_START_PX`, `DRAG_SOFT_DROP_PX`, `LONG_PRESS_MS` — gesture feel
- `LOCK_DELAY_MS`, `LOCK_RESET_CAP` — how forgiving landing is
- `SOUND_ON` (true), `SOUND_VOLUME` (0.7) — audio; the 設定 toggle drives `SOUND_ON`

## ⚠️ Open: deck rules still awaiting a decision

Revision 3 (2026-08-18) adopted most of the concept deck's game model — the 60-second round, the 15-second unlock, the player-fired 2-use power, and the flat +300. Four deck items are still **not** implemented, because nobody has decided on them yet:

| Deck says | This build | Why it's open |
|---|---|---|
| 10×15 only ("原先是 10*20") | both grids, with a chooser | adopting it retires the chooser — a client call |
| 1 point per cleared cell | Guideline scoring (100/300/500/800 × level) | replaces the whole scoring model |
| Colours mean 胎噪音 / 抓地力 / 路面震動 | 7 decorative colours | needs a legend and a tutorial screen |
| Texture or icons for colour-blind players | colour only | accessibility requirement from the deck |

Decide these before the client review. Full list in [SPEC.md](SPEC.md) §B.

## Known scope limits

- T-spin detection is not implemented (deliberately out of scope for the prototype).
- 180° rotation is not bound to any control.
- The power sweeps the bottom 4 rows **unconditionally**, filled or not — worth re-checking with the client after a playtest, since it can fire into a nearly empty board.
- No sound, no scoreboard persistence beyond the current session.
- Storage is best-effort: the remembered grid and the button toggle are wrapped so a browser that blocks site data (private windows, "block all cookies", `file://`, some in-app WebViews including LINE's) degrades to "not remembered" instead of failing to start.
- Haptics call `navigator.vibrate` on fire; iOS Safari ignores it, and browsers block it until the page has had a real tap. It is wrapped in a try/catch and never affects gameplay.
