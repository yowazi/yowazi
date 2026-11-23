// @ts-check

/**
 * @yowazi/singi - ANSI/terminal primitives
 *
 * Exports low-level terminal control utilities.
 */

export {
  enterFullscreen,
  exitFullscreen,
} from './terminal.js';

export {
  setRawMode,
  setNormalMode,
  isRawMode,
  getTerminalSize,
} from './state.js';

export {
  createKeyDecoder,
} from './input.js';

export {
  PLACEHOLDER,
  MAX_PLACEHOLDER_CELLS,
  transmitImage,
  deleteImage,
  placeholderLines,
  imageCells,
  pngSize,
  tmuxPassthrough,
  inTmux,
  queryCellSize,
} from './kitty.js';

export {
  ColorProfile,
  detectColorProfile,
  downsampler,
  fg,
  bg,
} from './color.js';

export {
  tokenize,
  charWidth,
  stringWidth,
  sliceWidth,
  padWidth,
  truncateWidth,
} from './width.js';

export {
  cursorPos,
  cursorUp,
  cursorDown,
  cursorRight,
  cursorLeft,
  hideCursor,
  showCursor,
  saveCursor,
  restoreCursor,
  eraseToEndOfLine,
  eraseLine,
  eraseToEndOfScreen,
  clearScreen,
  altScreenEnable,
  altScreenDisable,
  sgr,
  sgrReset,
  bold,
  noBold,
  dim,
  noDim,
  italic,
  noItalic,
  underline,
  noUnderline,
  blink,
  noBlink,
  invert,
  noInvert,
  strike,
  noStrike,
  stripAnsi,
} from './escapes.js';

