/* =============================================================================
   config.js — every tunable value and every UI string in one place.
   Tuning session with the client = edit this file only.
   ========================================================================== */

const CONFIG = {
  /* --- Board presets (client requirement 1) ------------------------------ */
  // 10x20 was removed 2026-08-18 at the owner's request; the deck specifies
  // 10x15 ("原先是 10*20"). Add a second entry here and the chooser screen
  // comes back automatically — main.js skips it while there is only one.
  GRID_PRESETS: {
    short: { key: 'short', cols: 10, rows: 15 },
  },
  HIDDEN_ROWS: 2,      // spawn rows above the visible field
  NEXT_QUEUE: 3,       // previews stacked in the right rail; 4 also fits

  /* --- Timing ------------------------------------------------------------ */
  LOCK_DELAY_MS: 500,
  LOCK_RESET_CAP: 15,  // max move/rotate lock-timer resets per piece
  CLEAR_ANIM_MS: 180,
  DAS_MS: 170,         // hold-to-repeat: initial delay
  ARR_MS: 50,          // hold-to-repeat: repeat interval
  SOFT_DROP_FACTOR: 9,

  /* --- Progression ------------------------------------------------------- */
  LEVEL_CAP: 15,
  LINES_PER_LEVEL: 10,
  GAME_DURATION_MS: 60000,      // 60-second round (deck slide 4: 剩餘 00:43)

  /* --- Power: 掃底 / ALENZA LX200 (deck slides 4-5) -----------------------
     Unlocks on the clock, fired BY THE PLAYER, capped per game. */
  POWER_UNLOCK_MS: 15000,       // 第15秒解鎖
  POWER_MAX_USES: 2,            // 每局限用 2 次, not carried over
  POWER_COOLDOWN_MS: 3000,      // ⚠️ not in the deck — stops two taps burning both charges
  POWER_ROWS: 4,                // rows swept from the bottom
  POWER_SCORE_BONUS: 900,       // FLAT bonus (not × level). Deck said +300; tuned up by the owner.
  POWER_ANIM_MS: 1100,          // how long the tire takes to cross the screen
  TIRE_SCALE: 1.6,              // tire size, as a multiple of the 4-row sweep height

  /* --- Gestures (client requirement 3) -----------------------------------
     Hard drop is BUTTON ONLY (the double-tap gesture was removed 2026-08-17).
     There is no axis lock: a downward drag soft-drops AND still steers left
     and right, because a player who is dropping a piece still wants to aim it. */
  TAP_MAX_MS: 200,
  TAP_MAX_PX: 10,
  DRAG_START_PX: 12,      // finger travel before a press counts as a drag
  DRAG_SOFT_DROP_PX: 14,  // downward travel that engages the soft drop
  LONG_PRESS_MS: 500,

  /* --- Tire-impact shake (R4) --------------------------------------------
     The whole screen lurches right and settles back when the power fires. */
  // ⚠️ ALWAYS ON, BY PRODUCT DECISION (2026-08-18). This is a campaign demo:
  // the hit must be visible on every device whatever its settings, so the OS
  // "reduce motion" preference is deliberately NOT consulted. Do not add a
  // prefers-reduced-motion check here or in CSS without the owner's say-so.
  SHAKE_PX: 26,                 // first lurch of the whole screen, in px
  SHAKE_MS: 900,                // total settle time — raise for a slower, longer shake
  // The board travels FURTHER than the rest of the UI, so the grid visibly
  // moves against the buttons and HUD. A whole screen sliding as one block has
  // nothing stationary to be seen against — that is why 12px read as nothing.
  SHAKE_BOARD_EXTRA: 0.65,      // board overshoot, as a fraction of SHAKE_PX
  SHAKE_TILT_DEG: 1,          // slight roll, sells the hit
  SHAKE_FLASH: true,            // red impact wash fired together with the shake

  /* --- Sound: kit C ("機械"), chosen 2026-08-18. All synthesised, no files.
     Compare the other kits any time at web/sound-preview.html. -------------- */
  SOUND_ON: true,               // master switch; the 設定 toggle drives this
  SOUND_VOLUME: 0.7,            // 0-1, scales every effect

  /* --- Art assets. Missing art always falls back to flat colours. ---------
     `pieces` lists which letters actually have a PNG in assets/pieces/.
     Empty = no artwork yet, and nothing is requested (a speculative fetch
     would log a 404 in the client's console). When the designer delivers,
     drop the files in and add their letters here, e.g. ['I','O','T'].       */
  ASSETS: {
    pieceDir: 'assets/pieces/',   // files are named I.png O.png T.png S.png Z.png J.png L.png
    pieces: [],
    tire: 'assets/power-tire.png',
  },

  /* --- Palette: ALENZA LX200 dark theme ----------------------------------
     Taken from ALENZA_LX200_LIFF遊戲視覺示意.pptx: near-black surfaces,
     Bridgestone red #D71920 as the single accent. */
  COLORS: {
    I: '#35C4D6', O: '#E8B93B', T: '#A95FD0', S: '#4FB562',
    Z: '#D71920', J: '#3D7BD6', L: '#E5872F',
    ghost:     'rgba(229, 230, 232, 0.22)',
    boardBg:   '#16181D',
    gridLine:  '#23262C',
    cellEdge:  'rgba(255, 255, 255, 0.12)',
    flash:     '#FFFFFF',
    powerGlow: 'rgba(215, 25, 32, 0.32)',
  },

  /* --- UI strings — Traditional Chinese (Taiwan). UI only; code stays EN.  */
  STRINGS: {
    title:          '俄羅斯方塊',
    chooseGrid:     '選擇場地大小',
    chooseHint:     '兩種都可以玩，選一個開始',
    lastUsed:       '上次選這個',
    gridShortName:  '快速場',
    gridShortNote:  '行數少、方塊大，一局比較短',
    gridStdName:    '標準場',
    gridStdNote:    '正規俄羅斯方塊尺寸',

    hold:           '保留',
    next:           'Next',
    score:          '分數',
    level:          '等級',
    lines:          '消除行數',
    combo:          '連擊',
    power:          '掃底能量',
    powerFire:      '掃底發動',
    timeLeft:       '剩餘',
    points:         '分',
    powerLocked:    '秒後解鎖',            // rendered as "N秒後解鎖"
    powerReady:     'ALENZA LX200 已就緒',
    powerSpent:     '已用完',
    usesLeft:       '剩 N 次',             // N replaced at render time
    reasonTime:     '時間到',
    reasonTopOut:   '疊到頂',

    btnLeft:        '左移',
    btnRight:       '右移',
    btnRotate:      '旋轉',
    btnSoft:        '加速',
    btnHard:        '瞬降',
    btnHold:        '保留',

    rotateHint:     '請將手機轉為直向遊玩',
    settings:       '設定',
    showButtons:    '顯示按鈕',
    soundOn:        '音效',
    gestureGuide:   '手勢說明',
    close:          '關閉',
    gestureTitle:   '手勢操作',
    gestureTap:     '輕點畫面 → 旋轉',
    gestureDrag:    '左右拖曳 → 左右移動',
    gestureDown:    '向下拖曳 → 加速下落（可同時左右移動）',
    gestureNote:    '瞬降只用按鈕，不做手勢。按鈕列的 ↶ 是逆時針，輕點畫面是順時針。按鈕和手勢可以同時使用。',
    // 'hold' is kept only as a label string; the feature was removed 2026-08-18.

    gameOver:       '遊戲結束',
    finalScore:     '總分',
    maxCombo:       '最高連擊',
    timeSurvived:   '存活時間',
    playAgain:      '再玩一次',
    changeGrid:     '更換場地',
  },
};
