/* =============================================================================
   main.js — screens, the game loop, and the HUD.

   The loop is a fixed-timestep accumulator: real frame time goes into a
   bucket and the engine is stepped in constant 1/60s slices. Gravity and lock
   delay therefore behave identically on a 60Hz and a 120Hz phone.
   ========================================================================== */

(function () {
  const STEP_MS = 1000 / 60;
  const MAX_FRAME_MS = 100;       // a backgrounded tab must not fast-forward
  const LS_PRESET = 'tetris.preset';
  const LS_BUTTONS = 'tetris.showButtons';

  const el = (id) => document.getElementById(id);

  const screens = { choose: el('screen-choose'), game: el('screen-game') };
  const overlays = { over: el('overlay-over'), settings: el('overlay-settings') };

  const boardCanvas = el('board');
  const holdCanvas = el('hold-canvas');
  const nextCanvas = el('next-canvas');

  let game = null;
  let input = null;
  let boardCtx = null, holdCtx = null, nextCtx = null;
  let cell = 24;
  let rafId = null;
  let lastTime = 0;
  let accumulator = 0;
  let lastHudKey = '';

  /* --- strings ----------------------------------------------------------- */

  function applyStrings() {
    document.querySelectorAll('[data-str]').forEach((node) => {
      const key = node.getAttribute('data-str');
      if (CONFIG.STRINGS[key]) node.textContent = CONFIG.STRINGS[key];
    });
    // Icon-only controls: the Chinese label becomes the accessible name, since
    // writing it as textContent would wipe out the inline SVG.
    document.querySelectorAll('[data-aria]').forEach((node) => {
      const key = node.getAttribute('data-aria');
      if (CONFIG.STRINGS[key]) node.setAttribute('aria-label', CONFIG.STRINGS[key]);
    });
    document.title = CONFIG.STRINGS.title;
  }

  /* --- screens ----------------------------------------------------------- */

  function showScreen(name) {
    Object.keys(screens).forEach((k) => screens[k].classList.toggle('is-on', k === name));
  }

  function showOverlay(name, on) {
    overlays[name].classList.toggle('is-on', !!on);
  }

  /* --- chooser ----------------------------------------------------------- */

  function paintThumbs() {
    const last = localStorage.getItem(LS_PRESET);
    document.querySelectorAll('.card').forEach((card) => {
      const key = card.getAttribute('data-preset');
      const preset = CONFIG.GRID_PRESETS[key];
      const box = card.querySelector('.card-thumb');
      const canvas = card.querySelector('canvas');
      const w = Math.max(60, box.clientWidth);
      const h = Math.max(80, box.clientHeight);
      const ctx = Render.setupCanvas(canvas, w, h);
      Render.drawGridThumb(ctx, preset.cols, preset.rows, w, h);
      card.classList.toggle('is-last', key === last);
      const tag = card.querySelector('.card-tag');
      if (tag) tag.hidden = key !== last;
    });
  }

  /* --- layout ------------------------------------------------------------ */

  function layout() {
    if (!game) return;

    // Size the previews FIRST: they sit in the top bar, so their height decides
    // how much room is left for the board. Measuring the board before they are
    // sized hands it the leftovers of a top bar full of default 300x150 canvases.
    const previewCell = Math.max(7, Math.min(11, Math.round(window.innerWidth / 42)));
    holdCtx = Render.setupCanvas(holdCanvas, previewCell * 4 + 4, previewCell * 3);
    nextCtx = Render.setupCanvas(nextCanvas, previewCell * 4 + 4, previewCell * 3 * CONFIG.NEXT_QUEUE);
    holdCanvas.dataset.cell = previewCell;
    nextCanvas.dataset.cell = previewCell;

    // #board is absolutely positioned, so it never feeds back into this measure.
    const wrap = boardCanvas.parentElement;
    cell = Render.cellSizeFor(game.cols, game.visibleRows, wrap.clientWidth, wrap.clientHeight);
    boardCtx = Render.setupCanvas(boardCanvas, game.cols * cell, game.visibleRows * cell);

    draw();
  }

  /* --- drawing & HUD ----------------------------------------------------- */

  function draw() {
    if (!game || !boardCtx) return;
    Render.drawBoard(boardCtx, game, cell);

    const pc = Number(holdCanvas.dataset.cell) || 9;
    Render.drawPreview(holdCtx, [game.hold], holdCanvas.clientWidth, holdCanvas.clientHeight, pc);
    Render.drawPreview(nextCtx, game.queue.slice(0, CONFIG.NEXT_QUEUE),
      nextCanvas.clientWidth, nextCanvas.clientHeight, pc);

    updateHud();
  }

  function updateHud() {
    const combo = Math.max(0, game.combo);
    const key = [game.score, game.level, game.lines, combo].join('|');
    if (key !== lastHudKey) {
      lastHudKey = key;
      el('stat-score').textContent = game.score;
      el('stat-level').textContent = game.level;
      el('stat-lines').textContent = game.lines;
      el('stat-combo').textContent = combo;
    }

    const p = Engine.powerProgress(game);
    const fill = el('power-fill');
    fill.style.width = (p * 100).toFixed(1) + '%';
    const ready = p >= 1 || game.state === 'power';
    fill.classList.toggle('is-ready', ready);
    el('power-pct').textContent = ready
      ? CONFIG.STRINGS.powerFire
      : Math.round(p * 100) + '%';
  }

  function formatTime(ms) {
    const total = Math.floor(ms / 1000);
    return Math.floor(total / 60) + ':' + String(total % 60).padStart(2, '0');
  }

  /* --- loop -------------------------------------------------------------- */

  function frame(now) {
    rafId = requestAnimationFrame(frame);
    const dt = Math.min(MAX_FRAME_MS, now - lastTime);
    lastTime = now;
    accumulator += dt;

    let steps = 0;
    while (accumulator >= STEP_MS && steps < 8) {
      Engine.tick(game, STEP_MS, input.state);
      accumulator -= STEP_MS;
      steps++;
      if (game.state === 'over') break;
    }
    if (steps >= 8) accumulator = 0;    // fell behind; drop the backlog

    draw();

    if (game.state === 'over') {
      stopLoop();
      endGame();
    }
  }

  function startLoop() {
    stopLoop();
    lastTime = performance.now();
    accumulator = 0;
    rafId = requestAnimationFrame(frame);
  }

  function stopLoop() {
    if (rafId !== null) { cancelAnimationFrame(rafId); rafId = null; }
  }

  /* --- game lifecycle ---------------------------------------------------- */

  function startGame(presetKey) {
    const preset = CONFIG.GRID_PRESETS[presetKey];
    localStorage.setItem(LS_PRESET, presetKey);
    game = Engine.createGame(preset);
    window.__game = game;        // debug handle: lets a console or test driver poke at state
    lastHudKey = '';
    input.reset();

    el('grid-name').textContent = preset.cols + ' × ' + preset.rows;
    showOverlay('over', false);
    showScreen('game');
    layout();
    startLoop();
  }

  function endGame() {
    el('over-score').textContent = game.score;
    el('over-lines').textContent = game.lines;
    el('over-combo').textContent = game.stats.maxCombo;
    el('over-time').textContent = formatTime(game.stats.timeMs);
    showOverlay('over', true);
  }

  /* --- wiring ------------------------------------------------------------ */

  function init() {
    applyStrings();

    input = createInput(boardCanvas, {
      game: () => game,
      cellSize: () => cell,
      onAction: draw,
    });
    input.bindButtons(el('controls'));
    input.bindKeys();
    window.__input = input;      // debug handle, same purpose as window.__game

    document.querySelectorAll('.card').forEach((card) => {
      card.addEventListener('click', () => startGame(card.getAttribute('data-preset')));
    });

    el('btn-again').addEventListener('click', () => {
      startGame(localStorage.getItem(LS_PRESET) || 'standard');
    });
    el('btn-change').addEventListener('click', () => {
      stopLoop();
      showOverlay('over', false);
      showScreen('choose');
      requestAnimationFrame(paintThumbs);
    });

    el('btn-settings').addEventListener('click', () => showOverlay('settings', true));
    el('btn-close-settings').addEventListener('click', () => showOverlay('settings', false));

    const toggle = el('toggle-buttons');
    const showButtons = localStorage.getItem(LS_BUTTONS) !== 'false';
    toggle.checked = showButtons;
    el('controls').classList.toggle('is-hidden', !showButtons);
    toggle.addEventListener('change', () => {
      localStorage.setItem(LS_BUTTONS, String(toggle.checked));
      el('controls').classList.toggle('is-hidden', !toggle.checked);
      layout();
    });

    window.addEventListener('resize', () => {
      if (screens.game.classList.contains('is-on')) layout(); else paintThumbs();
    });

    // A phone that locks or switches app must not resume with a huge dt.
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { stopLoop(); }
      else if (game && game.state !== 'over' && screens.game.classList.contains('is-on')) { startLoop(); }
    });

    // Kill pinch-zoom and pull-to-refresh inside the game area.
    document.addEventListener('gesturestart', (e) => e.preventDefault());
    document.addEventListener('touchmove', (e) => {
      if (screens.game.classList.contains('is-on')) e.preventDefault();
    }, { passive: false });

    requestAnimationFrame(paintThumbs);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
