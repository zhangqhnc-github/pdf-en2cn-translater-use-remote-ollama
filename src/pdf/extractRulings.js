import { OPS, Util } from 'pdfjs-dist/legacy/build/pdf.mjs';

const stroked = new Set([OPS.stroke, OPS.closeStroke, OPS.fillStroke, OPS.eoFillStroke,
  OPS.closeFillStroke, OPS.closeEOFillStroke]);

export function extractRulings(operators, viewport) {
  const vertical = [];
  const horizontal = [];
  const stack = [];
  let matrix = [1, 0, 0, 1, 0, 0];
  for (let index = 0; index < operators.fnArray.length; index++) {
    const op = operators.fnArray[index];
    const args = operators.argsArray[index] || [];
    if (op === OPS.save) stack.push(matrix);
    else if (op === OPS.restore) matrix = stack.pop() || matrix;
    else if (op === OPS.transform) matrix = Util.transform(matrix, args);
    else if (op === OPS.constructPath && stroked.has(args[0])) {
      const transform = Util.transform(viewport.transform, matrix);
      let current;
      let start;
      const segment = end => {
        if (current && Math.abs(current[0] - end[0]) < .5 && Math.abs(current[1] - end[1]) > 1) {
          vertical.push({ x: end[0], top: Math.min(current[1], end[1]), bottom: Math.max(current[1], end[1]) });
        } else if (current && Math.abs(current[1] - end[1]) < .5 && Math.abs(current[0] - end[0]) > 1) {
          horizontal.push({ y: end[1], left: Math.min(current[0], end[0]), right: Math.max(current[0], end[0]) });
        }
        current = end;
      };
      // PDF.js packs move, line, cubic, quadratic and close operations as 0..4.
      for (const path of args[1] || []) {
        for (let cursor = 0; cursor < path.length;) {
          const command = path[cursor++];
          if (command === 0 || command === 1) {
            const end = [path[cursor++], path[cursor++]];
            Util.applyTransform(end, transform);
            if (command === 0) start = current = end;
            else segment(end);
          } else if (command === 2 || command === 3) {
            cursor += command === 2 ? 6 : 4;
            current = [path[cursor - 2], path[cursor - 1]];
            Util.applyTransform(current, transform);
          } else if (command === 4 && start) segment(start);
          else break;
        }
      }
    }
  }
  return { vertical, horizontal };
}
