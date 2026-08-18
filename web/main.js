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
  const LS_SOUND = 'tetris.sound';

  const el = (id) => document.getElementById(id);

  /* localStorage throws, not returns null, when a browser blocks site data —
     private windows, "block all cookies", file:// pages, and some in-app
     WebViews (LINE's included). Remembering the last grid is a nicety; it must
     never be able to stop the game from starting. */
  const store = {
    get(key) { try { return localStorage.getItem(key); } catch (_) { return null; } },
    set(key, value) { try { localStorage.setItem(key, value); } catch (_) { /* not fatal */ } },
  };

  /* Bind only if the element exists: a markup change should cost one control,
     not the whole init (and with it every click handler after this line). */
  function on(id, event, handler) {
    const node = el(id);
    if (node) node.addEventListener(event, handler);
    else console.warn('[tetris] missing element:', id);
  }

  const screens = { choose: el('screen-choose'), game: el('screen-game') };
  const overlays = { over: el('overlay-over'), settings: el('overlay-settings') };

  const boardCanvas = el('board');
  const nextCanvas = el('next-canvas');
  const fxCanvas = el('fx-canvas');

  let game = null;
  let input = null;
  let boardCtx = null, nextCtx = null, fxCtx = null;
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
    const last = store.get(LS_PRESET);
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

    // Size the NEXT strip FIRST: it sits above the board, so its height decides
    // how much room is left. Measuring the board first would hand it the
    // leftovers of a strip still holding a default 300x150 canvas.
    // Each slot is 4 cells wide (an I piece) and pieces are at most 2 cells tall.
    // The strip now shares one bar with the clock and the score, so it gets a
    // smaller cell than it did when it had a row to itself.
    const previewCell = Math.max(6, Math.min(10, Math.round(window.innerWidth / 44)));
    nextCtx = Render.setupCanvas(
      nextCanvas,
      (previewCell * 4 + 6) * CONFIG.NEXT_QUEUE,
      previewCell * 2 + 4
    );
    nextCanvas.dataset.cell = previewCell;

    // Effects overlay spans the whole game screen.
    fxCtx = Render.setupCanvas(fxCanvas, screens.game.clientWidth, screens.game.clientHeight);

    // #board is absolutely positioned, so it never feeds back into this measure.
    // The rail is a real flex sibling, so wrap.clientWidth already excludes it.
    const wrap = boardCanvas.parentElement;
    cell = Render.cellSizeFor(game.cols, game.visibleRows, wrap.clientWidth, wrap.clientHeight);
    boardCtx = Render.setupCanvas(boardCanvas, game.cols * cell, game.visibleRows * cell);

    draw();
  }

  /* --- drawing & HUD ----------------------------------------------------- */

  function draw() {
    if (!game || !boardCtx) return;

    // One geometry, two consumers: the board erases up to the tire's leading
    // edge, the overlay draws the tire itself on top of everything.
    let sweep = null;
    if (game.state === 'power' && game.powerRows.length) {
      const wrap = boardCanvas.parentElement;
      sweep = Render.powerGeometry(
        game, cell,
        wrap.offsetLeft + boardCanvas.offsetLeft,
        wrap.offsetTop + boardCanvas.offsetTop,
        fxCanvas.clientWidth
      );
    }
    Render.drawBoard(boardCtx, game, cell, sweep ? sweep.eraseTo : null);
    if (fxCtx) Render.drawFx(fxCtx, fxCanvas.clientWidth, fxCanvas.clientHeight, sweep);

    const pc = Number(nextCanvas.dataset.cell) || 10;
    Render.drawPreview(nextCtx, game.queue.slice(0, CONFIG.NEXT_QUEUE),
      nextCanvas.clientWidth, nextCanvas.clientHeight, pc, true);

    updateHud();
  }

  function updateHud() {
    const key = [game.score, Math.ceil(game.timeLeftMs / 1000)].join('|');
    if (key !== lastHudKey) {
      lastHudKey = key;
      el('stat-score').textContent = game.score.toLocaleString('en-US');
      el('clock-value').textContent = formatTime(game.timeLeftMs);
      el('clock').classList.toggle('is-urgent', game.timeLeftMs <= 10000);
    }
    updatePowerButton();
  }

  /* One button, three faces: locked (filling bar) / ready (red pill) / spent. */
  function updatePowerButton() {
    const btn = el('power-btn');
    const S = CONFIG.STRINGS;
    const ready = Engine.powerReady(game);
    const left = Engine.powerUsesLeft(game);
    const spent = left === 0;

    btn.classList.toggle('is-ready', ready);
    btn.classList.toggle('is-spent', spent);
    el('power-fill').style.width = (spent ? 0 : Engine.powerProgress(game) * 100) + '%';
    el('power-tire').hidden = !ready;

    if (spent) {
      el('power-label').textContent = S.powerSpent;
      el('power-uses').textContent = '';
    } else if (ready) {
      el('power-label').textContent = S.powerReady;
      el('power-uses').textContent = '剩 ' + left + ' 次';
    } else {
      const secs = Math.max(0, Math.ceil((CONFIG.POWER_UNLOCK_MS - game.elapsedMs) / 1000));
      el('power-label').textContent = game.powerCooldownMs > 0 ? S.power : secs + S.powerLocked;
      el('power-uses').textContent = '剩 ' + left + ' 次';
    }
  }

  /* The tire lands: lurch the whole screen right and let it settle back.
     Restarting mid-flight needs the class removed and a reflow forced, or the
     browser treats it as the same animation and ignores the re-add. */
  /* Fires on every device, under every OS setting — see the note on
     CONFIG.SHAKE_PX. The flash rides along with the shake rather than
     replacing it, so the hit reads even on a small screen. */
  function shakeScreen() {
    const node = screens.game;
    node.classList.remove('is-shaking', 'is-impact');
    void node.offsetWidth;                       // restart if one is mid-flight
    node.classList.add('is-shaking');
    if (CONFIG.SHAKE_FLASH) node.classList.add('is-impact');
  }

  function formatTime(ms) {
    const total = Math.max(0, Math.ceil(ms / 1000));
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

    playEvents();
    draw();

    if (game.state === 'over') {
      stopLoop();
      endGame();
    }
  }

  /* One frame can produce several events (a hard drop locks and clears in the
     same tick). Deduplicate so a single frame never stacks the same sound on
     itself, and drop 'move' when something louder happened alongside it. */
  function playEvents() {
    const list = Engine.drainEvents(game);
    if (!list) return;
    const seen = {};
    const loud = list.indexOf('lock') !== -1 || list.indexOf('hardDrop') !== -1;
    list.forEach((id) => {
      if (seen[id]) return;
      if (id === 'move' && loud) return;
      seen[id] = true;
      Sound.play(id);
    });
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
    store.set(LS_PRESET, presetKey);
    game = Engine.createGame(preset);
    window.__game = game;        // debug handle: lets a console or test driver poke at state
    lastHudKey = '';
    input.reset();

    el('grid-name').textContent = preset.cols + ' × ' + preset.rows;
    showOverlay('over', false);
    showScreen('game');
    layout();
    // The screen was display:none a moment ago, so the first measurement can
    // land before the browser has finished laying it out — which collapses the
    // board to its minimum cell size. Measure again once a frame has passed.
    requestAnimationFrame(() => { layout(); });
    startLoop();
  }

  function endGame() {
    const S = CONFIG.STRINGS;
    el('over-reason').textContent = game.overReason === 'time' ? S.reasonTime : S.reasonTopOut;
    el('over-score').textContent = game.score.toLocaleString('en-US');
    el('over-lines').textContent = game.lines;
    el('over-combo').textContent = game.stats.maxCombo;
    el('over-time').textContent = formatTime(game.stats.timeMs);
    showOverlay('over', true);
  }

  /* --- wiring ------------------------------------------------------------ */

  function init() {
    // Browsers refuse to start audio before a real gesture; the first tap or
    // key press anywhere is enough, and once is enough.
    const unlockAudio = () => Sound.unlock();
    ['pointerdown', 'keydown'].forEach((evt) =>
      window.addEventListener(evt, unlockAudio, { once: true }));

    // Publish the shake tunables to CSS once, so config.js stays the only
    // place the numbers live.
    const rootStyle = document.documentElement.style;
    rootStyle.setProperty('--shake-px', CONFIG.SHAKE_PX + 'px');
    rootStyle.setProperty('--shake-ms', CONFIG.SHAKE_MS + 'ms');
    rootStyle.setProperty('--shake-board', String(CONFIG.SHAKE_BOARD_EXTRA));
    rootStyle.setProperty('--shake-tilt', CONFIG.SHAKE_TILT_DEG + 'deg');
    screens.game.addEventListener('animationend', (e) => {
      if (e.target !== screens.game) return;      // ignore the board's own animation
      screens.game.classList.remove('is-shaking', 'is-impact');
    });

    // The chooser is the only way into the game, so it gets wired before
    // anything that could fail. Everything below is recoverable; this is not.
    document.querySelectorAll('.card').forEach((card) => {
      card.addEventListener('click', () => startGame(card.getAttribute('data-preset')));
    });

    applyStrings();
    // Sprites upgrade the flat colours whenever they finish loading — never awaited.
    Render.loadAssets(() => { if (game) draw(); });
    if (el('power-tire')) el('power-tire').src = CONFIG.ASSETS.tire;

    input = createInput(boardCanvas, {
      game: () => game,
      cellSize: () => cell,
      onAction: draw,
    });
    input.bindButtons(el('controls'));
    input.bindKeys();
    window.__input = input;      // debug handle, same purpose as window.__game

    on('btn-again', 'click', () => {
      startGame(store.get(LS_PRESET) || Object.keys(CONFIG.GRID_PRESETS)[0]);
    });
    on('btn-change', 'click', () => {
      stopLoop();
      showOverlay('over', false);
      showScreen('choose');
      requestAnimationFrame(paintThumbs);
    });

    // The power is fired by the player now, not by the engine.
    on('power-btn', 'click', () => {
      if (!game || !Engine.firePower(game)) return;
      shakeScreen();
      Sound.unlock();
      // 短暫震動回饋 (deck slide 5). Browsers reject this without a real tap,
      // and on desktop it does not exist at all — never let it break the fire.
      try { if (navigator.vibrate) navigator.vibrate(60); } catch (_) {}
      draw();
    });

    on('btn-settings', 'click', () => showOverlay('settings', true));
    on('btn-close-settings', 'click', () => showOverlay('settings', false));

    const toggle = el('toggle-buttons');
    const showButtons = store.get(LS_BUTTONS) !== 'false';
    toggle.checked = showButtons;
    el('controls').classList.toggle('is-hidden', !showButtons);
    toggle.addEventListener('change', () => {
      store.set(LS_BUTTONS, String(toggle.checked));
      el('controls').classList.toggle('is-hidden', !toggle.checked);
      layout();
    });

    const soundToggle = el('toggle-sound');
    if (soundToggle) {
      const soundOn = store.get(LS_SOUND) !== 'false';
      soundToggle.checked = soundOn;
      Sound.setEnabled(soundOn);
      soundToggle.addEventListener('change', () => {
        store.set(LS_SOUND, String(soundToggle.checked));
        Sound.setEnabled(soundToggle.checked);
        if (soundToggle.checked) Sound.play('rotate');   // confirm it is back
      });
    }

    // Mobile browsers resize the viewport when the address bar slides away, and
    // again on rotation. visualViewport catches cases plain resize misses.
    const relayout = () => {
      if (screens.game.classList.contains('is-on')) layout(); else paintThumbs();
    };
    window.addEventListener('resize', relayout);
    window.addEventListener('orientationchange', () => setTimeout(relayout, 250));
    if (window.visualViewport) window.visualViewport.addEventListener('resize', relayout);

    // The belt to those braces: watch the playfield box itself. Some mobile
    // browsers resize the viewport without firing a usable resize event, and a
    // board wider than the screen is the one failure a player cannot ignore.
    if (window.ResizeObserver) {
      let last = '';
      new ResizeObserver((entries) => {
        const box = entries[0].contentRect;
        const key = Math.round(box.width) + 'x' + Math.round(box.height);
        if (key === last) return;
        last = key;
        if (game && screens.game.classList.contains('is-on')) layout();
      }).observe(boardCanvas.parentElement);
    }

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

    // With a single preset there is nothing to choose, so go straight in.
    // Add a second entry to CONFIG.GRID_PRESETS and the chooser returns.
    const presetKeys = Object.keys(CONFIG.GRID_PRESETS);
    if (presetKeys.length < 2) {
      const changeBtn = el('btn-change');
      if (changeBtn) changeBtn.hidden = true;
      startGame(presetKeys[0]);
    } else {
      requestAnimationFrame(paintThumbs);
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
