/* =============================================================================
   engine.js — pure game logic. No DOM, no canvas, no timers of its own.
   Everything is driven by Engine.tick(game, dtMs, input) plus the direct
   action calls (tryMove / tryRotate / hardDrop / hold).

   This file is loadable in node for the headless tests (see test.js), which
   is the whole reason rendering lives somewhere else.
   ========================================================================== */

/* --- helpers -------------------------------------------------------------- */

function emptyBoard(cols, totalRows) {
  const b = [];
  for (let y = 0; y < totalRows; y++) b.push(new Array(cols).fill(null));
  return b;
}

/* Guideline fall speed: (0.8 - (level-1)*0.007) ^ (level-1) seconds per row. */
function gravityMsForLevel(level) {
  const base = 0.8 - (level - 1) * 0.007;
  return Math.max(1, Math.pow(Math.max(base, 0.02), level - 1) * 1000);
}

function shuffled(list, rng) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/* --- construction --------------------------------------------------------- */

function createGame(preset, rng) {
  const cols = preset.cols;
  const totalRows = preset.rows + CONFIG.HIDDEN_ROWS;
  const g = {
    presetKey: preset.key,
    cols,
    visibleRows: preset.rows,
    totalRows,
    board: emptyBoard(cols, totalRows),
    rng: rng || Math.random,

    bag: [],
    queue: [],
    current: null,
    pieceId: 0,
    hold: null,
    holdUsed: false,

    score: 0,
    lines: 0,
    level: 1,
    combo: -1,          // -1 = no streak; 0 after the first clearing placement
    backToBack: false,

    gravityAcc: 0,
    lockTimer: 0,
    lockResets: 0,
    grounded: false,

    // Power: unlocks on the clock, fired by the player, capped per game.
    elapsedMs: 0,
    powerUses: 0,
    powerCooldownMs: 0,
    powerAnnounced: false,
    lastWarnSec: null,
    powerAnim: 0,
    powerRows: [],      // rows being swept, for the render flash

    timeLeftMs: CONFIG.GAME_DURATION_MS,
    overReason: null,   // 'time' | 'topout'

    clearAnim: 0,
    clearingRows: [],

    state: 'playing',   // playing | clearing | power | over
    // Things that just happened, drained once per frame by main.js. The engine
    // stays pure — it names events, it does not make noise.
    events: [],
    stats: { maxCombo: 0, timeMs: 0, powerFires: 0 },
  };
  for (let i = 0; i < CONFIG.NEXT_QUEUE + 1; i++) refillQueue(g);
  spawn(g);
  return g;
}

/* --- 7-bag randomiser ----------------------------------------------------- */

function refillQueue(g) {
  if (g.bag.length === 0) g.bag = shuffled(PIECE_TYPES, g.rng);
  g.queue.push(g.bag.pop());
}

function takeFromQueue(g) {
  const type = g.queue.shift();
  while (g.queue.length < CONFIG.NEXT_QUEUE) refillQueue(g);
  return type;
}

/* --- collision & placement ------------------------------------------------ */

function collides(g, type, rot, px, py) {
  const cells = PIECES[type].states[rot];
  for (let i = 0; i < cells.length; i++) {
    const x = px + cells[i][0];
    const y = py + cells[i][1];
    if (x < 0 || x >= g.cols) return true;
    if (y >= g.totalRows) return true;
    if (y >= 0 && g.board[y][x]) return true;
  }
  return false;
}

function spawn(g) {
  const type = takeFromQueue(g);
  const piece = {
    type,
    rot: 0,
    x: PIECES[type].spawnX,
    // Spawn on the LAST hidden row so the piece is partly visible at once —
    // a fully hidden spawn feels like input lag on a phone.
    y: CONFIG.HIDDEN_ROWS - 1,
  };
  g.current = piece;
  g.pieceId++;
  g.gravityAcc = 0;
  g.lockTimer = 0;
  g.lockResets = 0;
  g.grounded = false;
  if (collides(g, piece.type, piece.rot, piece.x, piece.y)) {
    g.current = piece;
    gameOver(g, 'topout');   // block out
  }
}

function gameOver(g, reason) {
  g.state = 'over';
  g.overReason = reason || 'topout';
  g.events.push('gameOver');
}

/* Successful move/rotate refreshes the lock timer, up to the reset cap. */
function onPieceMoved(g) {
  if (g.grounded && g.lockResets < CONFIG.LOCK_RESET_CAP) {
    g.lockTimer = 0;
    g.lockResets++;
  }
}

/* --- actions (called directly by input.js) -------------------------------- */

function tryMove(g, dx, dy) {
  if (g.state !== 'playing' || !g.current) return false;
  const c = g.current;
  if (collides(g, c.type, c.rot, c.x + dx, c.y + dy)) return false;
  c.x += dx;
  c.y += dy;
  if (dx !== 0) g.events.push('move');
  onPieceMoved(g);
  if (!collides(g, c.type, c.rot, c.x, c.y + 1)) g.grounded = false;
  return true;
}

function tryRotate(g, dir) {
  if (g.state !== 'playing' || !g.current) return false;
  const c = g.current;
  if (c.type === 'O') return false;
  const from = c.rot;
  const to = (from + (dir > 0 ? 1 : 3)) % 4;
  const table = c.type === 'I' ? KICKS_I : KICKS_JLSTZ;
  const tests = table[from + '>' + to];
  for (let i = 0; i < tests.length; i++) {
    const nx = c.x + tests[i][0];
    const ny = c.y - tests[i][1];   // published +y is UP; board +y is DOWN
    if (!collides(g, c.type, to, nx, ny)) {
      c.rot = to;
      c.x = nx;
      c.y = ny;
      g.events.push('rotate');
      onPieceMoved(g);
      if (!collides(g, c.type, c.rot, c.x, c.y + 1)) g.grounded = false;
      return true;
    }
  }
  return false;
}

function ghostY(g) {
  if (!g.current) return 0;
  const c = g.current;
  let y = c.y;
  while (!collides(g, c.type, c.rot, c.x, y + 1)) y++;
  return y;
}

function hardDrop(g) {
  if (g.state !== 'playing' || !g.current) return false;
  const target = ghostY(g);
  const dropped = target - g.current.y;
  if (dropped > 0) g.score += dropped * 2;
  g.events.push('hardDrop');
  g.current.y = target;
  lockPiece(g);
  return true;
}

function holdPiece(g) {
  if (g.state !== 'playing' || !g.current || g.holdUsed) return false;
  const incoming = g.hold;
  g.hold = g.current.type;
  g.holdUsed = true;
  if (incoming) {
    g.current = { type: incoming, rot: 0, x: PIECES[incoming].spawnX, y: CONFIG.HIDDEN_ROWS - 1 };
    g.pieceId++;
    g.gravityAcc = 0;
    g.lockTimer = 0;
    g.lockResets = 0;
    g.grounded = false;
    if (collides(g, g.current.type, 0, g.current.x, g.current.y)) gameOver(g, 'topout');
  } else {
    spawn(g);
    g.holdUsed = true;   // spawn() does not know about hold; re-assert
  }
  return true;
}

/* --- locking, line clears, scoring ---------------------------------------- */

function lockPiece(g) {
  const c = g.current;
  const cells = PIECES[c.type].states[c.rot];
  let allHidden = true;
  for (let i = 0; i < cells.length; i++) {
    const x = c.x + cells[i][0];
    const y = c.y + cells[i][1];
    if (y >= 0 && y < g.totalRows) g.board[y][x] = c.type;
    if (y >= CONFIG.HIDDEN_ROWS) allHidden = false;
  }
  g.current = null;
  g.holdUsed = false;
  g.events.push('lock');

  if (allHidden) { gameOver(g, 'topout'); return; }   // lock out

  const full = [];
  for (let y = 0; y < g.totalRows; y++) {
    let complete = true;
    for (let x = 0; x < g.cols; x++) if (!g.board[y][x]) { complete = false; break; }
    if (complete) full.push(y);
  }

  if (full.length > 0) {
    g.clearingRows = full;
    g.clearAnim = CONFIG.CLEAR_ANIM_MS;
    g.state = 'clearing';
  } else {
    g.combo = -1;
    afterPlacement(g);
  }
}

function finishLineClear(g) {
  const n = g.clearingRows.length;

  for (let i = 0; i < g.clearingRows.length; i++) {
    g.board.splice(g.clearingRows[i], 1);
    g.board.unshift(new Array(g.cols).fill(null));
  }
  g.clearingRows = [];

  const base = { 1: 100, 2: 300, 3: 500, 4: 800 }[n] || 0;
  let points = base * g.level;
  if (n === 4 && g.backToBack) points = Math.floor(points * 1.5);
  g.backToBack = n === 4;

  g.combo++;
  if (g.combo > 0) points += 50 * g.combo * g.level;
  if (g.combo > g.stats.maxCombo) g.stats.maxCombo = g.combo;

  g.events.push(n >= 4 ? 'tetris' : (n === 3 ? 'clear3' : 'clear1'));
  g.score += points;
  g.lines += n;
  g.level = Math.min(CONFIG.LEVEL_CAP, 1 + Math.floor(g.lines / CONFIG.LINES_PER_LEVEL));

  g.state = 'playing';
  afterPlacement(g);
}

/* Between one piece locking and the next spawning. The power no longer takes a
   turn here — the player fires it, not the game (deck spec, 2026-08-18). */
function afterPlacement(g) {
  if (g.state === 'over') return;
  spawn(g);
}

/* --- the power: 掃底 / bottom sweep --------------------------------------- */

function startPower(g) {
  g.events.push('powerFire');
  g.state = 'power';
  g.powerAnim = CONFIG.POWER_ANIM_MS;
  g.powerRows = [];
  for (let i = 0; i < CONFIG.POWER_ROWS; i++) {
    const y = g.totalRows - 1 - i;
    if (y >= CONFIG.HIDDEN_ROWS) g.powerRows.push(y);
  }
}

function finishPower(g) {
  // Sweep the bottom rows unconditionally — filled or not.
  for (let i = 0; i < g.powerRows.length; i++) {
    g.board.splice(g.totalRows - 1, 1);
    g.board.unshift(new Array(g.cols).fill(null));
  }
  g.score += CONFIG.POWER_SCORE_BONUS;      // flat, NOT x level (deck: 舒適加成 +300)
  g.powerUses++;
  g.powerCooldownMs = CONFIG.POWER_COOLDOWN_MS;
  g.stats.powerFires++;
  // Power rows are NOT lines: no level progress, no combo, no back-to-back change.
  g.powerRows = [];
  g.powerAnim = 0;
  g.state = 'playing';

  if (!g.current) {
    spawn(g);
  } else {
    // The falling piece stays put; rows vanished beneath it, so re-check footing.
    g.grounded = collides(g, g.current.type, g.current.rot, g.current.x, g.current.y + 1);
    if (!g.grounded) { g.lockTimer = 0; }
  }
}

/* --- the tick ------------------------------------------------------------- */

function tick(g, dt, input) {
  if (g.state === 'over') return;
  const softDrop = !!(input && input.softDrop);

  if (g.state === 'clearing') {
    advanceClock(g, dt);
    if (g.state === 'over') return;
    g.clearAnim -= dt;
    if (g.clearAnim <= 0) finishLineClear(g);
    return;
  }

  if (g.state === 'power') {
    // The countdown PAUSES for the sweep animation (deck: 動畫期間建議暫停倒數).
    g.stats.timeMs += dt;
    g.powerAnim -= dt;
    if (g.powerAnim <= 0) finishPower(g);
    return;
  }

  advanceClock(g, dt);
  if (g.state === 'over') return;

  if (!g.current) { spawn(g); if (g.state === 'over') return; }

  const step = gravityMsForLevel(g.level) / (softDrop ? CONFIG.SOFT_DROP_FACTOR : 1);
  g.gravityAcc += dt;
  let guard = 64;                     // stops a huge dt from freezing the loop
  while (g.gravityAcc >= step && guard-- > 0) {
    g.gravityAcc -= step;
    if (!collides(g, g.current.type, g.current.rot, g.current.x, g.current.y + 1)) {
      g.current.y++;
      if (softDrop) g.score += 1;
      g.grounded = false;
      g.lockTimer = 0;
    } else {
      g.grounded = true;
      break;
    }
  }

  if (collides(g, g.current.type, g.current.rot, g.current.x, g.current.y + 1)) {
    g.grounded = true;
    g.lockTimer += dt;
    if (g.lockTimer >= CONFIG.LOCK_DELAY_MS) {
      lockPiece(g);
      return;                         // state may now be clearing / over
    }
  } else {
    g.grounded = false;
    g.lockTimer = 0;
  }
}

/* The 60-second clock. Runs while playing and clearing, never during the
   power animation. Hitting zero ends the game — that is the normal ending. */
function advanceClock(g, dt) {
  g.stats.timeMs += dt;
  g.elapsedMs += dt;
  if (g.powerCooldownMs > 0) g.powerCooldownMs = Math.max(0, g.powerCooldownMs - dt);
  if (!g.powerAnnounced && g.elapsedMs >= CONFIG.POWER_UNLOCK_MS && g.powerUses === 0) {
    g.powerAnnounced = true;
    g.events.push('powerReady');
  }
  // Last ten seconds: one tick per whole second.
  const secs = Math.ceil(g.timeLeftMs / 1000);
  if (secs <= 10 && secs > 0 && secs !== g.lastWarnSec) {
    g.lastWarnSec = secs;
    g.events.push('warning');
  }
  g.timeLeftMs -= dt;
  if (g.timeLeftMs <= 0) {
    g.timeLeftMs = 0;
    gameOver(g, 'time');
  }
}

/* --- the power: fired by the player ---------------------------------------- */

function powerReady(g) {
  return g.state === 'playing'
    && g.elapsedMs >= CONFIG.POWER_UNLOCK_MS
    && g.powerUses < CONFIG.POWER_MAX_USES
    && g.powerCooldownMs <= 0;
}

function firePower(g) {
  if (!powerReady(g)) return false;
  startPower(g);
  return true;
}

/* --- read-only helpers for the UI ----------------------------------------- */

/* Hand over everything that happened since the last call, and clear the queue. */
function drainEvents(g) {
  if (!g.events.length) return null;
  const out = g.events.slice();
  g.events.length = 0;
  return out;
}

function powerProgress(g) {
  if (g.elapsedMs >= CONFIG.POWER_UNLOCK_MS && g.powerCooldownMs > 0) {
    return 1 - g.powerCooldownMs / CONFIG.POWER_COOLDOWN_MS;   // cooldown refill
  }
  return Math.max(0, Math.min(1, g.elapsedMs / CONFIG.POWER_UNLOCK_MS));
}

function powerUsesLeft(g) {
  return Math.max(0, CONFIG.POWER_MAX_USES - g.powerUses);
}

const Engine = {
  createGame, tick, tryMove, tryRotate, hardDrop, holdPiece, ghostY,
  powerProgress, powerUsesLeft, powerReady, firePower, drainEvents,
  gravityMsForLevel, collides, lockPiece, startPower,
};
