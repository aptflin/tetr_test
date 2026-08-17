# Mobile Tetris Prototype — Implementation Plan

> **STATUS: BUILT 2026-08-17.** All six milestones are implemented in `web/`. See [README.md](README.md) to run it. This file stays as the specification of record; §9 and §10 record decisions taken after the plan was approved.
>
> **§5.2 below is obsolete.** The double-tap hard-drop gesture was removed on 2026-08-17 (see §10), which removed the rotate-then-undo mechanism with it. Hard drop is button-only.

## 9. Localisation (decided 2026-08-17)

- **All player-facing text is Traditional Chinese (Taiwan).** UI text only — code, comments, identifiers and filenames stay English, because the implementing agents read English and the codebase should stay conventional JS.
- **No language toggle.** Every string lives in `CONFIG.STRINGS` in `config.js`, so adding a second language later is a data change, not a refactor. `index.html` carries `lang="zh-Hant"` and elements are filled by `data-str` keys at boot.
- **Font stack:** `-apple-system, "PingFang TC", "Noto Sans TC", "Microsoft JhengHei", "Heiti TC"`. Chinese glyphs are denser than Latin, so no UI label drops below 13px, and button labels are kept to two characters (左移 / 旋轉 / 瞬降) so they never wrap.
- **Terminology:** 方塊 piece · 消除行數 lines · 連擊 combo · 保留 hold · 下一個 next · 瞬降 hard drop · 加速 soft drop · 旋轉 rotate · 掃底 the bottom-sweep power · 快速場 / 標準場 for the two grids.

## 10. Revision 2 — 2026-08-17 (after the client's concept deck arrived)

Source: `ALENZA_LX200_LIFF遊戲視覺示意.pptx`.

**Implemented:**
1. **Hard-drop gesture removed.** Double-tap no longer drops; two quick taps now rotate twice. Hard drop is button-only. This deletes the tap/double-tap ambiguity and the rotate-then-undo workaround §5.2 needed.
2. **No axis lock during a drag.** A downward drag soft-drops *and* still steers left/right from the same gesture, because a player dropping a piece still wants to aim it. `DRAG_AXIS_LOCK_PX` became `DRAG_START_PX` + `DRAG_SOFT_DROP_PX`.
3. **Buttons are icons, not text.** Inline SVG; the Chinese labels moved to `aria-label` so the controls still announce themselves and the gesture sheet still names them.
4. **Dark theme from the deck.** Near-black surfaces (`#0E1013` / `#1B1E23`), one Bridgestone-red accent (`#D71920`), piece colours re-tuned for a dark board.

**NOT implemented — gameplay changes the deck specifies that contradict this plan.** Flagged for a decision, not silently applied:

| Deck says | Current build | Impact |
|---|---|---|
| 60-second countdown (`剩餘 00:43`) | endless until top-out | changes the whole game loop and the end condition |
| Grid is 10×15, "原先是 10*20" | both grids offered via chooser | may retire the chooser entirely |
| Power unlocks at **15 seconds**, player picks the moment (`玩家自行選擇使用時機`) | auto-fires on combo-or-90s | reverses the confirmed auto-fire decision; needs a fire button |
| Power limited to **2 uses per game**, not carried over | unlimited re-charges | needs a use counter in the HUD |
| Power bonus **+300** | 600 × level | one constant |
| **1 point per cleared cell** | Guideline scoring (100/300/500/800 × level) | replaces the whole scoring model |
| Countdown pauses ~1s during the power animation | no countdown exists | depends on the timer |
| Colours carry meaning: 胎噪音 / 抓地力 / 路面震動 | 7 colours, decorative | affects the legend and the tutorial screen |
| Add texture or icons so colour-blind players aren't colour-dependent | colour only | accessibility requirement from the deck |

## Context

The client wants a phone Tetris prototype. Target repo: `~/js-alenza-tetris/` (currently an empty skeleton with an empty `web/` directory — this is a green-field build). The plan is written for an implementing AI agent to execute without further clarification.

**Client requirements:**
1. Two grid layouts — **10×15** and **10×20** — both fully playable; the app opens with a chooser so the client can feel both and pick one.
2. A **power** that clears the bottom 4 rows, charged by **either** a combo streak **or** a survival timer (whichever comes first), and **auto-fires** the moment it charges (confirmed with the product owner 2026-08-17).
3. On-screen **button controls** (client requirement) **plus** a **gesture layer** (product owner's experiment): tap = rotate, double-tap = hard drop, horizontal drag = move, etc. Both input methods active simultaneously; a settings toggle can hide the buttons.

**Design language (owner's standing preference):** flat, LINE/Notion-style UI; border radii ≤ 6px; no big rounded corners; no gradients or skeuomorphism.

---

## 1. Rules research — what "real Tetris" means (Tetris Guideline)

The prototype follows the official **Tetris Guideline** so it feels like modern Tetris, not a 1989 clone. Key findings, with sources at the bottom:

### 1.1 Playfield
- Guideline field is 10 wide × 20 visible rows, with hidden rows above for spawning. We generalize: **10×H visible (H = 15 or 20) + 2 hidden spawn rows** above row 0. Pieces spawn in the hidden rows, centered (columns 3–6), flat-side down for J/L/T.
- Game over ("block out") when a new piece cannot spawn without overlap, or a piece locks entirely inside the hidden rows ("lock out").

### 1.2 The seven tetrominoes & colors (Guideline standard)
| Piece | Color | Spawn shape (4×4 grid, row 0 = top) |
|---|---|---|
| I | cyan | row1: ████ |
| O | yellow | 2×2 block, columns 4–5 |
| T | purple | T pointing up |
| S | green | S shape |
| Z | red | Z shape |
| J | blue | J flat-side down |
| L | orange | L flat-side down |

### 1.3 Randomizer — 7-bag
Shuffle all 7 pieces (Fisher–Yates), deal them out, refill when empty. Guarantees no piece drought longer than 12. Maintain a **next queue of 3** visible previews (refill bags as needed to keep the queue full).

### 1.4 Rotation — SRS (Super Rotation System) with wall kicks
Each piece has 4 rotation states (0 = spawn, R = CW, 2 = 180°, L = CCW). On rotation, if the raw rotation collides, test up to **5 kick offsets** in order; first non-colliding offset wins; if all 5 fail, rotation is rejected.

**J, L, S, T, Z kick table** (offsets are (x, y), +y = up):
| Transition | Test 1 | Test 2 | Test 3 | Test 4 | Test 5 |
|---|---|---|---|---|---|
| 0→R | (0,0) | (−1,0) | (−1,+1) | (0,−2) | (−1,−2) |
| R→0 | (0,0) | (+1,0) | (+1,−1) | (0,+2) | (+1,+2) |
| R→2 | (0,0) | (+1,0) | (+1,−1) | (0,+2) | (+1,+2) |
| 2→R | (0,0) | (−1,0) | (−1,+1) | (0,−2) | (−1,−2) |
| 2→L | (0,0) | (+1,0) | (+1,+1) | (0,−2) | (+1,−2) |
| L→2 | (0,0) | (−1,0) | (−1,−1) | (0,+2) | (−1,+2) |
| L→0 | (0,0) | (−1,0) | (−1,−1) | (0,+2) | (−1,+2) |
| 0→L | (0,0) | (+1,0) | (+1,+1) | (0,−2) | (+1,−2) |

**I-piece kick table:**
| Transition | Test 1 | Test 2 | Test 3 | Test 4 | Test 5 |
|---|---|---|---|---|---|
| 0→R | (0,0) | (−2,0) | (+1,0) | (−2,−1) | (+1,+2) |
| R→0 | (0,0) | (+2,0) | (−1,0) | (+2,+1) | (−1,−2) |
| R→2 | (0,0) | (−1,0) | (+2,0) | (−1,+2) | (+2,−1) |
| 2→R | (0,0) | (+1,0) | (−2,0) | (+1,−2) | (−2,+1) |
| 2→L | (0,0) | (+2,0) | (−1,0) | (+2,+1) | (−1,−2) |
| L→2 | (0,0) | (−2,0) | (+1,0) | (−2,−1) | (+1,+2) |
| L→0 | (0,0) | (+1,0) | (−2,0) | (+1,−2) | (−2,+1) |
| 0→L | (0,0) | (−1,0) | (+2,0) | (−1,+2) | (+2,−1) |

O-piece: rotation is a no-op (no kicks needed).

Implementation note: store each piece's 4 rotation states as explicit cell-coordinate arrays (clearer for a prototype than runtime matrix rotation), plus the two kick tables as data. 180° rotation is NOT required for the prototype (guideline games vary); rotate CW only via tap, CCW via button.

### 1.5 Gravity, soft drop, hard drop
- Fall speed per Guideline formula: `seconds_per_row = (0.8 − (level−1) × 0.007) ^ (level−1)`.
  Level 1 = 1.000s, level 5 ≈ 0.355s, level 10 ≈ 0.064s. Level increases every 10 line clears (power-cleared rows do NOT count). Cap at level 15 for the prototype.
- **Soft drop:** 20× current gravity while held (button) / while dragging down (gesture). +1 point per cell.
- **Hard drop:** instant drop to ghost position and immediate lock. +2 points per cell.

### 1.6 Lock delay
When the piece lands, start a **0.5s lock timer**. Moving or rotating resets the timer, up to a **15-reset cap** per piece (prevents infinite stalling); after 15 resets the piece locks on next contact. Hard drop locks immediately.

### 1.7 Ghost piece & hold
- **Ghost piece:** translucent outline at the position the piece would occupy if hard-dropped. Always visible.
- **Hold:** one slot; swap current piece with held piece; only once per piece (re-enabled after lock). Include it — it's cheap and the client will expect it.

### 1.8 Scoring (Guideline base values × level)
| Action | Points |
|---|---|
| Single | 100 × level |
| Double | 300 × level |
| Triple | 500 × level |
| Tetris (4 lines) | 800 × level |
| Combo | 50 × combo_count × level |
| Back-to-back Tetris | ×1.5 on the Tetris score |
| Soft drop | +1 / cell |
| Hard drop | +2 / cell |

**Combo definition:** each consecutive piece placement that clears ≥1 line increments the combo counter (starts at −1; first clearing placement makes it 0, second makes it 1, …). A placement that clears nothing resets it to −1. T-spin detection is explicitly OUT of scope for the prototype.

---

## 2. Architecture & file layout

Vanilla JS + HTML5 Canvas, no frameworks, no build step — matches the owner's other projects (single-file apps with tunables at the top) and the repo name (`js-alenza-tetris`). Split into a few files for the implementing agent's sanity, all loaded by one `index.html`:

```
~/js-alenza-tetris/web/
  index.html      — shell, screens (chooser / game / game-over), buttons UI, CSS
  config.js       — ALL tunable constants in one object (see §6)
  pieces.js       — tetromino cell data (4 states × 7 pieces), SRS kick tables, colors
  engine.js       — pure game logic: board state, spawn, move/rotate/kick, gravity,
                    lock delay, line clear, scoring, combo, power charge/fire, level.
                    NO DOM/canvas access — takes inputs, returns state (testable in node)
  render.js       — canvas drawing: board, piece, ghost, grid lines, power flash animation
  input.js        — button bindings + gesture recognizer (Pointer Events)
  main.js         — game loop (requestAnimationFrame + fixed-timestep accumulator),
                    screen switching, localStorage for grid choice & settings
```

Keep `engine.js` free of rendering so the logic can be unit-tested by running it headless (see §8).

**Game loop:** `requestAnimationFrame` with a fixed-timestep accumulator (60 Hz logic ticks) so gravity/lock timing is frame-rate independent (important on phones with 120 Hz screens).

---

## 3. Screen flow

### 3.1 Grid chooser (first screen — client requirement 1)
- Two live mini-renders side by side: **10×15** and **10×20** boards drawn at true relative aspect ratio with a few sample rows of blocks, labeled "10 × 15" and "10 × 20".
- Tap a board → starts the game on that grid. Persist the last choice in `localStorage`; show a "last used" tag but ALWAYS show the chooser on launch (the client needs to compare — don't auto-skip).
- A small "?" note explains the difference (15 rows = faster rounds, bigger cells; 20 = standard Tetris).

### 3.2 Game screen layout (portrait, mobile-first)
```
┌─────────────────────────────┐
│ HOLD │  SCORE / LEVEL │ NEXT│   top bar (fixed height)
│      │  LINES  COMBO  │ ×3  │
├─────────────────────────────┤
│                             │
│        BOARD (canvas)       │   board fills remaining height;
│                             │   cell size = min(width/10, height/H)
│  [power meter — thin bar]   │   power charge bar directly under board
├─────────────────────────────┤
│ ◀  ▶ │ ⟳ │ ▼ soft │ ⬇ hard │   button bar (client requirement 3)
└─────────────────────────────┘
```
- Buttons: flat, 2px borders, radius ≤ 6px, min touch target 48×48 px, `touch-action: none` on the whole game area to kill browser scrolling/zoom.
- Left/right buttons auto-repeat while held: DAS-style — initial delay 170ms, then repeat every 50ms (both tunable).
- Settings gear → toggles: "Show buttons" (on/off — gestures always active), "Gesture guide" overlay.
- Canvas sized with `devicePixelRatio` scaling so blocks are crisp on retina screens.

### 3.3 Game over screen
Score, lines, max combo, time survived, "Play again" (same grid) and "Change grid" buttons.

---

## 4. The power — "Bottom Sweep" (client requirement 2)

**Charging (two independent sources, whichever completes first — confirmed choice):**
- **Combo source:** when the combo counter reaches `POWER_COMBO_TRIGGER` (default **2**, i.e. 3 consecutive clearing placements) → fully charged.
- **Timer source:** a survival clock; after `POWER_TIME_TRIGGER` (default **90s**) of play since the last fire → fully charged.
- The power meter shows `max(comboProgress, timeProgress)` as a single bar filling 0→100% so the player always sees the nearer trigger. Bar color shifts (e.g. gray → accent) as it fills.

**Firing (auto — confirmed choice):**
1. The instant either source completes, gameplay input is ignored for the animation (~400ms): the bottom 4 rows flash 3× then collapse; everything above shifts down 4 rows.
2. Clears the bottom 4 visible rows **unconditionally** — filled or not. If the stack is shorter than 4 rows, it still fires (clearing mostly empty rows — this is the honest reading of "clean the 4 rows at the bottom"; revisit with the client after playtest).
3. Scoring: flat `POWER_SCORE_BONUS` (default 600 × level). Power-cleared rows do **not** count toward the 10-lines-per-level counter, do **not** increment combo, and do **not** affect back-to-back state.
4. After firing: both sources reset (combo counter continues normally, timer restarts at 0).
5. If the currently falling piece overlaps the cleared zone, it simply keeps falling from where it is (no reposition needed — rows below it vanished, gravity handles it).

Edge cases the implementer must handle: power firing during lock delay (finish the fire, then re-evaluate whether the piece is still grounded); power firing on the same tick as a line clear (resolve the line clear first, then the power).

---

## 5. Input — buttons + gesture layer (client requirement 3)

Both active at all times. Implement with **Pointer Events** on the board canvas only (buttons handle their own events).

### 5.1 Gesture vocabulary (product owner's spec, plus two natural extensions)
| Gesture | Action | Detection rule |
|---|---|---|
| **Tap** | Rotate CW | pointerup with < 10px total movement and < 200ms duration |
| **Double-tap** | Hard drop | second tap starts within `DOUBLE_TAP_WINDOW` (250ms) of first tap's pointerup, within 30px of it |
| **Drag left/right** | Move piece | horizontal movement quantized to board cells: each `cellWidth` px of finger travel from drag origin = 1 cell move (owner's "drag to left meaning move left") |
| **Drag down** (extension, flag to client) | Soft drop | vertical downward movement > `cellHeight` px while not in horizontal drag |
| **Long-press** (extension, flag to client) | Hold piece | pointer held ≥ 500ms with < 10px movement |

### 5.2 The tap vs double-tap conflict — resolve it, don't ignore it
Naive double-tap detection means the first tap already rotated the piece before the second tap arrives. Waiting 250ms before rotating would make rotation feel laggy — unacceptable. **Required approach:**
- Rotate **immediately** on the first tap (zero latency).
- If a second tap lands within the window → **undo the first tap's rotation** (rotate CCW back, using the piece's pre-tap state; if the un-rotation is blocked by a kick failure, skip the undo), **then** hard drop.
- Net effect: single taps feel instant; double-tap drops the piece in its pre-tap orientation, which is what the player intended when they double-tapped.

### 5.3 Drag rules
- A pointer sequence is classified once: whichever axis first exceeds 12px wins (horizontal = move-drag, vertical-down = soft-drop-drag); it keeps that classification until pointerup. This prevents diagonal jitter from firing both.
- During a move-drag, the piece follows the finger column-quantized (compute target column from total dx, move step-by-step with collision checks — never teleport through walls).
- A drag that ends quickly with small movement still counts as a tap (rules in 5.1 take precedence).

---

## 6. `config.js` — every tunable in one place

```js
const CONFIG = {
  GRID_PRESETS: { short: { cols: 10, rows: 15 }, standard: { cols: 10, rows: 20 } },
  HIDDEN_ROWS: 2,
  NEXT_QUEUE: 3,
  LOCK_DELAY_MS: 500, LOCK_RESET_CAP: 15,
  DAS_MS: 170, ARR_MS: 50,
  SOFT_DROP_FACTOR: 20,
  LEVEL_CAP: 15, LINES_PER_LEVEL: 10,
  POWER_COMBO_TRIGGER: 2, POWER_TIME_TRIGGER_MS: 90000,
  POWER_ROWS: 4, POWER_SCORE_BONUS: 600, POWER_ANIM_MS: 400,
  TAP_MAX_MS: 200, TAP_MAX_PX: 10, DOUBLE_TAP_WINDOW_MS: 250,
  DRAG_AXIS_LOCK_PX: 12, LONG_PRESS_MS: 500,
  COLORS: { /* guideline piece colors + flat UI palette */ },
};
```
All gameplay constants live here so the client-tuning session is config edits, not code changes.

---

## 7. Implementation order (milestones for the executing agent)

1. **M1 — Engine core, headless:** board array, piece data, spawn, move/rotate + SRS kicks, gravity tick, lock delay, line clear, 7-bag. Verify with the node test script (§8) before any rendering.
2. **M2 — Render + loop:** canvas board, falling piece, ghost, fixed-timestep loop, grid chooser screen wired to both presets.
3. **M3 — Buttons:** full button bar with DAS/ARR; playable game end-to-end; scoring/level/combo HUD.
4. **M4 — Gestures:** recognizer per §5, layered over buttons; settings toggle to hide buttons.
5. **M5 — Power:** charge meter (both sources), auto-fire animation, edge cases from §4.
6. **M6 — Polish:** game-over screen, localStorage persistence, gesture guide overlay, flat-UI pass (radii ≤ 6px, LINE/Notion flatness), devicePixelRatio crispness.

Commit per milestone: `feat: M<n> <name>`.

## 8. Verification

- **Headless engine tests (node, no framework):** a `test.js` the agent writes alongside the engine: 7-bag fairness over 70 deals (each piece exactly 10×); SRS kick cases — T-spin-slot rotation, I-piece wall kicks at both walls, rotation rejection when fully blocked; line-clear bookkeeping (single/double/triple/tetris + combo counter sequence); lock-delay reset cap (16th reset locks); power: fires at combo 3, fires at 90s, resets both sources, doesn't advance level.
- **Manual on-phone checklist:** run a local server (`python3 -m http.server` in `web/`) and open on the phone (or preview browser at 375×812 mobile preset): chooser shows both grids at correct aspect; every button and every gesture in §5.1 works; double-tap drops in pre-tap orientation; drag never pushes a piece through a wall; no browser scroll/zoom/pull-to-refresh during play; power bar visibly fills from both sources; 10×15 and 10×20 both complete a full game to game-over.
- **Feel targets:** rotation latency imperceptible (< 1 frame); DAS feels like standard mobile Tetris; the accumulator keeps gravity identical on 60 Hz vs 120 Hz screens.

## Sources
- [Tetris Guideline — TetrisWiki](https://tetris.wiki/Tetris_Guideline)
- [Super Rotation System (SRS, incl. kick tables) — TetrisWiki](https://tetris.wiki/Super_Rotation_System)
- [SRS — Hard Drop Tetris Wiki](https://harddrop.com/wiki/SRS)
- [Tetris Guideline — Hard Drop Tetris Wiki](https://harddrop.com/wiki/Tetris_Guideline)
- [Tetris in Vanilla JS: SRS, 7-bag, logic/render separation — DEV Community](https://dev.to/sendotltd/tetris-in-vanilla-js-srs-rotation-7-bag-randomizer-and-why-you-should-separate-game-logic-from-4d25)
