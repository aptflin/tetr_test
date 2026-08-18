/* =============================================================================
   test.js — headless engine tests. No framework, no dependencies.
       node web/test.js

   The browser files are plain scripts with no module boilerplate, so we load
   them by evaluating their source in one shared scope and returning the
   symbols we want to poke at.
   ========================================================================== */

const fs = require('fs');
const path = require('path');

const src = ['config.js', 'pieces.js', 'engine.js']
  .map((f) => fs.readFileSync(path.join(__dirname, f), 'utf8'))
  .join('\n');

const api = new Function(
  src + '\nreturn { CONFIG, PIECES, PIECE_TYPES, Engine, refillQueue, createGame, collides, lockPiece };'
)();

const { CONFIG, PIECES, PIECE_TYPES, Engine, refillQueue } = api;

/* --- tiny test harness ---------------------------------------------------- */

let passed = 0;
const failures = [];

function check(name, fn) {
  try {
    fn();
    passed++;
    console.log('  ok   ' + name);
  } catch (err) {
    failures.push(name + ' — ' + err.message);
    console.log('  FAIL ' + name + '\n         ' + err.message);
  }
}

function eq(actual, expected, what) {
  if (actual !== expected) {
    throw new Error((what || 'value') + ': expected ' + expected + ', got ' + actual);
  }
}

function ok(cond, what) {
  if (!cond) throw new Error(what || 'expected truthy');
}

function group(title) { console.log('\n' + title); }

/* Deterministic RNG so failures are reproducible. */
function seededRng(seed) {
  let s = seed >>> 0;
  return function () {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/* Defaults to the first configured preset, so removing or renaming one does
   not silently break every test that just wants "a game". */
function freshGame(presetKey) {
  const key = presetKey || Object.keys(CONFIG.GRID_PRESETS)[0];
  return Engine.createGame(CONFIG.GRID_PRESETS[key], seededRng(42));
}

function clearBoard(g) {
  for (let y = 0; y < g.totalRows; y++) g.board[y].fill(null);
}

/* Fill the bottom `count` rows completely. */
function fillBottomRows(g, count) {
  for (let i = 0; i < count; i++) g.board[g.totalRows - 1 - i].fill('I');
}

/* Park the falling piece somewhere it cannot create extra full rows. */
function parkPiece(g, type) {
  g.current = { type: type || 'O', rot: 0, x: 0, y: CONFIG.HIDDEN_ROWS - 1 };
  g.pieceId++;
}

/* Run the engine until it leaves a transient state (clearing / power). */
function settle(g, maxSteps) {
  let steps = maxSteps || 200;
  while ((g.state === 'clearing' || g.state === 'power') && steps-- > 0) {
    Engine.tick(g, 16.67, {});
  }
}

/* --- 1. 7-bag randomiser -------------------------------------------------- */

group('7-bag randomiser');

check('70 draws yield exactly 10 of each piece', () => {
  const fake = { bag: [], queue: [], rng: seededRng(7) };
  for (let i = 0; i < 70; i++) refillQueue(fake);
  const counts = {};
  fake.queue.forEach((t) => { counts[t] = (counts[t] || 0) + 1; });
  PIECE_TYPES.forEach((t) => eq(counts[t], 10, 'count of ' + t));
});

check('no piece repeats more than twice in a row across bag joins', () => {
  const fake = { bag: [], queue: [], rng: seededRng(11) };
  for (let i = 0; i < 350; i++) refillQueue(fake);
  let run = 1;
  for (let i = 1; i < fake.queue.length; i++) {
    run = fake.queue[i] === fake.queue[i - 1] ? run + 1 : 1;
    ok(run <= 2, 'run of ' + fake.queue[i] + ' reached ' + run + ' at index ' + i);
  }
});

check('the queue always holds NEXT_QUEUE previews', () => {
  const g = freshGame();
  eq(g.queue.length, CONFIG.NEXT_QUEUE, 'queue length');
});

/* --- 2. SRS rotation and wall kicks --------------------------------------- */

group('SRS rotation & wall kicks');

check('T against the right wall kicks left when rotating CW (3>0)', () => {
  const g = freshGame();
  clearBoard(g);
  g.current = { type: 'T', rot: 3, x: 8, y: 5 };
  ok(Engine.tryRotate(g, +1), 'rotation should succeed via a kick');
  eq(g.current.rot, 0, 'rotation state');
  eq(g.current.x, 7, 'kicked x');
});

check('I against the right wall kicks left when rotating CW (1>2)', () => {
  const g = freshGame();
  clearBoard(g);
  g.current = { type: 'I', rot: 1, x: 7, y: 5 };
  ok(Engine.tryRotate(g, +1), 'rotation should succeed via a kick');
  eq(g.current.rot, 2, 'rotation state');
  eq(g.current.x, 6, 'kicked x');
});

check('rotation is rejected when every kick collides', () => {
  const g = freshGame();
  for (let y = 0; y < g.totalRows; y++) g.board[y].fill('I');
  // Carve out exactly the cells a T occupies in its spawn state.
  const px = 3, py = 10;
  PIECES.T.states[0].forEach(([cx, cy]) => { g.board[py + cy][px + cx] = null; });
  g.current = { type: 'T', rot: 0, x: px, y: py };
  eq(Engine.tryRotate(g, +1), false, 'rotate CW');
  eq(Engine.tryRotate(g, -1), false, 'rotate CCW');
  eq(g.current.rot, 0, 'rotation state unchanged');
});

check('O never rotates', () => {
  const g = freshGame();
  clearBoard(g);
  g.current = { type: 'O', rot: 0, x: 3, y: 5 };
  eq(Engine.tryRotate(g, +1), false, 'O rotation');
  eq(g.current.rot, 0, 'rotation state');
});

check('every piece has 4 states of 4 cells', () => {
  PIECE_TYPES.forEach((t) => {
    eq(PIECES[t].states.length, 4, t + ' state count');
    PIECES[t].states.forEach((cells, i) => eq(cells.length, 4, t + ' state ' + i + ' cell count'));
  });
});

/* --- 3. Line clears, scoring, combo --------------------------------------- */

group('line clears, scoring & combo');

function clearRows(g, n) {
  fillBottomRows(g, n);
  parkPiece(g);
  api.lockPiece(g);
  settle(g);
}

check('a single scores 100 at level 1', () => {
  const g = freshGame();
  clearBoard(g);
  clearRows(g, 1);
  eq(g.score, 100, 'score');
  eq(g.lines, 1, 'lines');
  eq(g.combo, 0, 'combo');
});

check('a double scores 300, a triple 500, a tetris 800', () => {
  [[2, 300], [3, 500], [4, 800]].forEach(([rows, expected]) => {
    const g = freshGame();
    clearBoard(g);
    clearRows(g, rows);
    eq(g.score, expected, rows + '-row clear score');
    eq(g.lines, rows, rows + '-row clear line count');
  });
});

check('combo counts consecutive clearing placements and pays out', () => {
  const g = freshGame();
  clearBoard(g);
  clearRows(g, 1);
  eq(g.combo, 0, 'combo after 1st clear');
  eq(g.score, 100, 'score after 1st clear');

  clearRows(g, 1);
  eq(g.combo, 1, 'combo after 2nd clear');
  eq(g.score, 100 + 100 + 50, 'score after 2nd clear (base + 50x1x1 combo)');
});

check('a placement with no clear resets the combo to -1', () => {
  const g = freshGame();
  clearBoard(g);
  clearRows(g, 1);
  eq(g.combo, 0, 'combo after clear');
  parkPiece(g);
  api.lockPiece(g);
  settle(g);
  eq(g.combo, -1, 'combo after a non-clearing placement');
});

check('back-to-back tetris pays 1.5x', () => {
  const g = freshGame();
  clearBoard(g);
  clearRows(g, 4);
  const first = g.score;
  eq(first, 800, 'first tetris');
  clearRows(g, 4);
  // second tetris: 800 x 1.5 = 1200, plus combo 1 => 50 x 1 x level
  const level = g.level;
  eq(g.score, first + 1200 + 50 * 1 * level, 'second tetris with b2b + combo');
});

check('level rises every 10 lines', () => {
  const g = freshGame();
  clearBoard(g);
  for (let i = 0; i < 3; i++) clearRows(g, 4);
  eq(g.lines, 12, 'lines');
  eq(g.level, 2, 'level');
});

/* --- 4. Lock delay -------------------------------------------------------- */

group('lock delay');

check('moving refreshes the lock timer, capped at LOCK_RESET_CAP', () => {
  const g = freshGame();
  clearBoard(g);
  g.current = { type: 'O', rot: 0, x: 3, y: 5 };
  g.current.y = Engine.ghostY(g);
  Engine.tick(g, 1, {});
  ok(g.grounded, 'piece should be grounded');

  // spawn() zeroes lockResets, so sample the peak while the piece is alive.
  const startId = g.pieceId;
  let peakResets = 0;
  for (let i = 0; i < 60 && g.pieceId === startId; i++) {
    Engine.tryMove(g, i % 2 === 0 ? -1 : 1, 0);
    peakResets = Math.max(peakResets, g.lockResets);
    Engine.tick(g, 100, {});
  }
  eq(peakResets, CONFIG.LOCK_RESET_CAP, 'lock resets should stop at the cap');
  ok(g.pieceId !== startId, 'infinite stalling must not be possible — the piece has to lock');
});

check('a grounded piece locks after LOCK_DELAY_MS with no input', () => {
  const g = freshGame();
  clearBoard(g);
  g.current = { type: 'O', rot: 0, x: 3, y: 5 };
  g.current.y = Engine.ghostY(g);
  const startId = g.pieceId;
  Engine.tick(g, 1, {});
  Engine.tick(g, CONFIG.LOCK_DELAY_MS + 1, {});
  settle(g);
  ok(g.pieceId !== startId, 'a new piece should have spawned');
});

/* --- 5. Hard drop & ghost ------------------------------------------------- */

group('hard drop & ghost');

check('ghost sits on the floor and hard drop scores 2 per cell', () => {
  const g = freshGame();
  clearBoard(g);
  g.current = { type: 'O', rot: 0, x: 3, y: CONFIG.HIDDEN_ROWS - 1 };
  const from = g.current.y;
  const target = Engine.ghostY(g);
  ok(target > from, 'ghost must be below the piece');
  g.score = 0;
  Engine.hardDrop(g);
  eq(g.score, (target - from) * 2, 'hard drop points');
});

check('hard drop cannot pass through a stack', () => {
  const g = freshGame();
  clearBoard(g);
  fillBottomRows(g, 3);
  g.current = { type: 'O', rot: 0, x: 3, y: CONFIG.HIDDEN_ROWS - 1 };
  const target = Engine.ghostY(g);
  // O occupies box rows 0-1, so its lowest cell must rest on top of the stack.
  eq(target + 1, g.totalRows - 3 - 1, 'resting row');
});

/* --- 6. The power (掃底) --------------------------------------------------- */

group('power — 掃底, fired by the player');

check('line clears no longer fire the power', () => {
  const g = freshGame();
  clearBoard(g);
  clearRows(g, 1);
  clearRows(g, 1);
  clearRows(g, 1);
  eq(g.combo, 2, 'combo reached the old trigger value');
  eq(g.state, 'playing', 'but nothing auto-fires any more');
  eq(g.powerUses, 0, 'no charge spent');
});

check('the power is locked before POWER_UNLOCK_MS and ready after', () => {
  const g = freshGame();
  clearBoard(g);
  g.elapsedMs = CONFIG.POWER_UNLOCK_MS - 100;
  eq(Engine.powerReady(g), false, 'still locked at 14.9s');
  eq(Engine.firePower(g), false, 'firing early does nothing');
  eq(g.state, 'playing', 'state untouched');

  g.elapsedMs = CONFIG.POWER_UNLOCK_MS;
  eq(Engine.powerReady(g), true, 'ready at exactly 15s');
});

check('the unlock is driven by the clock through tick()', () => {
  const g = freshGame();
  clearBoard(g);
  let steps = 0;
  while (!Engine.powerReady(g) && steps++ < 2000) Engine.tick(g, 100, {});
  ok(Engine.powerReady(g), 'tick() should unlock the power');
  ok(g.elapsedMs >= CONFIG.POWER_UNLOCK_MS, 'unlocked at the right moment');
});

check('firing sweeps the bottom rows and drops the stack onto the floor', () => {
  const g = freshGame();
  clearBoard(g);
  const sweepTop = g.totalRows - CONFIG.POWER_ROWS;
  g.board[sweepTop - 1][0] = 'T';
  for (let i = 0; i < CONFIG.POWER_ROWS; i++) g.board[g.totalRows - 1 - i][5] = 'Z';

  g.level = 1;
  g.score = 0;
  g.lines = 7;
  g.elapsedMs = CONFIG.POWER_UNLOCK_MS;
  parkPiece(g);
  ok(Engine.firePower(g), 'fire should be accepted');
  settle(g);

  eq(g.score, CONFIG.POWER_SCORE_BONUS, 'flat bonus');
  eq(g.lines, 7, 'power rows must NOT count as lines');
  eq(g.powerUses, 1, 'one charge spent');
  eq(g.board[g.totalRows - 1][0], 'T', 'the marker should land on the floor');
  eq(g.board[g.totalRows - 1][5], null, 'the swept junk should be gone');
});

check('the bonus is FLAT — not multiplied by level', () => {
  const g = freshGame();
  clearBoard(g);
  g.level = 3;
  g.score = 0;
  g.elapsedMs = CONFIG.POWER_UNLOCK_MS;
  parkPiece(g);
  Engine.firePower(g);
  settle(g);
  eq(g.score, CONFIG.POWER_SCORE_BONUS, 'level 3 must pay the same 300');
});

check('a cooldown blocks an immediate second fire, then lets it through', () => {
  const g = freshGame();
  clearBoard(g);
  g.elapsedMs = CONFIG.POWER_UNLOCK_MS;
  parkPiece(g);
  Engine.firePower(g);
  settle(g);
  eq(Engine.powerReady(g), false, 'on cooldown right after firing');
  eq(Engine.firePower(g), false, 'a second tap is ignored');

  let steps = 0;
  while (!Engine.powerReady(g) && steps++ < 500) Engine.tick(g, 100, {});
  eq(Engine.powerReady(g), true, 'ready again after the cooldown');
  ok(Engine.firePower(g), 'the second charge fires');
  settle(g);
  eq(g.powerUses, 2, 'two charges spent');
});

check('only POWER_MAX_USES charges exist per game', () => {
  const g = freshGame();
  clearBoard(g);
  g.elapsedMs = CONFIG.POWER_UNLOCK_MS;
  parkPiece(g);
  for (let i = 0; i < CONFIG.POWER_MAX_USES; i++) {
    Engine.firePower(g);
    settle(g);
    g.powerCooldownMs = 0;
  }
  eq(g.powerUses, CONFIG.POWER_MAX_USES, 'both charges spent');
  eq(Engine.powerReady(g), false, 'no third charge');
  eq(Engine.firePower(g), false, 'firing a third time is refused');
  eq(Engine.powerUsesLeft(g), 0, 'uses left reads zero');
});

check('the meter fills toward the unlock', () => {
  const g = freshGame();
  clearBoard(g);
  g.elapsedMs = 0;
  eq(Engine.powerProgress(g), 0, 'empty at the start');
  g.elapsedMs = CONFIG.POWER_UNLOCK_MS / 2;
  eq(Engine.powerProgress(g), 0.5, 'half way');
  g.elapsedMs = CONFIG.POWER_UNLOCK_MS * 2;
  eq(Engine.powerProgress(g), 1, 'capped at full');
});

group('the 60-second clock');

check('a new game starts with a full clock', () => {
  const g = freshGame();
  eq(g.timeLeftMs, CONFIG.GAME_DURATION_MS, 'time left');
  eq(g.overReason, null, 'no ending yet');
});

check('running out of time ends the game with overReason "time"', () => {
  const g = freshGame();
  clearBoard(g);
  g.timeLeftMs = 200;
  let steps = 0;
  while (g.state !== 'over' && steps++ < 100) Engine.tick(g, 100, {});
  eq(g.state, 'over', 'game state');
  eq(g.overReason, 'time', 'ending reason');
  eq(g.timeLeftMs, 0, 'clock clamped at zero');
});

check('topping out reports overReason "topout", not "time"', () => {
  const g = freshGame();
  clearBoard(g);
  for (let y = 1; y <= 2; y++) for (let x = 3; x <= 6; x++) g.board[y][x] = 'I';
  parkPiece(g);
  api.lockPiece(g);
  settle(g);
  eq(g.state, 'over', 'game state');
  eq(g.overReason, 'topout', 'ending reason');
});

check('the clock PAUSES during the power animation', () => {
  const g = freshGame();
  clearBoard(g);
  g.elapsedMs = CONFIG.POWER_UNLOCK_MS;
  parkPiece(g);
  Engine.firePower(g);
  eq(g.state, 'power', 'sweeping');
  const before = g.timeLeftMs;
  for (let i = 0; i < 10 && g.state === 'power'; i++) Engine.tick(g, 16.67, {});
  eq(g.timeLeftMs, before, 'the countdown must not run during the sweep');
});

check('the clock runs during a line-clear animation', () => {
  const g = freshGame();
  clearBoard(g);
  fillBottomRows(g, 1);
  parkPiece(g);
  api.lockPiece(g);
  eq(g.state, 'clearing', 'clearing');
  const before = g.timeLeftMs;
  Engine.tick(g, 50, {});
  ok(g.timeLeftMs < before, 'the countdown keeps running while rows clear');
});


group('presets & game over');

check('every configured preset builds a board of the right size', () => {
  const keys = Object.keys(CONFIG.GRID_PRESETS);
  ok(keys.length >= 1, 'at least one preset must exist');
  keys.forEach((key) => {
    const preset = CONFIG.GRID_PRESETS[key];
    const g = Engine.createGame(preset, seededRng(1));
    eq(g.cols, preset.cols, key + ' cols');
    eq(g.visibleRows, preset.rows, key + ' visible rows');
    eq(g.board.length, preset.rows + CONFIG.HIDDEN_ROWS, key + ' board array height');
    eq(g.board[0].length, preset.cols, key + ' row width');
  });
});

check('10x20 is gone — 10x15 is the only grid', () => {
  const keys = Object.keys(CONFIG.GRID_PRESETS);
  eq(keys.length, 1, 'preset count');
  eq(CONFIG.GRID_PRESETS[keys[0]].rows, 15, 'the remaining preset is 15 rows');
});

check('a blocked spawn ends the game', () => {
  const g = freshGame();
  clearBoard(g);
  // Block the spawn columns without completing any row, so nothing clears away.
  for (let y = 1; y <= 2; y++) for (let x = 3; x <= 6; x++) g.board[y][x] = 'I';
  parkPiece(g);              // parks at x=0, clear of the blocked columns
  api.lockPiece(g);
  settle(g);
  eq(g.state, 'over', 'game state');
});

check('a full board clears itself rather than ending the game', () => {
  const g = freshGame();
  clearBoard(g);
  for (let y = CONFIG.HIDDEN_ROWS; y < g.totalRows; y++) g.board[y].fill('I');
  parkPiece(g);
  api.lockPiece(g);
  settle(g);
  eq(g.state, 'playing', 'every row was complete, so every row clears');
});

check('gravity accelerates with level', () => {
  ok(Engine.gravityMsForLevel(1) > Engine.gravityMsForLevel(5), 'level 5 faster than 1');
  ok(Engine.gravityMsForLevel(5) > Engine.gravityMsForLevel(10), 'level 10 faster than 5');
  eq(Math.round(Engine.gravityMsForLevel(1)), 1000, 'level 1 is 1000ms/row');
});

/* --- report --------------------------------------------------------------- */

console.log('\n' + '='.repeat(52));
if (failures.length === 0) {
  console.log(passed + ' passed, 0 failed');
  process.exit(0);
} else {
  console.log(passed + ' passed, ' + failures.length + ' FAILED');
  failures.forEach((f) => console.log('  - ' + f));
  process.exit(1);
}
