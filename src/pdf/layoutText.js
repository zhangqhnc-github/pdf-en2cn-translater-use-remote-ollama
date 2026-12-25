import { AppError } from '../../shared/contracts.js';

const characterSets = new WeakMap();

export function wrapText(text, { font, fontSize, maxWidth }) {
  if (!Number.isFinite(maxWidth) || maxWidth <= 0 || !Number.isFinite(fontSize) || fontSize <= 0) {
    throw new AppError('LAYOUT', 'The available text width is too small.');
  }
  let characters = characterSets.get(font);
  if (!characters) {
    characters = new Set(font.getCharacterSet());
    characterSets.set(font, characters);
  }
  const normalized = text.replace(/\r\n?/g, '\n').replaceAll('\t', '    ');
  for (const char of normalized) {
    if (char !== '\n' && !characters.has(char.codePointAt(0))) {
      throw new AppError('MISSING_GLYPH', `The bundled font has no glyph for U+${char.codePointAt(0).toString(16).toUpperCase()}. Try a different model output.`);
    }
  }
  const lines = [];
  for (const paragraph of normalized.split('\n')) {
    let line = '';
    for (const char of paragraph) {
      if (font.widthOfTextAtSize(char, fontSize) > maxWidth) throw new AppError('LAYOUT', 'A glyph is wider than the available text area.');
      if (font.widthOfTextAtSize(line + char, fontSize) > maxWidth) {
        const space = line.lastIndexOf(' ');
        if (space > line.length * .5) {
          lines.push(line.slice(0, space));
          line = line.slice(space + 1) + char;
        } else {
          lines.push(line.trimEnd());
          line = char;
        }
      } else line += char;
    }
    lines.push(line.trimEnd());
  }
  return lines;
}
