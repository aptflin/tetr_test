/* =============================================================================
   input.js — two input layers, both live at the same time:
     * the on-screen buttons (client requirement)
     * a gesture layer on the board (product owner's experiment)

   Gesture map (revised 2026-08-17):
     tap          -> rotate CW
     drag L/R     -> move, quantised to whole cells
     drag down    -> soft drop, and left/right keeps working at the same time
     hard drop    -> BUTTON ONLY. The double-tap gesture was removed, which
                     also removed the rotate-then-undo trick it needed.
     hold         -> REMOVED 2026-08-18 with the 保留 slot. Engine.holdPiece
                     still exists; rebinding it is one line here.
   ========================================================================== */

function createInput(canvas, hooks) {
  /* hooks: { game(), cellSize(), onAction() } — onAction fires after anything
     that changes the board, so main.js can repaint immediately. */

  const state = { softDrop: false };

  const touch = {
    id: null, x0: 0, y0: 0, t0: 0,
    dragging: false,     // the finger has travelled far enough to be a drag
    movedCells: 0,       // horizontal cells applied so far this drag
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
    // Five controls: ↶ ← → ↓ ⏬. There is no hold button and no hold gesture
    // (removed 2026-08-18). Every lookup is optional so a layout change can
    // drop a control without breaking the rest.
    const find = (act) => root.querySelector('[data-act="' + act + '"]');
    const onHold = (act, down, up) => { const el = find(act); if (el) bindHold(el, down, up); };
    const onRepeat = (act, fn) => { const el = find(act); if (el) bindRepeat(el, fn); };

    onRepeat('left', () => act((g) => Engine.tryMove(g, -1, 0)));
    onRepeat('right', () => act((g) => Engine.tryMove(g, 1, 0)));
    onRepeat('soft-step', () => act((g) => Engine.tryMove(g, 0, 1)));
    // ↶ in the mockup is counter-clockwise; tap-to-rotate stays clockwise, so
    // between them the player can reach any orientation in one step.
    onHold('rotate', () => act((g) => Engine.tryRotate(g, -1)));
    onHold('hard', () => act((g) => Engine.hardDrop(g)));
    onHold('soft', () => { state.softDrop = true; }, () => { state.softDrop = false; });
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
  }

  function onMove(e) {
    if (e.pointerId !== touch.id) return;
    e.preventDefault();
    const dx = e.clientX - touch.x0;
    const dy = e.clientY - touch.y0;

    if (!touch.dragging) {
      if (Math.abs(dx) < CONFIG.DRAG_START_PX && Math.abs(dy) < CONFIG.DRAG_START_PX) return;
      touch.dragging = true;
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
    state.softDrop = false;

    const dt = performance.now() - touch.t0;
    const dist = Math.hypot(e.clientX - touch.x0, e.clientY - touch.y0);
    const wasTap = !touch.dragging &&
                   dt <= CONFIG.TAP_MAX_MS && dist <= CONFIG.TAP_MAX_PX;

    touch.id = null;
    touch.dragging = false;
    if (!wasTap) return;

    // With the double tap gone, a tap rotates and nothing has to wait to find
    // out whether a second tap is coming.
    act((g) => Engine.tryRotate(g, 1));
  }

  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', (e) => {
    if (e.pointerId !== touch.id) return;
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
  }

  return { state, bindButtons, bindKeys, reset };
}
