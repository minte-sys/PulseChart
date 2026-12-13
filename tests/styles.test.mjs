import test from 'node:test';
import assert from 'node:assert/strict';
import { drawClosePath, drawOhlc } from '../src/renderers/PriceStyles.ts';
const rows = [1, 2, 4, 6, 7].map((time) => ({
  time,
  open: 9,
  high: 12,
  low: 7,
  close: 10,
}));
const id = (x) => x;
function mock() {
  const paths = [],
    fills = [];
  let path = [];
  return {
    paths,
    fills,
    save() {},
    restore() {},
    beginPath() {
      path = [];
    },
    moveTo(x, y) {
      path.push([x, y]);
    },
    lineTo(x, y) {
      path.push([x, y]);
    },
    arc(x, y) {
      path.push([x, y]);
    },
    stroke() {
      paths.push([...path]);
    },
    fill() {
      fills.push([...path]);
    },
    closePath() {},
    createLinearGradient() {
      return { addColorStop() {} };
    },
  };
}
for (const area of [true, false])
  test(
    (area ? 'area' : 'line') +
      ' leaves gaps and preserves isolated observations',
    () => {
      const ctx = mock();
      drawClosePath(ctx, rows, 1, id, id, 100, area, false);
      assert.deepEqual(ctx.paths, [
        [
          [1, 10],
          [2, 10],
        ],
        [
          [6, 10],
          [7, 10],
        ],
      ]);
      assert.equal(ctx.fills.length, area ? 3 : 1);
      assert.ok(
        ctx.fills.some((path) => path.length === 1 && path[0][0] === 4),
      );
      for (const fill of ctx.fills)
        assert.ok(
          fill.at(-1)[0] === fill[0][0] &&
            Math.max(...fill.map((p) => p[0])) - fill[0][0] <= 1,
        );
    },
  );
test('OHLC draws high to low, left open and right close', () => {
  const ctx = mock();
  drawOhlc(ctx, rows.slice(0, 1), 10, id, id, false);
  const p = ctx.paths[0];
  assert.deepEqual(p.slice(0, 2), [
    [1, 12],
    [1, 7],
  ]);
  assert.ok(p[2][0] < 1 && p[2][1] === 9 && p[5][0] > 1 && p[5][1] === 10);
});
