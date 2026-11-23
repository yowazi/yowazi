#!/usr/bin/env bun

/**
 * Example 06: Kitty image placeholders
 *
 * Shows an image with the kitty graphics protocol using Unicode placeholders,
 * which also works inside tmux (with `set -g allow-passthrough on`).
 *
 * The image data is sent once; the image then appears wherever its placeholder
 * text is printed. The placeholders are ordinary one-column text to singi.
 *
 * Usage:
 *   bun examples/06-kitty-image.js            # generated test image
 *   bun examples/06-kitty-image.js photo.png  # your own PNG
 */

import { readFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import {
  transmitImage,
  placeholderLines,
  imageCells,
  pngSize,
  queryCellSize,
  inTmux,
  getTerminalSize,
  stringWidth,
  sliceWidth,
} from '@yowazi/singi';

const IMAGE_ID = 4242;
const FALLBACK_CELL = { width: 10, height: 20 };

const path = process.argv[2];
const png = path ? readFileSync(path) : gradientPng(320, 160);
const size = pngSize(png);
if (!size) {
  console.error(`${path} is not a PNG (kitty's placeholder images need PNG data)`);
  process.exit(1);
}

const measured = await queryCellSize();
const cell = measured ?? FALLBACK_CELL;
const terminal = getTerminalSize();
const { columns, rows } = imageCells(size, cell, {
  columns: Math.min(terminal.width - 4, 60),
  rows: Math.min(terminal.height - 12, 20),
});

console.log('\n=== Kitty image placeholders ===\n');
console.log(`Image:      ${size.width} x ${size.height} px${path ? ` (${path})` : ' (generated)'}`);
console.log(`Cell size:  ${cell.width} x ${cell.height} px${measured ? ' (from terminal)' : ' (no reply, assumed)'}`);
console.log(`Placement:  ${columns} x ${rows} cells`);
console.log(`tmux:       ${inTmux() ? 'yes, using passthrough' : 'no'}`);
console.log();

// Send the image once. Nothing appears yet: it's a virtual placement.
process.stdout.write(transmitImage(png, { id: IMAGE_ID, columns, rows }));

// Draw it by printing its placeholder lines, indented like any other text.
const lines = placeholderLines(IMAGE_ID, columns, rows);
for (const line of lines) {
  console.log('  ' + line);
}

console.log();
console.log(`Each line measures ${stringWidth(lines[0])} columns.`);
console.log('The left half, cut with sliceWidth():');
console.log();

// The same image again, cut to half its width: placeholders slice like text.
const half = Math.max(1, Math.floor(columns / 2));
for (const line of lines) {
  console.log('  ' + sliceWidth(line, half));
}
console.log();

/**
 * Build a PNG test image (RGB gradient) without any dependencies.
 * @param {number} width
 * @param {number} height
 * @returns {Uint8Array}
 */
function gradientPng(width, height) {
  const raw = new Uint8Array((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) {
    const row = y * (width * 3 + 1);
    raw[row] = 0; // filter: none
    for (let x = 0; x < width; x++) {
      const i = row + 1 + x * 3;
      raw[i] = Math.round((x / width) * 255);
      raw[i + 1] = Math.round((y / height) * 255);
      raw[i + 2] = 160;
    }
  }

  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  header.set([8, 2, 0, 0, 0], 8); // 8-bit, RGB, deflate, no filter, no interlace

  return concat([
    new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', new Uint8Array(0)),
  ]);
}

/**
 * @param {string} type
 * @param {Uint8Array} data
 */
function chunk(type, data) {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  out.set(new TextEncoder().encode(type), 4);
  out.set(data, 8);
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

/** @param {Uint8Array[]} parts */
function concat(parts) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

/** @param {Uint8Array} bytes */
function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let k = 0; k < 8; k++) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
