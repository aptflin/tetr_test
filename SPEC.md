# 俄羅斯方塊 — Specification of record

Consolidated 2026-08-18 from `PLAN.md`, `PLAN-R3.md` and `PLAN-R4.md`, which described three
successive states of the same build and overlapped heavily. Full history is in `git log`.

[README.md](README.md) describes how the game behaves **today** and how to run it — read that first.
This file holds the two things the README should not carry: the Tetris rules reference, and the
log of decisions and who made them.

---

## A. Decision log

| Date | Decision | Made by |
|---|---|---|
| 08-17 | Vanilla JS + Canvas, no framework, no build step | owner |
| 08-17 | All player-facing text Traditional Chinese; code stays English | owner |
| 08-17 | Guideline rules: SRS + kicks, 7-bag, 0.5s lock delay, ghost | coach, approved |
| 08-17 | Dark ALENZA theme, single Bridgestone-red accent | owner, from the concept deck |
| 08-17 | Double-tap hard drop **removed**; hard drop is button-only | owner |
| 08-17 | No drag axis lock — soft drop and steering run together | owner, from playtest |
| 08-18 | 60-second round; ends on time or top-out | owner, from the deck |
| 08-18 | Power unlocks at 15s, **fired by the player**, 2 uses, flat bonus | owner, from the deck |
| 08-18 | 3s cooldown between the two power uses | coach — **not in the deck**, confirm with client |
| 08-18 | Hold **removed entirely** (slot, long-press, keyboard) | owner |
| 08-18 | NEXT inline in the clock bar: 剩餘 \| Next \| 分 | owner |
| 08-18 | 10×20 **removed**; 10×15 is the only grid | owner, from the deck |
| 08-18 | Tire drawn on a top overlay, not inside the board canvas | owner (bug report) |
| 08-18 | Impact shake is **unconditional** — no reduced-motion check | owner, deliberate a11y trade-off |
| 08-18 | Sound kit C (機械), synthesised, no audio files | owner, after auditioning three kits |
| 08-18 | Mobile browser is the target surface | owner |

## B. Still open — needs a client answer

| The deck says | This build | Why it is open |
|---|---|---|
| 1 point per cleared cell | Guideline scoring (100/300/500/800 × level) | replaces the whole scoring model |
| Colours mean 胎噪音 / 抓地力 / 路面震動 | 7 decorative colours | needs a legend and a tutorial screen |
| Texture or icons for colour-blind players | colour only | accessibility requirement from the deck |
| — | 3s power cooldown, +900 bonus | both tuned locally, neither in the deck |

## C. Out of scope (deliberately)

T-spin detection · 180° rotation · scoreboard persistence · LIFF SDK integration · back-end.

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

