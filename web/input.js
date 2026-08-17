/* =============================================================================
   input.js — two input layers, both live at the same time:
     * the on-screen buttons (client requirement)
     * a gesture layer on the board (product owner's experiment)

   Gesture map (revised 2026-08-17):
     tap          -> rotate CW
     drag L/R     -> move, quantised to whole cells
     drag down    -> soft drop, and left/right keeps working at the same time
     long press   -> hold piece
     hard drop    -> BUTTON ONLY. The double-tap gesture was removed, which
                     also removed the rotate-then-undo trick it needed.
   ========================================================================== */

function createInput(canvas, hooks) {
  /* hooks: { game(), cellSize(), onAction() } — onAction fires after anything
     that changes the board, so main.js can repaint immediately. */

  const state = { softDrop: false };

  const touch = {
    id: null, x0: 0, y0: 0, t0: 0,
    dragging: false,     // the finger has travelled far enough to be a drag
    movedCells: 0,       // horizontal cells applied so far this drag
    longPressTimer: null,
    consumed: false,     // a long press already handled this pointer
  };

  function act(fn) {
    const g = hooks.game();
    if (!g || g.state === 'over') return;
    fn(g);
    if (hooks.onAction) hooks.onAction();
  }

  /* --- buttons ----------------------------------------------------------- */

  function bindHold(el, onDown, onUp) {
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      try { el.setPointerCapture(e.pointerId); } catch (_) { /* pointer already gone */ }
      el.classList.add('is-down');
      onDown();
    });
    const up = () => { el.classList.remove('is-down'); if (onUp) onUp(); };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('lostpointercapture', up);
  }

  /* Hold-to-repeat: fire once, wait DAS, then repeat every ARR. */
  function bindRepeat(el, action) {
    let dasTimer = null;
    let arrTimer = null;
    const stop = () => {
      if (dasTimer) { clearTimeout(dasTimer); dasTimer = null; }
      if (arrTimer) { clearInterval(arrTimer); arrTimer = null; }
    };
    bindHold(el, () => {
      stop();
      action();
      dasTimer = setTimeout(() => { arrTimer = setInterval(action, CONFIG.ARR_MS); }, CONFIG.DAS_MS);
    }, stop);
  }

  function bindButtons(root) {
    const find = (act) => root.querySelector('[data-act="' + act + '"]');

    bindRepeat(find('left'), () => act((g) => Engine.tryMove(g, -1, 0)));
    bindRepeat(find('right'), () => act((g) => Engine.tryMove(g, 1, 0)));
    bindHold(find('rotate'), () => act((g) => Engine.tryRotate(g, 1)));
    bindHold(find('hold'), () => act((g) => Engine.holdPiece(g)));
    bindHold(find('hard'), () => act((g) => Engine.hardDrop(g)));
    bindHold(find('soft'), () => { state.softDrop = true; }, () => { state.softDrop = false; });
  }

  /* --- gestures ---------------------------------------------------------- */

  function onDown(e) {
    if (touch.id !== null) return;
    e.preventDefault();
    try { canvas.setPointerCapture(e.pointerId); } catch (_) { /* pointer already gone */ }
    touch.id = e.pointerId;
    touch.x0 = e.clientX;
    touch.y0 = e.clientY;
    touch.t0 = performance.now();
    touch.dragging = false;
    touch.movedCells = 0;
    touch.consumed = false;
    touch.longPressTimer = setTimeout(() => {
      if (!touch.dragging) {
        act((g) => Engine.holdPiece(g));
        touch.consumed = true;
      }
    }, CONFIG.LONG_PRESS_MS);
  }

  function onMove(e) {
    if (e.pointerId !== touch.id || touch.consumed) return;
    e.preventDefault();
    const dx = e.clientX - touch.x0;
    const dy = e.clientY - touch.y0;

    if (!touch.dragging) {
      if (Math.abs(dx) < CONFIG.DRAG_START_PX && Math.abs(dy) < CONFIG.DRAG_START_PX) return;
      touch.dragging = true;
      clearTimeout(touch.longPressTimer);
    }

    // No axis lock: both axes are read from the same drag, every move. A player
    // dragging a piece down still wants to steer it, so soft drop and left/right
    // run together instead of one excluding the other.
    const cell = hooks.cellSize() || 24;
    const want = Math.round(dx / cell);
    while (touch.movedCells < want) { act((g) => Engine.tryMove(g, 1, 0)); touch.movedCells++; }
    while (touch.movedCells > want) { act((g) => Engine.tryMove(g, -1, 0)); touch.movedCells--; }

    state.softDrop = dy > CONFIG.DRAG_SOFT_DROP_PX;   // dragging up does nothing
  }

  function onUp(e) {
    if (e.pointerId !== touch.id) return;
    e.preventDefault();
    clearTimeout(touch.longPressTimer);
    state.softDrop = false;

    const dt = performance.now() - touch.t0;
    const dist = Math.hypot(e.clientX - touch.x0, e.clientY - touch.y0);
    const wasTap = !touch.consumed && !touch.dragging &&
                   dt <= CONFIG.TAP_MAX_MS && dist <= CONFIG.TAP_MAX_PX;

    touch.id = null;
    touch.dragging = false;
    if (!wasTap) { touch.consumed = false; return; }

    // With the double tap gone, a tap rotates and nothing has to wait to find
    // out whether a second tap is coming.
    act((g) => Engine.tryRotate(g, 1));
  }

  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', (e) => {
    if (e.pointerId !== touch.id) return;
    clearTimeout(touch.longPressTimer);
    touch.id = null;
    touch.dragging = false;
    state.softDrop = false;
  });

  /* Keyboard, for testing on a desktop browser. */
  function bindKeys() {
    const down = (e) => {
      const map = {
        ArrowLeft:  () => act((g) => Engine.tryMove(g, -1, 0)),
        ArrowRight: () => act((g) => Engine.tryMove(g, 1, 0)),
        ArrowUp:    () => act((g) => Engine.tryRotate(g, 1)),
        KeyZ:       () => act((g) => Engine.tryRotate(g, -1)),
        Space:      () => act((g) => Engine.hardDrop(g)),
        KeyC:       () => act((g) => Engine.holdPiece(g)),
      };
      if (e.code === 'ArrowDown') { state.softDrop = true; e.preventDefault(); return; }
      if (map[e.code]) { e.preventDefault(); map[e.code](); }
    };
    const up = (e) => { if (e.code === 'ArrowDown') state.softDrop = false; };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
  }

  function reset() {
    state.softDrop = false;
    touch.id = null;
    touch.dragging = false;
    touch.consumed = false;
    clearTimeout(touch.longPressTimer);
  }

  return { state, bindButtons, bindKeys, reset };
}
