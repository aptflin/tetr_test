/* =============================================================================
   config.js — every tunable value and every UI string in one place.
   Tuning session with the client = edit this file only.
   ========================================================================== */

const CONFIG = {
  /* --- Board presets (client requirement 1) ------------------------------ */
  GRID_PRESETS: {
    short:    { key: 'short',    cols: 10, rows: 15 },
    standard: { key: 'standard', cols: 10, rows: 20 },
  },
  HIDDEN_ROWS: 2,      // spawn rows above the visible field
  NEXT_QUEUE: 3,       // how many upcoming pieces are previewed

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

  /* --- Power: "掃底" (client requirement 2) ------------------------------- */
  POWER_COMBO_TRIGGER: 2,       // combo counter value that charges it (2 = 3 clears in a row)
  POWER_TIME_TRIGGER_MS: 90000, // survival time that charges it
  POWER_ROWS: 4,                // rows swept from the bottom
  POWER_SCORE_BONUS: 600,       // × level
  POWER_ANIM_MS: 400,

  /* --- Gestures (client requirement 3) -----------------------------------
     Hard drop is BUTTON ONLY (the double-tap gesture was removed 2026-08-17).
     There is no axis lock: a downward drag soft-drops AND still steers left
     and right, because a player who is dropping a piece still wants to aim it. */
  TAP_MAX_MS: 200,
  TAP_MAX_PX: 10,
  DRAG_START_PX: 12,      // finger travel before a press counts as a drag
  DRAG_SOFT_DROP_PX: 14,  // downward travel that engages the soft drop
  LONG_PRESS_MS: 500,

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
    next:           '下一個',
    score:          '分數',
    level:          '等級',
    lines:          '消除行數',
    combo:          '連擊',
    power:          '掃底能量',
    powerFire:      '掃底發動',

    btnLeft:        '左移',
    btnRight:       '右移',
    btnRotate:      '旋轉',
    btnSoft:        '加速',
    btnHard:        '瞬降',
    btnHold:        '保留',

    settings:       '設定',
    showButtons:    '顯示按鈕',
    gestureGuide:   '手勢說明',
    close:          '關閉',
    gestureTitle:   '手勢操作',
    gestureTap:     '輕點畫面 → 旋轉',
    gestureDrag:    '左右拖曳 → 左右移動',
    gestureDown:    '向下拖曳 → 加速下落（可同時左右移動）',
    gestureHold:    '長按畫面 → 保留方塊',
    gestureNote:    '瞬降只用按鈕，不做手勢。按鈕和手勢可以同時使用，關掉按鈕也照樣能玩。',

    gameOver:       '遊戲結束',
    finalScore:     '總分',
    maxCombo:       '最高連擊',
    timeSurvived:   '存活時間',
    playAgain:      '再玩一次',
    changeGrid:     '更換場地',
  },
};
