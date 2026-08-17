/* =============================================================================
   render.js — all canvas drawing. Reads game state, never changes it.
   ========================================================================== */

/* Size a canvas for the device pixel ratio so blocks stay crisp on retina. */
function setupCanvas(canvas, cssW, cssH) {
  const dpr = window.devicePixelRatio || 1;
  canvas.style.width = cssW + 'px';
  canvas.style.height = cssH + 'px';
  canvas.width = Math.round(cssW * dpr);
  canvas.height = Math.round(cssH * dpr);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}

/* Largest whole-pixel cell that fits the available box. */
function cellSizeFor(cols, rows, availW, availH) {
  return Math.max(8, Math.floor(Math.min(availW / cols, availH / rows)));
}

/* One block. Flat fill, 1px darker edge, 1px gap — no gradients, no gloss. */
function drawCell(ctx, px, py, size, color, alpha) {
  ctx.globalAlpha = alpha === undefined ? 1 : alpha;
  ctx.fillStyle = color;
  ctx.fillRect(px, py, size - 1, size - 1);
  ctx.strokeStyle = CONFIG.COLORS.cellEdge;
  ctx.lineWidth = 1;
  ctx.strokeRect(px + 0.5, py + 0.5, size - 2, size - 2);
  ctx.globalAlpha = 1;
}

function drawGhostCell(ctx, px, py, size) {
  ctx.globalAlpha = 1;
  ctx.strokeStyle = CONFIG.COLORS.ghost;
  ctx.lineWidth = 2;
  ctx.strokeRect(px + 1, py + 1, size - 3, size - 3);
}

/* --- the playfield -------------------------------------------------------- */

function drawBoard(ctx, g, cell) {
  const w = g.cols * cell;
  const h = g.visibleRows * cell;
  const top = CONFIG.HIDDEN_ROWS;   // board row index of the first visible row

  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = CONFIG.COLORS.boardBg;
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = CONFIG.COLORS.gridLine;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 1; x < g.cols; x++) { ctx.moveTo(x * cell + 0.5, 0); ctx.lineTo(x * cell + 0.5, h); }
  for (let y = 1; y < g.visibleRows; y++) { ctx.moveTo(0, y * cell + 0.5); ctx.lineTo(w, y * cell + 0.5); }
  ctx.stroke();

  // Locked blocks.
  for (let y = top; y < g.totalRows; y++) {
    for (let x = 0; x < g.cols; x++) {
      const type = g.board[y][x];
      if (type) drawCell(ctx, x * cell, (y - top) * cell, cell, CONFIG.COLORS[type]);
    }
  }

  // Rows about to disappear: flash them white and fade out.
  if (g.state === 'clearing' && g.clearingRows.length) {
    const t = 1 - Math.max(0, g.clearAnim) / CONFIG.CLEAR_ANIM_MS;
    ctx.globalAlpha = 0.15 + 0.75 * (1 - t);
    ctx.fillStyle = CONFIG.COLORS.flash;
    g.clearingRows.forEach((y) => {
      if (y >= top) ctx.fillRect(0, (y - top) * cell, w, cell);
    });
    ctx.globalAlpha = 1;
  }

  // Ghost + falling piece.
  if (g.current && g.state !== 'over') {
    const c = g.current;
    const cells = PIECES[c.type].states[c.rot];
    const gy = Engine.ghostY(g);
    if (gy !== c.y) {
      cells.forEach(([cx, cy]) => {
        const y = gy + cy;
        if (y >= top) drawGhostCell(ctx, (c.x + cx) * cell, (y - top) * cell, cell);
      });
    }
    cells.forEach(([cx, cy]) => {
      const y = c.y + cy;
      if (y >= top) drawCell(ctx, (c.x + cx) * cell, (y - top) * cell, cell, CONFIG.COLORS[c.type]);
    });
  }

  // The power sweep: three flashes across the animation.
  if (g.state === 'power' && g.powerRows.length) {
    const t = 1 - Math.max(0, g.powerAnim) / CONFIG.POWER_ANIM_MS;
    const pulse = Math.abs(Math.sin(t * Math.PI * 3));
    ctx.globalAlpha = 0.25 + 0.6 * pulse;
    ctx.fillStyle = CONFIG.COLORS.flash;
    g.powerRows.forEach((y) => ctx.fillRect(0, (y - top) * cell, w, cell));
    ctx.globalAlpha = 0.35 * pulse;
    ctx.fillStyle = CONFIG.COLORS.powerGlow;
    ctx.fillRect(0, 0, w, h);
    ctx.globalAlpha = 1;
  }
}

/* --- hold / next previews ------------------------------------------------- */

/* Draw pieces centred in a small canvas. `types` may hold nulls. */
function drawPreview(ctx, types, boxW, boxH, cell) {
  ctx.clearRect(0, 0, boxW, boxH);
  const slotH = boxH / types.length;

  types.forEach((type, i) => {
    if (!type) return;
    const cells = PIECES[type].states[0];
    let minX = 9, maxX = -9, minY = 9, maxY = -9;
    cells.forEach(([cx, cy]) => {
      minX = Math.min(minX, cx); maxX = Math.max(maxX, cx);
      minY = Math.min(minY, cy); maxY = Math.max(maxY, cy);
    });
    const wCells = maxX - minX + 1;
    const hCells = maxY - minY + 1;
    const ox = (boxW - wCells * cell) / 2 - minX * cell;
    const oy = i * slotH + (slotH - hCells * cell) / 2 - minY * cell;
    cells.forEach(([cx, cy]) => {
      drawCell(ctx, ox + cx * cell, oy + cy * cell, cell, CONFIG.COLORS[type]);
    });
  });
}

/* --- the grid-chooser thumbnails ------------------------------------------ */

/* A static mini board so the client can compare 10x15 and 10x20 by eye. */
function drawGridThumb(ctx, cols, rows, cssW, cssH) {
  const cell = cellSizeFor(cols, rows, cssW, cssH);
  const w = cols * cell;
  const h = rows * cell;
  const ox = Math.round((cssW - w) / 2);
  const oy = Math.round((cssH - h) / 2);

  ctx.clearRect(0, 0, cssW, cssH);
  ctx.fillStyle = CONFIG.COLORS.boardBg;
  ctx.fillRect(ox, oy, w, h);

  ctx.strokeStyle = CONFIG.COLORS.gridLine;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 1; x < cols; x++) { ctx.moveTo(ox + x * cell + 0.5, oy); ctx.lineTo(ox + x * cell + 0.5, oy + h); }
  for (let y = 1; y < rows; y++) { ctx.moveTo(ox, oy + y * cell + 0.5); ctx.lineTo(ox + w, oy + y * cell + 0.5); }
  ctx.stroke();

  ctx.strokeStyle = CONFIG.COLORS.cellEdge;
  ctx.strokeRect(ox + 0.5, oy + 0.5, w - 1, h - 1);

  // A fixed sample stack, so both thumbnails show the same shapes at scale.
  const rowsOfSample = [
    [[0, 'J'], [1, 'J'], [2, 'L'], [5, 'T'], [6, 'T'], [8, 'I'], [9, 'I']],
    [[2, 'S'], [3, 'S'], [6, 'Z'], [7, 'O'], [8, 'O']],
    [[3, 'Z'], [7, 'O']],
  ];
  rowsOfSample.forEach((cells, depth) => {
    cells.forEach(([x, t]) =>
      drawCell(ctx, ox + x * cell, oy + (rows - 1 - depth) * cell, cell, CONFIG.COLORS[t]));
  });
}

const Render = { setupCanvas, cellSizeFor, drawBoard, drawPreview, drawGridThumb };
