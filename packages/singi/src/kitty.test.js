// @ts-check

import { describe, it, expect } from 'bun:test';
import {
  PLACEHOLDER, MAX_PLACEHOLDER_CELLS, transmitImage, deleteImage, placeholderLines,
  imageCells, pngSize, tmuxPassthrough,
} from './kitty.js';
import { tokenize, stringWidth, sliceWidth } from './width.js';

const bytes = (/** @type {string} */ text) => new TextEncoder().encode(text);

describe('transmitImage', () => {
  it('sends a small image in one APC escape with a virtual placement', () => {
    const out = transmitImage(bytes('abc'), { id: 7, columns: 4, rows: 2, passthrough: false });
    expect(out).toBe('\x1b_Ga=T,U=1,f=100,q=2,i=7,c=4,r=2,m=0;YWJj\x1b\\');
  });

  it('splits large images into 4096-byte chunks', () => {
    const data = new Uint8Array(7000).fill(65);
    const out = transmitImage(data, { id: 1, columns: 1, rows: 1, passthrough: false });
    const chunks = [...tokenize(out)];
    expect(chunks.every(t => t.type === 'escape')).toBe(true);
    expect(chunks.length).toBe(3); // 9336 base64 bytes

    const controls = chunks.map(t => t.text.slice(3, t.text.indexOf(';')));
    expect(controls).toEqual(['a=T,U=1,f=100,q=2,i=1,c=1,r=1,m=1', 'm=1', 'm=0']);

    const payload = chunks.map(t => t.text.slice(t.text.indexOf(';') + 1, -2)).join('');
    expect(payload).toBe(Buffer.from(data).toString('base64'));
    expect(chunks.slice(0, -1).every(t => t.text.length - t.text.indexOf(';') - 3 === 4096)).toBe(true);
  });

  it('wraps every chunk for tmux passthrough', () => {
    const out = transmitImage(new Uint8Array(4000), { id: 1, columns: 1, rows: 1, passthrough: true });
    const chunks = [...tokenize(out)];
    expect(chunks.length).toBe(2);
    for (const chunk of chunks) {
      expect(chunk.text.startsWith('\x1bPtmux;\x1b\x1b_G')).toBe(true);
      expect(chunk.text.endsWith('\x1b\x1b\\\x1b\\')).toBe(true);
    }
  });

  it('rejects invalid ids and sizes', () => {
    expect(() => transmitImage(bytes('a'), { id: 0, columns: 1, rows: 1 })).toThrow(RangeError);
    expect(() => transmitImage(bytes('a'), { id: 1, columns: 0, rows: 1 })).toThrow(RangeError);
    expect(() => transmitImage(bytes('a'), { id: 1, columns: 1, rows: MAX_PLACEHOLDER_CELLS + 1 })).toThrow(RangeError);
  });
});

describe('deleteImage', () => {
  it('deletes by id and frees the data', () => {
    expect(deleteImage(9, { passthrough: false })).toBe('\x1b_Ga=d,d=I,q=2,i=9\x1b\\');
  });
});

describe('tmuxPassthrough', () => {
  it('doubles every ESC and wraps in a DCS', () => {
    expect(tmuxPassthrough('\x1b_Gx\x1b\\')).toBe('\x1bPtmux;\x1b\x1b_Gx\x1b\x1b\\\x1b\\');
  });
});

describe('placeholderLines', () => {
  it('makes one line per row, each as wide as the image in cells', () => {
    const lines = placeholderLines(1, 5, 3);
    expect(lines.length).toBe(3);
    for (const line of lines) expect(stringWidth(line)).toBe(5);
  });

  it('encodes the image id in the foreground colour and closes it', () => {
    const [line] = placeholderLines(0x123456, 1, 1);
    expect(line.startsWith('\x1b[38;2;18;52;86m')).toBe(true);
    expect(line.endsWith('\x1b[39m')).toBe(true);
  });

  it('marks each cell with its row and column', () => {
    const lines = placeholderLines(1, 3, 2);
    const cells = lines.map(line => [...tokenize(line)].filter(t => t.type === 'char').map(t => t.text));
    // Row 1, column 2: placeholder + diacritic #1 (U+030D) + diacritic #2 (U+030E)
    expect(cells[1][2]).toBe(PLACEHOLDER + '̍̎');
    expect(cells[0][0]).toBe(PLACEHOLDER + '̅̅');
  });

  it('adds the top byte of large ids as a third diacritic', () => {
    const [line] = placeholderLines(0x02000001, 1, 1);
    expect(line).toBe('\x1b[38;2;0;0;1m' + PLACEHOLDER + '̅̅̎' + '\x1b[39m');
  });

  it('slices by cell without breaking placeholders', () => {
    const [line] = placeholderLines(1, 4, 1);
    expect(stringWidth(sliceWidth(line, 2))).toBe(2);
  });
});

describe('imageCells', () => {
  const cell = { width: 10, height: 20 };

  it('uses the natural size in cells', () => {
    expect(imageCells({ width: 200, height: 200 }, cell)).toEqual({ columns: 20, rows: 10 });
  });

  it('scales down to fit, keeping the aspect ratio', () => {
    expect(imageCells({ width: 1000, height: 500 }, cell, { columns: 50 })).toEqual({ columns: 50, rows: 13 });
    expect(imageCells({ width: 200, height: 2000 }, cell, { rows: 20 })).toEqual({ columns: 4, rows: 20 });
  });

  it('never returns less than one cell', () => {
    expect(imageCells({ width: 1, height: 1 }, cell)).toEqual({ columns: 1, rows: 1 });
  });
});

describe('pngSize', () => {
  it('reads width and height from the header', () => {
    const header = new Uint8Array(24);
    header.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    new DataView(header.buffer).setUint32(16, 640);
    new DataView(header.buffer).setUint32(20, 480);
    expect(pngSize(header)).toEqual({ width: 640, height: 480 });
  });

  it('returns null for other data', () => {
    expect(pngSize(bytes('GIF89a not a png at all...'))).toBeNull();
  });
});
