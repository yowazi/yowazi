// @ts-check

/**
 * Kitty graphics protocol: images shown through Unicode placeholders.
 *
 * Placeholders are what make images work inside tmux and scrollable text: the
 * image data is sent once (an APC escape), and the image is then drawn wherever
 * the terminal finds placeholder characters. Each placeholder cell is
 * U+10EEEE followed by diacritics giving its row and column in the image; the
 * foreground colour carries the image id. To singi they're ordinary text, one
 * column per cell, so they can be wrapped, scrolled and sliced like any line.
 *
 * Protocol reference: https://sw.kovidgoyal.net/kitty/graphics-protocol/
 */

/** The placeholder character (supplementary private use, one column wide). */
export const PLACEHOLDER = '\u{10EEEE}';

/**
 * Row/column diacritics, in order: index n encodes the number n.
 * From kitty's gen/rowcolumn-diacritics.txt (297 entries).
 */
const DIACRITICS = [
  0x0305, 0x030D, 0x030E, 0x0310, 0x0312, 0x033D, 0x033E, 0x033F, 0x0346, 0x034A,
  0x034B, 0x034C, 0x0350, 0x0351, 0x0352, 0x0357, 0x035B, 0x0363, 0x0364, 0x0365,
  0x0366, 0x0367, 0x0368, 0x0369, 0x036A, 0x036B, 0x036C, 0x036D, 0x036E, 0x036F,
  0x0483, 0x0484, 0x0485, 0x0486, 0x0487, 0x0592, 0x0593, 0x0594, 0x0595, 0x0597,
  0x0598, 0x0599, 0x059C, 0x059D, 0x059E, 0x059F, 0x05A0, 0x05A1, 0x05A8, 0x05A9,
  0x05AB, 0x05AC, 0x05AF, 0x05C4, 0x0610, 0x0611, 0x0612, 0x0613, 0x0614, 0x0615,
  0x0616, 0x0617, 0x0657, 0x0658, 0x0659, 0x065A, 0x065B, 0x065D, 0x065E, 0x06D6,
  0x06D7, 0x06D8, 0x06D9, 0x06DA, 0x06DB, 0x06DC, 0x06DF, 0x06E0, 0x06E1, 0x06E2,
  0x06E4, 0x06E7, 0x06E8, 0x06EB, 0x06EC, 0x0730, 0x0732, 0x0733, 0x0735, 0x0736,
  0x073A, 0x073D, 0x073F, 0x0740, 0x0741, 0x0743, 0x0745, 0x0747, 0x0749, 0x074A,
  0x07EB, 0x07EC, 0x07ED, 0x07EE, 0x07EF, 0x07F0, 0x07F1, 0x07F3, 0x0816, 0x0817,
  0x0818, 0x0819, 0x081B, 0x081C, 0x081D, 0x081E, 0x081F, 0x0820, 0x0821, 0x0822,
  0x0823, 0x0825, 0x0826, 0x0827, 0x0829, 0x082A, 0x082B, 0x082C, 0x082D, 0x0951,
  0x0953, 0x0954, 0x0F82, 0x0F83, 0x0F86, 0x0F87, 0x135D, 0x135E, 0x135F, 0x17DD,
  0x193A, 0x1A17, 0x1A75, 0x1A76, 0x1A77, 0x1A78, 0x1A79, 0x1A7A, 0x1A7B, 0x1A7C,
  0x1B6B, 0x1B6D, 0x1B6E, 0x1B6F, 0x1B70, 0x1B71, 0x1B72, 0x1B73, 0x1CD0, 0x1CD1,
  0x1CD2, 0x1CDA, 0x1CDB, 0x1CE0, 0x1DC0, 0x1DC1, 0x1DC3, 0x1DC4, 0x1DC5, 0x1DC6,
  0x1DC7, 0x1DC8, 0x1DC9, 0x1DCB, 0x1DCC, 0x1DD1, 0x1DD2, 0x1DD3, 0x1DD4, 0x1DD5,
  0x1DD6, 0x1DD7, 0x1DD8, 0x1DD9, 0x1DDA, 0x1DDB, 0x1DDC, 0x1DDD, 0x1DDE, 0x1DDF,
  0x1DE0, 0x1DE1, 0x1DE2, 0x1DE3, 0x1DE4, 0x1DE5, 0x1DE6, 0x1DFE, 0x20D0, 0x20D1,
  0x20D4, 0x20D5, 0x20D6, 0x20D7, 0x20DB, 0x20DC, 0x20E1, 0x20E7, 0x20E9, 0x20F0,
  0x2CEF, 0x2CF0, 0x2CF1, 0x2DE0, 0x2DE1, 0x2DE2, 0x2DE3, 0x2DE4, 0x2DE5, 0x2DE6,
  0x2DE7, 0x2DE8, 0x2DE9, 0x2DEA, 0x2DEB, 0x2DEC, 0x2DED, 0x2DEE, 0x2DEF, 0x2DF0,
  0x2DF1, 0x2DF2, 0x2DF3, 0x2DF4, 0x2DF5, 0x2DF6, 0x2DF7, 0x2DF8, 0x2DF9, 0x2DFA,
  0x2DFB, 0x2DFC, 0x2DFD, 0x2DFE, 0x2DFF, 0xA66F, 0xA67C, 0xA67D, 0xA6F0, 0xA6F1,
  0xA8E0, 0xA8E1, 0xA8E2, 0xA8E3, 0xA8E4, 0xA8E5, 0xA8E6, 0xA8E7, 0xA8E8, 0xA8E9,
  0xA8EA, 0xA8EB, 0xA8EC, 0xA8ED, 0xA8EE, 0xA8EF, 0xA8F0, 0xA8F1, 0xAAB0, 0xAAB2,
  0xAAB3, 0xAAB7, 0xAAB8, 0xAABE, 0xAABF, 0xAAC1, 0xFE20, 0xFE21, 0xFE22, 0xFE23,
  0xFE24, 0xFE25, 0xFE26, 0x10A0F, 0x10A38, 0x1D185, 0x1D186, 0x1D187, 0x1D188, 0x1D189,
  0x1D1AA, 0x1D1AB, 0x1D1AC, 0x1D1AD, 0x1D242, 0x1D243, 0x1D244
].map(cp => String.fromCodePoint(cp));

/** Largest row/column count a placeholder can address. */
export const MAX_PLACEHOLDER_CELLS = DIACRITICS.length;

/** Base64 bytes per transmission chunk (protocol maximum). */
const CHUNK_SIZE = 4096;

/**
 * @typedef {Object} TransmitOptions
 * @property {number} id - Image id (1 to 4294967295), referenced by the placeholders
 * @property {number} columns - Width of the placement in cells
 * @property {number} rows - Height of the placement in cells
 * @property {boolean} [passthrough] - Wrap for tmux passthrough (default: inside tmux)
 */

/**
 * Build the escapes that send a PNG to the terminal and create a virtual
 * placement for placeholders (`a=T, U=1`), scaled to `columns` x `rows` cells.
 * Large images are split into chunks as the protocol requires.
 *
 * Write the result to stdout once per image, before drawing its placeholders.
 * Replies are suppressed (`q=2`) so they never arrive as input.
 *
 * @param {Uint8Array} png - PNG file bytes
 * @param {TransmitOptions} options
 * @returns {string}
 */
export function transmitImage(png, options) {
  const { id, columns, rows, passthrough = inTmux() } = options;
  checkId(id);
  checkCells(columns, rows);

  const payload = Buffer.from(png).toString('base64');
  const keys = `a=T,U=1,f=100,q=2,i=${id},c=${columns},r=${rows}`;

  const chunks = [];
  let offset = 0;
  do {
    const data = payload.slice(offset, offset + CHUNK_SIZE);
    offset += CHUNK_SIZE;
    const more = offset < payload.length ? 1 : 0;
    const control = chunks.length === 0 ? `${keys},m=${more}` : `m=${more}`;
    chunks.push(apc(`G${control};${data}`, passthrough));
  } while (offset < payload.length);
  return chunks.join('');
}

/**
 * Build the escape that deletes an image and frees its data in the terminal.
 *
 * @param {number} id
 * @param {{passthrough?: boolean}} [options]
 * @returns {string}
 */
export function deleteImage(id, options = {}) {
  const { passthrough = inTmux() } = options;
  checkId(id);
  return apc(`Ga=d,d=I,q=2,i=${id}`, passthrough);
}

/**
 * Build the placeholder text for an image: one string per row, each `columns`
 * cells wide. Draw these lines where the image should appear; each line is
 * self-contained (it sets and resets its own colour).
 *
 * The image id goes in the foreground colour (24-bit), with its top byte as a
 * third diacritic when the id doesn't fit in 24 bits. The colour must reach the
 * terminal unchanged: inside tmux that needs true-colour support enabled
 * (`set -as terminal-features ',xterm-kitty:RGB'`), or tmux may round it.
 *
 * @param {number} id - Image id passed to transmitImage()
 * @param {number} columns
 * @param {number} rows
 * @returns {string[]}
 */
export function placeholderLines(id, columns, rows) {
  checkId(id);
  checkCells(columns, rows);

  const r = Math.floor(id / 0x10000) & 0xff;
  const g = Math.floor(id / 0x100) & 0xff;
  const b = id % 0x100;
  const high = Math.floor(id / 0x1000000) & 0xff;
  const highMark = high > 0 ? DIACRITICS[high] : '';

  const lines = [];
  for (let row = 0; row < rows; row++) {
    let cells = '';
    for (let col = 0; col < columns; col++) {
      cells += PLACEHOLDER + DIACRITICS[row] + DIACRITICS[col] + highMark;
    }
    lines.push(`\x1b[38;2;${r};${g};${b}m${cells}\x1b[39m`);
  }
  return lines;
}

/**
 * Work out how many cells an image should take: its natural size in cells,
 * scaled down (keeping its aspect ratio) to fit within the limits.
 *
 * @param {{width: number, height: number}} image - Image size in pixels
 * @param {{width: number, height: number}} cell - Cell size in pixels
 * @param {{columns?: number, rows?: number}} [max] - Limits in cells
 * @returns {{columns: number, rows: number}}
 */
export function imageCells(image, cell, max = {}) {
  const maxColumns = Math.min(max.columns ?? Infinity, MAX_PLACEHOLDER_CELLS);
  const maxRows = Math.min(max.rows ?? Infinity, MAX_PLACEHOLDER_CELLS);

  let columns = image.width / cell.width;
  let rows = image.height / cell.height;
  const scale = Math.min(1, maxColumns / columns, maxRows / rows);
  columns *= scale;
  rows *= scale;

  return {
    columns: Math.max(1, Math.round(columns)),
    rows: Math.max(1, Math.round(rows)),
  };
}

/**
 * Read a PNG's size from its header.
 *
 * @param {Uint8Array} bytes
 * @returns {{width: number, height: number} | null} null if not a PNG
 */
export function pngSize(bytes) {
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (bytes.length < 24 || !signature.every((byte, i) => bytes[i] === byte)) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return { width: view.getUint32(16), height: view.getUint32(20) };
}

/**
 * Wrap an escape sequence so tmux passes it through to the outer terminal.
 * Every ESC inside is doubled. tmux needs `set -g allow-passthrough on`.
 *
 * @param {string} sequence
 * @returns {string}
 */
export function tmuxPassthrough(sequence) {
  return `\x1bPtmux;${sequence.replaceAll('\x1b', '\x1b\x1b')}\x1b\\`;
}

/**
 * Whether this process is running inside tmux.
 * @returns {boolean}
 */
export function inTmux() {
  return Boolean(process.env.TMUX);
}

/**
 * Ask the terminal for its cell size in pixels (`CSI 16 t`).
 *
 * Reads the reply from stdin, so call it before your own input handling starts.
 * Puts stdin in raw mode for the duration if it isn't already. Resolves to null
 * when there's no TTY or no reply within the timeout; callers should then fall
 * back to an assumed size (cells are typically about twice as tall as wide).
 *
 * @param {{timeout?: number}} [options]
 * @returns {Promise<{width: number, height: number} | null>}
 */
export function queryCellSize(options = {}) {
  const { timeout = 300 } = options;
  const stdin = process.stdin;
  if (!stdin.isTTY || !process.stdout.isTTY) return Promise.resolve(null);

  return new Promise(resolve => {
    const wasRaw = stdin.isRaw;
    let received = '';

    const finish = (/** @type {{width: number, height: number} | null} */ result) => {
      clearTimeout(timer);
      stdin.off('data', onData);
      if (!wasRaw) {
        stdin.setRawMode(false);
        stdin.pause();
      }
      resolve(result);
    };

    const onData = (/** @type {Buffer} */ chunk) => {
      received += chunk.toString('latin1');
      const match = /\x1b\[6;(\d+);(\d+)t/.exec(received);
      if (match) {
        const height = Number(match[1]);
        const width = Number(match[2]);
        finish(width > 0 && height > 0 ? { width, height } : null);
      }
    };

    const timer = setTimeout(() => finish(null), timeout);
    if (!wasRaw) stdin.setRawMode(true);
    stdin.resume();
    stdin.on('data', onData);
    process.stdout.write('\x1b[16t');
  });
}

// ============================================================
// Private helpers
// ============================================================

/**
 * @param {string} body
 * @param {boolean} passthrough
 * @returns {string}
 */
function apc(body, passthrough) {
  const sequence = `\x1b_${body}\x1b\\`;
  return passthrough ? tmuxPassthrough(sequence) : sequence;
}

/** @param {number} id */
function checkId(id) {
  if (!Number.isInteger(id) || id < 1 || id > 0xffffffff) {
    throw new RangeError(`Image id must be an integer from 1 to 4294967295, got ${id}`);
  }
}

/**
 * @param {number} columns
 * @param {number} rows
 */
function checkCells(columns, rows) {
  for (const [name, value] of [['columns', columns], ['rows', rows]]) {
    if (!Number.isInteger(value) || value < 1 || value > MAX_PLACEHOLDER_CELLS) {
      throw new RangeError(`${name} must be an integer from 1 to ${MAX_PLACEHOLDER_CELLS}, got ${value}`);
    }
  }
}
