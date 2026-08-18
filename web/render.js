/* =============================================================================
   render.js — all canvas drawing. Reads game state, never changes it.
   ========================================================================== */

/* --- art assets ------------------------------------------------------------
   Sprites are optional. Nothing waits for them: cells draw as flat colours
   until an image lands, then upgrade on the next frame. A missing or broken
   file simply never upgrades — that is the fallback, and it is silent. */

const sprites = { I: null, O: null, T: null, S: null, Z: null, J: null, L: null, tire: null };

function loadAssets(onReady) {
  const declared = CONFIG.ASSETS.pieces || [];
  const want = declared
    .filter((t) => PIECE_TYPES.indexOf(t) !== -1)
    .map((t) => [t, CONFIG.ASSETS.pieceDir + t + '.png'])
    .concat([['tire', CONFIG.ASSETS.tire]]);
  want.forEach(([key, src]) => {
    const img = new Image();
    img.onload = () => { sprites[key] = img; if (onReady) onReady(key); };
    img.onerror = () => { sprites[key] = null; };
    img.src = src;
  });
}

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

/* One block. Uses the piece sprite when one has loaded, else a flat fill with a
   1px edge — no gradients, no gloss. `type` may be omitted (thumbnails). */
function drawCell(ctx, px, py, size, color, alpha, type) {
  ctx.globalAlpha = alpha === undefined ? 1 : alpha;
  const sprite = type ? sprites[type] : null;
  if (sprite) {
    ctx.drawImage(sprite, px, py, size - 1, size - 1);
  } else {
    ctx.fillStyle = color;
    ctx.fillRect(px, py, size - 1, size - 1);
    ctx.strokeStyle = CONFIG.COLORS.cellEdge;
    ctx.lineWidth = 1;
    ctx.strokeRect(px + 0.5, py + 0.5, size - 2, size - 2);
  }
  ctx.globalAlpha = 1;
}

function drawGhostCell(ctx, px, py, size) {
  ctx.globalAlpha = 1;
  ctx.strokeStyle = CONFIG.COLORS.ghost;
  ctx.lineWidth = 2;
  ctx.strokeRect(px + 1, py + 1, size - 3, size - 3);
}

/* --- the playfield -------------------------------------------------------- */

function drawBoard(ctx, g, cell, eraseTo) {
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
      if (type) drawCell(ctx, x * cell, (y - top) * cell, cell, CONFIG.COLORS[type], 1, type);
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
      if (y >= top) drawCell(ctx, (c.x + cx) * cell, (y - top) * cell, cell, CONFIG.COLORS[c.type], 1, c.type);
    });
  }

  // The power sweep. Only the ERASE happens here — it has to be clipped to the
  // board. The tire and its ripples are drawn on the full-screen overlay
  // (drawFx) so they pass OVER the HUD and buttons instead of being cut off at
  // the board's edge. `eraseTo` is the tire's leading edge in board pixels.
  if (g.state === 'power' && g.powerRows.length && eraseTo !== null && eraseTo !== undefined) {
    const zoneTop = (g.powerRows[g.powerRows.length - 1] - top) * cell;
    const zoneH = g.powerRows.length * cell;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, zoneTop, Math.max(0, Math.min(w, eraseTo)), zoneH);
    ctx.clip();
    ctx.fillStyle = CONFIG.COLORS.boardBg;
    ctx.fillRect(0, zoneTop, w, zoneH);
    ctx.restore();
  }
}

/* Where the tire is right now, in overlay (screen) pixels. boardLeft/boardTop
   are the board canvas's offset inside the game screen. The tire crosses the
   WHOLE screen, not just the board, because it is drawn on top of everything. */
function powerGeometry(g, cell, boardLeft, boardTop, viewW) {
  const t = 1 - Math.max(0, g.powerAnim) / CONFIG.POWER_ANIM_MS;
  const top = CONFIG.HIDDEN_ROWS;
  const zoneTop = (g.powerRows[g.powerRows.length - 1] - top) * cell;
  const zoneH = g.powerRows.length * cell;
  const radius = (zoneH / 2) * (CONFIG.TIRE_SCALE || 1);
  const startX = -radius * 1.2;
  const endX = viewW + radius * 1.2;
  const cx = startX + t * (endX - startX);
  return {
    t, cx, radius,
    cy: boardTop + zoneTop + zoneH / 2,
    eraseTo: cx - boardLeft,          // leading edge, in board pixels
  };
}

/* The overlay: tire + ripples, above every other element. */
function drawFx(ctx, viewW, viewH, sweep) {
  ctx.clearRect(0, 0, viewW, viewH);
  if (!sweep) return;
  const { cx, cy, radius, t } = sweep;

  // quiet ripples trailing behind
  ctx.strokeStyle = CONFIG.COLORS.powerGlow;
  ctx.lineWidth = 2;
  for (let i = 1; i <= 3; i++) {
    if (t <= 0.12 * i) continue;
    ctx.globalAlpha = Math.max(0, 0.5 - i * 0.13);
    ctx.beginPath();
    ctx.arc(cx - radius * 1.3 * i, cy, radius * (0.5 + 0.45 * i), 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // the tire, rotating by the distance it has travelled
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate((cx + radius * 1.2) / radius);
  if (sprites.tire) {
    ctx.drawImage(sprites.tire, -radius, -radius, radius * 2, radius * 2);
  } else {
    ctx.fillStyle = '#17181B';
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#8B8F97';
    ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos((i * 2 * Math.PI) / 3) * radius * 0.85,
                 Math.sin((i * 2 * Math.PI) / 3) * radius * 0.85);
      ctx.stroke();
    }
  }
  ctx.restore();
}

/* --- NEXT previews -------------------------------------------------------- */

/* Draw pieces centred in a small canvas. `types` may hold nulls.
   `horizontal` lays the slots out left-to-right instead of top-to-bottom. */
function drawPreview(ctx, types, boxW, boxH, cell, horizontal) {
  ctx.clearRect(0, 0, boxW, boxH);
  const slots = Math.max(1, types.length);
  const slotW = horizontal ? boxW / slots : boxW;
  const slotH = horizontal ? boxH : boxH / slots;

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
    const slotX = horizontal ? i * slotW : 0;
    const slotY = horizontal ? 0 : i * slotH;
    const ox = slotX + (slotW - wCells * cell) / 2 - minX * cell;
    const oy = slotY + (slotH - hCells * cell) / 2 - minY * cell;
    cells.forEach(([cx, cy]) => {
      drawCell(ctx, ox + cx * cell, oy + cy * cell, cell, CONFIG.COLORS[type], 1, type);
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
      drawCell(ctx, ox + x * cell, oy + (rows - 1 - depth) * cell, cell, CONFIG.COLORS[t], 1, t));
  });
}

const Render = { setupCanvas, cellSizeFor, drawBoard, drawPreview, drawGridThumb,
                 powerGeometry, drawFx, loadAssets, sprites };
