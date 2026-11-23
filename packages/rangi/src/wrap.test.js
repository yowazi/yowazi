// @ts-check

import { describe, it, expect } from 'bun:test';
import { wrap } from './wrap.js';
import { stringWidth, stripAnsi } from '@yowazi/singi';

const B = '\x1b[1m';
const B_OFF = '\x1b[22m';
const RED = '\x1b[38;2;255;0;0m';
const FG_OFF = '\x1b[39m';

describe('wrap - plain text', () => {
  it('breaks at spaces, keeping whole words', () => {
    expect(wrap('the quick brown fox jumps', 10)).toBe('the quick\nbrown fox\njumps');
  });

  it('leaves short text alone', () => {
    expect(wrap('hello', 10)).toBe('hello');
    expect(wrap('', 10)).toBe('');
  });

  it('fills lines exactly to the width', () => {
    expect(wrap('aaaa bbbb', 9)).toBe('aaaa bbbb');
    expect(wrap('aaaa bbbbb', 9)).toBe('aaaa\nbbbbb');
  });

  it('splits words wider than a line', () => {
    expect(wrap('abcdefghij', 4)).toBe('abcd\nefgh\nij');
    expect(wrap('ab cdefghij', 4)).toBe('ab c\ndefg\nhij');
  });

  it('drops spaces at a break but keeps leading and inner spaces', () => {
    expect(wrap('  indented  text here', 12)).toBe('  indented\ntext here');
  });

  it('keeps existing newlines', () => {
    expect(wrap('one two\nthree four five', 10)).toBe('one two\nthree four\nfive');
    expect(wrap('a\n\nb', 10)).toBe('a\n\nb');
  });

  it('expands tabs', () => {
    expect(wrap('a\tb', 10)).toBe('a    b');
    expect(wrap('a\tb', 10, { tabWidth: 2 })).toBe('a  b');
  });

  it('never returns a line wider than the width', () => {
    const text = 'Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor.';
    for (let width = 1; width <= 30; width++) {
      for (const line of wrap(text, width).split('\n')) {
        expect(stringWidth(line)).toBeLessThanOrEqual(width);
      }
    }
  });
});

describe('wrap - wide characters and clusters', () => {
  it('measures CJK and emoji by column', () => {
    expect(wrap('你好世界', 4)).toBe('你好\n世界');
    expect(wrap('👋 hi 👋', 5)).toBe('👋 hi\n👋');
  });

  it('never splits combining marks from their base', () => {
    expect(wrap('ééé', 2)).toBe('éé\né');
  });

  it('keeps kitty placeholder cells whole', () => {
    const P = '\u{10EEEE}̅';
    const cells = P + '̅' + P + '̍' + P + '̎';
    expect(wrap(cells, 2).split('\n').map(l => stringWidth(l))).toEqual([2, 1]);
    expect(stripAnsi(wrap(cells, 2)).replace('\n', '')).toBe(cells);
  });
});

describe('wrap - indents', () => {
  it('applies the indent to the first line and the hanging indent after', () => {
    expect(wrap('one two three four', 10, { indent: '• ', hangingIndent: '  ' }))
      .toBe('• one two\n  three\n  four');
  });

  it('uses the indent for every line when no hanging indent is given', () => {
    expect(wrap('one two three four', 9, { indent: '> ' })).toBe('> one two\n> three\n> four');
  });

  it('counts styled indents by their visible width', () => {
    const quote = RED + '│ ' + FG_OFF;
    const lines = wrap('aaa bbb ccc', 9, { indent: quote }).split('\n');
    expect(lines.map(l => stripAnsi(l))).toEqual(['│ aaa bbb', '│ ccc']);
  });
});

describe('wrap - styles across breaks', () => {
  it('closes and reopens a style that spans a break', () => {
    expect(wrap(`${B}bold words here${B_OFF}`, 10)).toBe(
      `${B}bold words${B_OFF}\n${B}here${B_OFF}`
    );
  });

  it('makes every line stand alone', () => {
    const text = `plain ${B}bold ${RED}red bold${FG_OFF} bold${B_OFF} plain again`;
    expect(wrap(text, 8).split('\n')).toEqual([
      'plain',
      `${B}bold ${RED}red\x1b[22;39m`,
      `\x1b[1;38;2;255;0;0mbold${FG_OFF}${B_OFF}`,
      `${B}bold${B_OFF}`,
      'plain',
      'again',
    ]);
  });

  it('reopens combined SGR codes', () => {
    expect(wrap('\x1b[1;31maaa bbb\x1b[0m', 4)).toBe('\x1b[1;31maaa\x1b[22;39m\n\x1b[1;31mbbb\x1b[0m');
  });

  it('reopens hyperlinks on the next line', () => {
    const open = '\x1b]8;;https://example.com\x1b\\';
    const close = '\x1b]8;;\x1b\\';
    expect(wrap(`${open}a link text${close}`, 6)).toBe(
      `${open}a link${close}\n${open}text${close}`
    );
  });

  it('does not add codes when nothing is open at a break', () => {
    expect(wrap(`${B}bold${B_OFF} plain words`, 10)).toBe(`${B}bold${B_OFF} plain\nwords`);
  });

  it('keeps style changes that sit on dropped spaces', () => {
    expect(wrap(`aaaa ${B}bbbb${B_OFF}`, 4)).toBe(`aaaa\n${B}bbbb${B_OFF}`);
  });

  it('carries a style across an existing newline', () => {
    expect(wrap(`${B}one\ntwo${B_OFF}`, 10)).toBe(`${B}one${B_OFF}\n${B}two${B_OFF}`);
  });
});
