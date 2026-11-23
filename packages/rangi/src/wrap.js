// @ts-check

import { tokenize, stringWidth } from '@yowazi/singi';

/**
 * @typedef {import('@yowazi/singi').Token} Token
 */

/**
 * @typedef {Object} WrapOptions
 * @property {string} [indent=''] - Prefix for the first line (may be styled; counts toward width)
 * @property {string} [hangingIndent] - Prefix for every following line (defaults to `indent`)
 * @property {number} [tabWidth=4] - Columns a tab expands to
 */

/**
 * Wrap styled text to a column width.
 *
 * - Breaks at spaces, preferring whole words; a word wider than the line is split
 *   between characters (never inside a grapheme cluster or escape sequence).
 * - Each output line stands on its own: styles and OSC 8 hyperlinks that are open
 *   at a break are closed at the end of the line and reopened on the next, so lines
 *   can be scrolled, sliced or padded independently without colours bleeding.
 * - Spaces at a break are dropped; leading spaces and runs of spaces inside a line
 *   are kept. Existing newlines are kept and also start a continuation line.
 *
 * @param {string} text - Text to wrap (may contain ANSI styles and newlines)
 * @param {number} width - Maximum line width in columns, including any indent
 * @param {WrapOptions} [options={}]
 * @returns {string} Wrapped text, lines joined with '\n'
 *
 * @example
 * wrap('the quick brown fox', 10)
 * // 'the quick\nbrown fox'
 *
 * wrap('- a long list item', 10, { indent: '• ', hangingIndent: '  ' })
 * // '• - a long\n  list item'
 */
export function wrap(text, width, options = {}) {
  const { indent = '', tabWidth = 4 } = options;
  const hangingIndent = options.hangingIndent ?? indent;

  const state = new StyleState();
  /** @type {string[]} */
  const lines = [];

  let prefix = indent;
  let available = Math.max(1, width - stringWidth(prefix));
  let line = '';
  let lineWidth = 0;

  /** @type {Token[]} */
  let word = [];
  let wordWidth = 0;
  /** @type {Token[]} */
  let space = [];
  let spaceWidth = 0;

  /** Append tokens to the current line, tracking style state. */
  const append = (/** @type {Token[]} */ tokens) => {
    for (const token of tokens) {
      if (token.type === 'escape') state.apply(token.text);
      line += token.text;
      lineWidth += token.width;
    }
  };

  /** Append only the escapes from tokens (used for spaces dropped at a break). */
  const appendEscapes = (/** @type {Token[]} */ tokens) => {
    append(tokens.filter(token => token.type === 'escape'));
  };

  /** End the current line and start a continuation line. */
  const breakLine = () => {
    lines.push(prefix + line + state.close());
    prefix = hangingIndent;
    available = Math.max(1, width - stringWidth(prefix));
    line = state.reopen();
    lineWidth = 0;
  };

  /** Place the pending space and word on the line, breaking as needed. */
  const flushWord = () => {
    if (word.length === 0) return;

    if (lineWidth + spaceWidth + wordWidth <= available) {
      append(space);
      append(word);
    } else if (wordWidth <= available) {
      // Move the whole word to the next line, dropping the space before it
      if (lineWidth > 0) breakLine();
      appendEscapes(space);
      append(word);
    } else {
      // Word is wider than a whole line: fill what's left, then split it
      if (lineWidth + spaceWidth < available) {
        append(space);
      } else {
        if (lineWidth > 0) breakLine();
        appendEscapes(space);
      }
      for (const token of word) {
        if (token.width > 0 && lineWidth > 0 && lineWidth + token.width > available) {
          breakLine();
        }
        append([token]);
      }
    }

    word = [];
    wordWidth = 0;
    space = [];
    spaceWidth = 0;
  };

  for (const token of tokenize(text)) {
    if (token.type === 'char' && token.text === '\n') {
      flushWord();
      // Trailing spaces before a newline are dropped, their styles kept
      appendEscapes(space);
      space = [];
      spaceWidth = 0;
      breakLine();
      continue;
    }

    if (token.type === 'char' && (token.text === ' ' || token.text === '\t')) {
      flushWord();
      const columns = token.text === '\t' ? tabWidth : 1;
      space.push({ type: 'char', text: ' '.repeat(columns), width: columns });
      spaceWidth += columns;
      continue;
    }

    if (token.type === 'escape' && word.length === 0) {
      // An escape between words belongs with the spaces before the next word
      space.push(token);
      continue;
    }

    word.push(token);
    wordWidth += token.width;
  }

  flushWord();

  // Trailing spaces at the very end are kept if they fit (they were typed), else dropped
  if (lineWidth + spaceWidth <= available) {
    append(space);
  } else {
    appendEscapes(space);
  }

  lines.push(prefix + line + state.close());
  return lines.join('\n');
}

/**
 * Tracks which SGR attributes, colours and hyperlink are active, so a line can be
 * closed and the next one reopened with exactly the same styling.
 *
 * Closes per channel (22, 23, 39, ...) rather than with a blanket reset, matching
 * how rangi's Style renders.
 *
 * @private
 */
class StyleState {
  constructor() {
    this.reset();
    /** @type {string | null} */
    this.link = null;
  }

  reset() {
    this.bold = false;
    this.dim = false;
    this.italic = false;
    /** @type {string | null} - '4', '4:3', '21', ... */
    this.underline = null;
    this.blink = false;
    this.invert = false;
    this.hidden = false;
    this.strike = false;
    this.overline = false;
    /** @type {string | null} */
    this.fg = null;
    /** @type {string | null} */
    this.bg = null;
    /** @type {string | null} */
    this.underlineColor = null;
  }

  /**
   * Update state from an escape sequence. Non-style escapes are ignored.
   * @param {string} escape
   */
  apply(escape) {
    if (escape.startsWith('\x1b]8;')) {
      // OSC 8 hyperlink: ESC ] 8 ; params ; URI ST — an empty URI ends the link
      const body = escape.replace(/^\x1b\]8;/, '').replace(/(?:\x07|\x1b\\)$/, '');
      const uri = body.slice(body.indexOf(';') + 1);
      this.link = uri ? escape : null;
      return;
    }

    const match = /^\x1b\[([0-9:;]*)m$/.exec(escape);
    if (!match) return;

    const params = match[1] === '' ? ['0'] : match[1].split(';');
    for (let i = 0; i < params.length; i++) {
      const param = params[i];
      const code = parseInt(param, 10) || 0;

      // Extended colours: 38/48/58 ; 5 ; n  or  38/48/58 ; 2 ; r ; g ; b  (or colon forms)
      if (code === 38 || code === 48 || code === 58) {
        let value = param;
        if (!param.includes(':')) {
          const mode = params[i + 1];
          const count = mode === '5' ? 2 : mode === '2' ? 4 : 0;
          value = params.slice(i, i + 1 + count).join(';');
          i += count;
        }
        if (code === 38) this.fg = value;
        else if (code === 48) this.bg = value;
        else this.underlineColor = value;
        continue;
      }

      if (code === 0) this.reset();
      else if (code === 1) this.bold = true;
      else if (code === 2) this.dim = true;
      else if (code === 3) this.italic = true;
      else if (code === 4 || code === 21) this.underline = param === '4:0' ? null : param;
      else if (code === 5 || code === 6) this.blink = true;
      else if (code === 7) this.invert = true;
      else if (code === 8) this.hidden = true;
      else if (code === 9) this.strike = true;
      else if (code === 22) { this.bold = false; this.dim = false; }
      else if (code === 23) this.italic = false;
      else if (code === 24) this.underline = null;
      else if (code === 25) this.blink = false;
      else if (code === 27) this.invert = false;
      else if (code === 28) this.hidden = false;
      else if (code === 29) this.strike = false;
      else if (code === 53) this.overline = true;
      else if (code === 55) this.overline = false;
      else if (code === 39) this.fg = null;
      else if (code === 49) this.bg = null;
      else if (code === 59) this.underlineColor = null;
      else if ((code >= 30 && code <= 37) || (code >= 90 && code <= 97)) this.fg = param;
      else if ((code >= 40 && code <= 47) || (code >= 100 && code <= 107)) this.bg = param;
    }
  }

  /**
   * Escapes that close everything currently open (empty if nothing is).
   * @returns {string}
   */
  close() {
    const codes = [];
    if (this.bold || this.dim) codes.push('22');
    if (this.italic) codes.push('23');
    if (this.underline) codes.push('24');
    if (this.blink) codes.push('25');
    if (this.invert) codes.push('27');
    if (this.hidden) codes.push('28');
    if (this.strike) codes.push('29');
    if (this.overline) codes.push('55');
    if (this.fg) codes.push('39');
    if (this.bg) codes.push('49');
    if (this.underlineColor) codes.push('59');
    return sgrOf(codes) + (this.link ? '\x1b]8;;\x1b\\' : '');
  }

  /**
   * Escapes that reopen everything currently open (empty if nothing is).
   * @returns {string}
   */
  reopen() {
    const codes = [];
    if (this.bold) codes.push('1');
    if (this.dim) codes.push('2');
    if (this.italic) codes.push('3');
    if (this.underline) codes.push(this.underline);
    if (this.blink) codes.push('5');
    if (this.invert) codes.push('7');
    if (this.hidden) codes.push('8');
    if (this.strike) codes.push('9');
    if (this.overline) codes.push('53');
    if (this.fg) codes.push(this.fg);
    if (this.bg) codes.push(this.bg);
    if (this.underlineColor) codes.push(this.underlineColor);
    return (this.link ?? '') + sgrOf(codes);
  }
}

/**
 * @param {string[]} codes
 * @returns {string}
 */
function sgrOf(codes) {
  return codes.length > 0 ? `\x1b[${codes.join(';')}m` : '';
}
