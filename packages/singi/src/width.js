// @ts-check

import { spawnSync } from 'child_process';

/**
 * Unicode character width detection for terminal rendering.
 *
 * Uses a hybrid approach:
 * 1. Pre-measured cache for common characters (initialized at module load)
 * 2. Synchronous TTY detection for unmeasured characters
 * 3. Fallback to Unicode tables for non-TTY environments
 *
 * Calculates display width of characters accounting for:
 * - ASCII (1 column)
 * - Control characters (0 columns)
 * - Emoji (2 columns)
 * - CJK characters (2 columns)
 * - Combining marks (0 columns)
 * - Surrogate pairs (handled transparently)
 *
 * Essential for cursor positioning and text layout in terminals.
 */

// ============================================================
// Character Width Cache (Private)
// ============================================================

/**
 * Pre-measured character widths for common cases.
 * Includes problem characters like ✓ and ✗ that render as 1-width
 * despite Unicode standard classification.
 * @type {Object<number, number>}
 */
const COMMON_CHARACTERS = {
  // Problem characters: Dingbats that render as 1-width in modern terminals
  0x2713: 1, // ✓ checkmark
  0x2717: 1, // ✗ ballot x
  0x2764: 2, // ❤️ heart

  // Emoji
  0x1f600: 2, // 😀
  0x1f44b: 2, // 👋
  0x1f389: 2, // 🎉
  0x1fa9f: 2, // 🪟 window
};

/**
 * Cache for measurements (per-session).
 * @type {Map<number, number>}
 */
const widthCache = new Map();

/**
 * Measure character width synchronously in a TTY.
 * Creates a subprocess that queries cursor position before and after
 * writing the character to determine actual terminal width.
 * @param {string} char
 * @returns {number | null} Width (1, 2) or null if detection fails
 */
function measureCharWidthSync(char) {
  const escaped = char.replace(/'/g, "\\'");
  const script = `#!/bin/bash
if ! [ -t 1 ]; then exit 1; fi
printf "\\033[1;1H"
printf "\\033[6n" > /dev/tty
IFS='[;' read -t 0.1 -d 'R' -u 0 -a POS
if [ "\${#POS[@]}" -lt 2 ]; then exit 1; fi
BEFORE_COL=\${POS[1]}
printf '${escaped}'
printf "\\033[6n" > /dev/tty
IFS='[;' read -t 0.1 -d 'R' -u 0 -a POS2
if [ "\${#POS2[@]}" -lt 2 ]; then exit 1; fi
AFTER_COL=\${POS2[1]}
WIDTH=\$((AFTER_COL - BEFORE_COL))
if [ \$WIDTH -lt 1 ] || [ \$WIDTH -gt 2 ]; then exit 1; fi
echo \$WIDTH`;

  try {
    const result = spawnSync('bash', ['-c', script], {
      stdio: ['pipe', 'pipe', 'pipe'],
      timeout: 500,
      shell: '/bin/bash',
    });
    if (result.status === 0 && result.stdout) {
      const width = parseInt(result.stdout.toString().trim(), 10);
      if (width === 1 || width === 2) return width;
    }
    return null;
  } catch (e) {
    return null;
  }
}

/**
 * Initialize width cache with pre-measured characters.
 * Called on module load.
 */
function initializeWidthCache() {
  for (const [code, width] of Object.entries(COMMON_CHARACTERS)) {
    widthCache.set(parseInt(code, 10), width);
  }
}

/**
 * Get cached width for a character code.
 * @param {number} code
 * @returns {number | null}
 */
function getCachedWidth(code) {
  return widthCache.get(code) || null;
}

// Initialize cache on module load
initializeWidthCache();

// ============================================================
// Tokenizing
// ============================================================

/**
 * Terminal escape sequences, matched at the current position (sticky):
 * - CSI: `ESC [ params intermediates final` (SGR colours, cursor movement, ...)
 * - OSC: `ESC ] ... BEL|ST` (hyperlinks, titles, clipboard)
 * - DCS/SOS/PM/APC: `ESC P|X|^|_ ... ST` (kitty graphics, tmux passthrough).
 *   Inside the body an ESC may only appear doubled, which is how tmux passthrough
 *   escapes wrapped sequences, so the first lone `ESC \` ends it.
 * - Two-byte and nF escapes: `ESC 7`, `ESC (B`, ...
 */
const ESCAPE = /\x1b(?:\[[0-?]*[ -/]*[@-~]|\][^\x07\x1b]*(?:\x07|\x1b\\)|[PX^_](?:[^\x1b]|\x1b\x1b)*\x1b\\|[ -/]*[0-~])/y;

/** Printable ASCII only: one column per character, no clusters to find. */
const PRINTABLE_ASCII = /^[\x20-\x7e]*$/;

/** Code points that join visible characters into one cluster. */
const NEEDS_SEGMENTER = /[\u200d\u{1f1e6}-\u{1f1ff}]/u;

/** @type {Intl.Segmenter | null} */
const graphemes = typeof Intl !== 'undefined' && 'Segmenter' in Intl
  ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
  : null;

/**
 * A piece of a terminal string: either an escape sequence (zero width, never split)
 * or a grapheme cluster (a base character plus any combining marks, ZWJ joins or
 * variation selectors that belong to it).
 *
 * @typedef {{ type: 'escape', text: string, width: 0 }
 *   | { type: 'char', text: string, width: number }} Token
 */

/**
 * Split a string into escape sequences and grapheme clusters, with display widths.
 *
 * This is the one place singi decides what a terminal string is made of; the
 * width helpers below (and higher layers such as wrapping) build on it.
 *
 * @param {string} str
 * @returns {Generator<Token>}
 *
 * @example
 * [...tokenize('\x1b[1mé\x1b[22m')]
 * // [{type:'escape', text:'\x1b[1m', width:0},
 * //  {type:'char',   text:'é',       width:1},
 * //  {type:'escape', text:'\x1b[22m', width:0}]
 */
export function* tokenize(str) {
  let pos = 0;
  while (pos < str.length) {
    // Escape sequence at this position?
    if (str.charCodeAt(pos) === 0x1b) {
      ESCAPE.lastIndex = pos;
      const match = ESCAPE.exec(str);
      if (match) {
        yield { type: 'escape', text: match[0], width: 0 };
        pos += match[0].length;
        continue;
      }
    }

    // Plain text up to the next ESC (or end of string)
    let end = str.indexOf('\x1b', pos + 1);
    if (end === -1) end = str.length;
    const run = str.slice(pos, end);
    if (PRINTABLE_ASCII.test(run)) {
      for (const text of run) yield { type: 'char', text, width: 1 };
      pos = end;
      continue;
    }
    for (const text of clusters(run)) {
      yield { type: 'char', text, width: charWidth(text) };
    }
    pos = end;
  }
}

/**
 * Split plain text (no escapes) into grapheme clusters.
 * @private
 * @param {string} text
 * @returns {Iterable<string>}
 */
function* clusters(text) {
  // Full segmentation is only needed for sequences that join visible characters
  // (emoji ZWJ sequences, regional-indicator flags). Everything else clusters
  // correctly, and much faster, by attaching zero-width code points to their base.
  if (graphemes && NEEDS_SEGMENTER.test(text)) {
    for (const { segment } of graphemes.segment(text)) yield segment;
    return;
  }
  // Attach zero-width code points (combining marks, variation selectors) to their base
  let current = '';
  for (const cp of text) {
    const code = cp.codePointAt(0) ?? 0;
    // Control characters (newline, tab, ...) are zero width but never combine
    if (current && code >= 0xa0 && codePointWidth(code) === 0) {
      current += cp;
    } else {
      if (current) yield current;
      current = cp;
    }
  }
  if (current) yield current;
}

// ============================================================
// Width
// ============================================================

/**
 * Get display width of a single character in columns.
 *
 * Accepts one code point or a whole grapheme cluster; a cluster is as wide as its
 * first code point (combining marks, ZWJ joins and variation selectors add nothing).
 *
 * @param {string} chr - Character or grapheme cluster
 * @returns {number} Width in columns (0, 1, or 2)
 */
export function charWidth(chr) {
  if (!chr) return 0;
  return codePointWidth(chr.codePointAt(0) ?? 0);
}

/**
 * Width of a single code point.
 * @private
 * @param {number} code
 * @returns {number}
 */
function codePointWidth(code) {
  // ASCII printable (fast path)
  if (code >= 0x20 && code < 0x7f) return 1;

  // C0/C1 control characters
  if (code < 0x20 || (code >= 0x7f && code < 0xa0)) return 0;

  const known = computedWidths.get(code);
  if (known !== undefined) return known;

  let width;
  if (isZeroWidth(code)) {
    // Combining marks, format characters and other zero-width code points
    width = 0;
  } else {
    // Pre-measured characters (known terminal quirks), then Unicode ranges
    width = getCachedWidth(code) ?? (isWideCharacter(code) ? 2 : 1);
  }
  computedWidths.set(code, width);
  return width;
}

/**
 * Widths already worked out for non-ASCII code points (the property lookups are
 * comparatively slow and text reuses a small set of characters).
 * @type {Map<number, number>}
 */
const computedWidths = new Map();

/**
 * Get total display width of a string in columns.
 *
 * Escape sequences (SGR colours, OSC hyperlinks, kitty graphics, ...) count as zero.
 *
 * @param {string} str - String to measure
 * @returns {number} Total width in columns
 *
 * @example
 * stringWidth('hello')      // 5
 * stringWidth('café')       // 4
 * stringWidth('你好')        // 4 (2 CJK chars × 2)
 * stringWidth('👋world')    // 7 (👋=2 + world=5)
 * stringWidth('\x1b[1mhello\x1b[0m')  // 5 (bold codes stripped)
 */
export function stringWidth(str) {
  if (PRINTABLE_ASCII.test(str)) return str.length;

  // Same rules as tokenize(), summed directly (this is the hot path for layout)
  let width = 0;
  let pos = 0;
  while (pos < str.length) {
    if (str.charCodeAt(pos) === 0x1b) {
      ESCAPE.lastIndex = pos;
      const match = ESCAPE.exec(str);
      if (match) {
        pos += match[0].length;
        continue;
      }
    }

    let end = str.indexOf('\x1b', pos + 1);
    if (end === -1) end = str.length;
    const run = str.slice(pos, end);
    if (PRINTABLE_ASCII.test(run)) {
      width += run.length;
    } else if (NEEDS_SEGMENTER.test(run)) {
      for (const text of clusters(run)) width += charWidth(text);
    } else {
      // Zero-width code points add nothing, so clusters don't change the sum
      for (const cp of run) width += codePointWidth(cp.codePointAt(0) ?? 0);
    }
    pos = end;
  }
  return width;
}

/**
 * Slice string to fit within max width.
 *
 * Returns the leading part of the string that fits within the given column width.
 * Never splits a grapheme cluster or an escape sequence. Escape sequences after the
 * cut are kept (so styles opened earlier are still closed).
 *
 * @param {string} str - String to slice
 * @param {number} maxWidth - Maximum width in columns
 * @returns {string} Substring fitting within maxWidth
 *
 * @example
 * sliceWidth('hello', 3)    // 'hel'
 * sliceWidth('你好world', 5) // '你好w' (你=2, 好=2, w=1)
 * sliceWidth('\x1b[1mhello\x1b[0m', 3) // '\x1b[1mhel\x1b[0m'
 */
export function sliceWidth(str, maxWidth) {
  let width = 0;
  let result = '';
  let cut = false;

  for (const token of tokenize(str)) {
    if (token.type === 'escape') {
      result += token.text;
      continue;
    }
    if (cut) continue;
    if (width + token.width > maxWidth) {
      cut = true;
      continue;
    }
    width += token.width;
    result += token.text;
  }

  return result;
}

/**
 * Pad string to exact width with spaces.
 *
 * @param {string} str - String to pad
 * @param {number} width - Target width in columns
 * @param {'left' | 'right'} [align='right'] - Alignment
 * @returns {string} Padded string
 *
 * @example
 * padWidth('hello', 10)      // '     hello'
 * padWidth('hi', 5, 'left')  // 'hi   '
 */
export function padWidth(str, width, align = 'right') {
  const current = stringWidth(str);
  if (current >= width) return str;

  const padding = ' '.repeat(width - current);
  return align === 'left' ? str + padding : padding + str;
}

/**
 * Truncate string to fit within width, with optional suffix.
 *
 * @param {string} str - String to truncate
 * @param {number} maxWidth - Maximum width in columns
 * @param {string} [suffix=''] - Suffix if truncated (e.g., '...')
 * @returns {string} Truncated string
 *
 * @example
 * truncateWidth('hello world', 8)     // 'hello wo'
 * truncateWidth('hello world', 8, '…') // 'hello w…'
 */
export function truncateWidth(str, maxWidth, suffix = '') {
  const suffixWidth = stringWidth(suffix);
  if (suffixWidth >= maxWidth) return suffix.slice(0, maxWidth);

  const sliced = sliceWidth(str, maxWidth - suffixWidth);
  return sliced + suffix;
}

// ============================================================
// Private helpers
// ============================================================

/** Nonspacing/enclosing marks and format characters (zero width in terminals). */
const ZERO_WIDTH = /^[\p{Mn}\p{Me}\p{Cf}]$/u;

/**
 * @param {number} code
 * @returns {boolean}
 */
function isZeroWidth(code) {
  // Soft hyphen is a format character but terminals draw it as one column
  if (code === 0x00ad) return false;
  // Hangul Jamo medial vowels and final consonants combine with the initial
  if (code >= 0x1160 && code <= 0x11ff) return true;
  // Emoji skin-tone modifiers attach to the preceding emoji
  if (code >= 0x1f3fb && code <= 0x1f3ff) return true;
  return ZERO_WIDTH.test(String.fromCodePoint(code));
}

function isWideCharacter(code) {
  // Supplementary private use areas (planes 15-16) are single width.
  // Kitty's image placeholder U+10EEEE lives here.
  if (code >= 0xf0000) return false;

  // Emoji and pictographs (Mahjong tiles through Symbols & Pictographs Extended-A)
  if (code >= 0x1f000 && code <= 0x1faff) return true;

  // CJK Extension B onwards (Supplementary and Tertiary Ideographic Planes)
  if (code >= 0x20000 && code <= 0x3fffd) return true;

  // CJK Unified Ideographs
  if (code >= 0x4e00 && code <= 0x9fff) return true;

  // CJK Unified Ideographs Extension A
  if (code >= 0x3400 && code <= 0x4dbf) return true;

  // Hiragana and Katakana
  if (code >= 0x3040 && code <= 0x309f) return true;
  if (code >= 0x30a0 && code <= 0x30ff) return true;

  // Hangul
  if (code >= 0xac00 && code <= 0xd7af) return true;

  // Fullwidth forms (including fullwidth ASCII)
  if (code >= 0xff00 && code <= 0xffef) return true;

  // Dingbats (includes hearts, symbols, etc.)
  // Most dingbats render as single-width in modern terminals
  // Exception: some specific characters like ❤️ (U+2764) render as 2-width
  // For now, exclude the most common single-width ones: U+2713 (✓) and U+2717 (✗)
  if (code === 0x2764) return true; // ❤️ Heart
  if (code >= 0x2700 && code <= 0x27bf) {
    // These specific characters are single-width in modern terminals
    if (code === 0x2713 || code === 0x2717) return false;
    return true;
  }

  // Box drawing and block elements - most are single-width
  // Only the block elements (0x2588-0x259f) are typically wide
  // All other box drawing characters (0x2500-0x2587) are single-width
  if (code >= 0x2588 && code <= 0x259f) return true;

  // Miscellaneous Symbols and Arrows
  if (code >= 0x2b00 && code <= 0x2bff) return true;

  // Miscellaneous symbols and pictographs
  if (code >= 0x1f300 && code <= 0x1f5ff) return true;

  // Transport and map symbols
  if (code >= 0x1f680 && code <= 0x1f6ff) return true;

  // Emoticons
  if (code >= 0x1f600 && code <= 0x1f64f) return true;

  return false;
}
