import { OPS, Util } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { extractRulings } from './extractRulings.js';

const textOps = new Set([OPS.showText, OPS.showSpacedText, OPS.nextLineShowText, OPS.nextLineSetSpacingShowText]);
const normalize = text => text.replace(/\s+/g, '');

function textStyles(operators, commonObjects) {
  const runs = [];
  const stack = [];
  let state = { color: [0, 0, 0], fontName: '' };
  for (let index = 0; index < operators.fnArray.length; index++) {
    const op = operators.fnArray[index];
    const args = operators.argsArray[index] || [];
    if (op === OPS.save) stack.push({ ...state });
    else if (op === OPS.restore) state = stack.pop() || state;
    else if (op === OPS.setFont) state = { ...state, fontName: args[0] };
    else if (op === OPS.setFillRGBColor && typeof args[0] === 'string' && /^#[0-9a-f]{6}$/i.test(args[0])) {
      state = { ...state, color: [1, 3, 5].map(offset => parseInt(args[0].slice(offset, offset + 2), 16) / 255) };
    } else if (op === OPS.setFillGray) state = { ...state, color: [args[0], args[0], args[0]] };
    else if (op === OPS.setFillCMYKColor) {
      state = { ...state, color: args.slice(0, 3).map(value => 1 - Math.min(1, value + args[3])) };
    } else if (textOps.has(op)) {
      const glyphs = args.find(Array.isArray) || [];
      const text = glyphs.map(glyph => typeof glyph === 'object' && glyph ? glyph.unicode || '' : '').join('');
      if (!normalize(text)) continue;
      const font = commonObjects.has(state.fontName) ? commonObjects.get(state.fontName) : {};
      runs.push({ text: normalize(text), fontName: state.fontName, color: state.color,
        bold: !!(font.bold || font.black), italic: !!font.italic });
    }
  }
  return runs;
}

/**
 * @param {import('pdfjs-dist/types/src/display/api').TextItem[]} items
 * @param {import('pdfjs-dist').PageViewport} viewport
 * @returns {import('../../shared/contracts.js').TextBlock[]}
 */
export function extractLayout(items, viewport, operators, commonObjects) {
  const runs = textStyles(operators, commonObjects);
  const { vertical, horizontal } = extractRulings(operators, viewport);
  let cursor = 0;
  const fragments = items.map(item => {
    const transform = Util.transform(viewport.transform, item.transform);
    const fontSize = Math.max(1, Math.hypot(transform[2], transform[3]));
    const rotation = Math.atan2(transform[1], transform[0]) * 180 / Math.PI;
    const text = normalize(item.str);
    let style = runs.slice(cursor).find(run => run.fontName === item.fontName && run.text.includes(text));
    if (style) {
      const position = runs.indexOf(style);
      const end = style.text.indexOf(text) + text.length;
      if (end >= style.text.length) cursor = position + 1;
      else { style.text = style.text.slice(end); cursor = position; }
    }
    style ||= { text, fontName: item.fontName, color: [0, 0, 0], bold: false, italic: false };
    const centerX = transform[4] + Math.min(item.width, fontSize) / 2;
    const centerY = transform[5] - fontSize / 2;
    const sides = vertical.filter(line => line.top <= centerY && line.bottom >= centerY);
    const ends = horizontal.filter(line => line.left <= centerX && line.right >= centerX);
    const cell = {
      left: Math.max(0, ...sides.filter(line => line.x < centerX).map(line => line.x)),
      right: Math.min(viewport.width, ...sides.filter(line => line.x > centerX).map(line => line.x)),
      top: Math.max(0, ...ends.filter(line => line.y < centerY).map(line => line.y)),
      bottom: Math.min(viewport.height, ...ends.filter(line => line.y > centerY).map(line => line.y)),
    };
    return {
      text: item.str.trim(), x: Math.max(0, transform[4]), y: Math.max(0, transform[5] - fontSize),
      baseline: transform[5], width: Math.max(item.width, fontSize / 2), height: fontSize * 1.2,
      fontSize, rotation, color: style.color, bold: style.bold, italic: style.italic, cell,
    };
  }).sort((a, b) => a.y - b.y || a.x - b.x);
  const sameStyle = (a, b) => Math.abs(a.fontSize - b.fontSize) < .5 &&
    Math.abs(a.rotation - b.rotation) < 1 && a.bold === b.bold && a.italic === b.italic &&
    Object.keys(a.cell).every(key => Math.abs(a.cell[key] - b.cell[key]) < .5) &&
    a.color.every((value, index) => Math.abs(value - b.color[index]) < .01);
  const rows = [];
  for (const fragment of fragments) {
    const row = rows.find(row => sameStyle(row, fragment) &&
      Math.abs(row.baseline - fragment.baseline) < fragment.fontSize * .3 &&
      fragment.x >= row.x && fragment.x - (row.x + row.width) < fragment.fontSize * 1.5);
    if (row) {
      row.text += ` ${fragment.text}`;
      row.width = fragment.x + fragment.width - row.x;
    } else rows.push({ ...fragment });
  }
  const blocks = [];
  for (const row of rows) {
    const block = [...blocks].reverse().find(block => sameStyle(block, row) &&
      Math.abs(block.x - row.x) < row.fontSize * .5 && Math.abs(row.rotation) < 1 &&
      row.baseline > block.lastBaseline && row.baseline - block.lastBaseline <= row.fontSize * 2.6);
    if (block) {
      block.text += `\n${row.text}`;
      block.height = row.y + row.height - block.y;
      block.width = Math.max(block.width, row.width);
      block.lastBaseline = row.baseline;
    } else blocks.push({ ...row, lastBaseline: row.baseline });
  }
  return blocks.map(block => {
    const right = blocks.filter(other => other !== block && other.x > block.x &&
      other.y < block.y + block.height && other.y + other.height > block.y);
    const rightEdge = Math.min(viewport.width, block.cell.right, ...right.map(other => other.x - 4));
    const below = blocks.filter(other => other !== block && other.y > block.y &&
      other.x < block.x + block.width && other.x + other.width > block.x);
    const bottom = Math.min(viewport.height, block.cell.bottom, ...below.map(other => other.y - 4));
    const { lastBaseline: _lastBaseline, cell: _cell, ...result } = block;
    result.width = Math.max(1, Math.min(block.width + block.fontSize * 2, rightEdge - block.x));
    result.height = Math.max(1, Math.min(block.height + block.fontSize * .5, bottom - block.y));
    return result;
  });
}
