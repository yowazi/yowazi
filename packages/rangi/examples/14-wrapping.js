#!/usr/bin/env bun

/**
 * Example 14: Wrapping
 *
 * Demonstrates wrap() for styled text: word breaks, indents for lists and quotes,
 * and styles/hyperlinks that stay correct on every wrapped line.
 *
 * Pass a width to try others: bun examples/14-wrapping.js 30
 */

import { Style, wrap, setTheme, dark } from '@yowazi/rangi';

// Force TrueColor for this example
process.env.FORCE_COLOR = '3';
setTheme(dark);

const width = Number(process.argv[2]) || Math.min(process.stdout.columns || 60, 60);
const ruler = '─'.repeat(width);

const bold = new Style().bold();
const italic = new Style().italic();
const accent = new Style().foreground('primary');
const highlight = new Style().foreground('warning').background('alert');
const muted = new Style().dim();
const link = (/** @type {string} */ url, /** @type {string} */ text) => `\x1b]8;;${url}\x1b\\${text}\x1b]8;;\x1b\\`;

console.log(`\n=== Wrapping at ${width} columns ===\n`);
console.log(muted.render(ruler));

// 1. A paragraph with styles that cross line breaks
console.log(bold.render('1. Paragraph with styles crossing breaks:'));
const paragraph =
  `Wrapping keeps ${bold.render('bold text that runs across several lines')} and ` +
  `${highlight.render('coloured backgrounds that would otherwise bleed into the padding')} ` +
  `correct on every line, so each line can be scrolled or padded on its own.`;
console.log(wrap(paragraph, width));
console.log();

// 2. List items with a hanging indent
console.log(bold.render('2. List items (indent + hanging indent):'));
for (const item of [
  'Short item.',
  `A longer item that wraps onto a second line and keeps its ${italic.render('hanging indent')} aligned.`,
  'Another item with a verylongwordthatcannotfitonasinglelineatallsoitissplit.',
]) {
  console.log(wrap(item, width, { indent: accent.render('• '), hangingIndent: '  ' }));
}
console.log();

// 3. A block quote with a styled prefix on every line
console.log(bold.render('3. Block quote (styled prefix on every line):'));
const quote = 'The quote bar is a styled indent. It counts toward the width, and the text after it wraps without picking up its colour.';
console.log(wrap(quote, width, { indent: accent.render('│ ') }));
console.log();

// 4. Hyperlinks and wide characters
console.log(bold.render('4. Hyperlinks and wide characters:'));
const mixed =
  `Read the ${link('https://example.com/docs', accent.render('documentation for the wrapping function'))} ` +
  `or say 你好 to the 👋 team. Accented letters like é stay in one piece.`;
console.log(wrap(mixed, width));
console.log(muted.render(ruler));
console.log();
