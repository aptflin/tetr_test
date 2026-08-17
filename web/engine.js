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

    powerTimeMs: 0,
    powerCharged: false,
    powerAnim: 0,
    powerRows: [],      // rows being swept, for the render flash

    clearAnim: 0,
    clearingRows: [],

    state: 'playing',   // playing | clearing | power | over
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
    gameOver(g);          // block out
  }
}

function gameOver(g) {
  g.state = 'over';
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
    if (collides(g, g.current.type, 0, g.current.x, g.current.y)) gameOver(g);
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

  if (allHidden) { gameOver(g); return; }   // lock out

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

  g.score += points;
  g.lines += n;
  g.level = Math.min(CONFIG.LEVEL_CAP, 1 + Math.floor(g.lines / CONFIG.LINES_PER_LEVEL));

  if (g.combo >= CONFIG.POWER_COMBO_TRIGGER) g.powerCharged = true;

  g.state = 'playing';
  afterPlacement(g);
}

/* Between one piece locking and the next spawning: the power gets first call. */
function afterPlacement(g) {
  if (g.state === 'over') return;
  if (g.powerCharged) { startPower(g); return; }
  spawn(g);
}

/* --- the power: 掃底 / bottom sweep --------------------------------------- */

function startPower(g) {
  g.powerCharged = false;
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
  g.score += CONFIG.POWER_SCORE_BONUS * g.level;
  g.stats.powerFires++;
  // Power rows are NOT lines: no level progress, no combo, no back-to-back change.
  g.powerRows = [];
  g.powerTimeMs = 0;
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
    g.stats.timeMs += dt;
    g.clearAnim -= dt;
    if (g.clearAnim <= 0) finishLineClear(g);
    return;
  }

  if (g.state === 'power') {
    g.stats.timeMs += dt;
    g.powerAnim -= dt;
    if (g.powerAnim <= 0) finishPower(g);
    return;
  }

  g.stats.timeMs += dt;
  g.powerTimeMs += dt;
  if (g.powerTimeMs >= CONFIG.POWER_TIME_TRIGGER_MS) g.powerCharged = true;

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
      return;                         // state may now be clearing / power / over
    }
  } else {
    g.grounded = false;
    g.lockTimer = 0;
  }

  // A timer-charged power fires mid-fall, without waiting for the piece to land.
  if (g.powerCharged && g.state === 'playing') startPower(g);
}

/* --- read-only helpers for the UI ----------------------------------------- */

function powerProgress(g) {
  const byCombo = Math.max(0, g.combo) / CONFIG.POWER_COMBO_TRIGGER;
  const byTime = g.powerTimeMs / CONFIG.POWER_TIME_TRIGGER_MS;
  return Math.max(0, Math.min(1, Math.max(byCombo, byTime)));
}

const Engine = {
  createGame, tick, tryMove, tryRotate, hardDrop, holdPiece, ghostY,
  powerProgress, gravityMsForLevel, collides, lockPiece, startPower,
};
