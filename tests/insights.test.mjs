import test from 'node:test';
import assert from 'node:assert/strict';
import { Series } from '../src/pulse/series.ts';
import { movingAverage } from '../src/core/average.ts';
const bar = (time, close) => ({
  time,
  open: close,
  close,
  high: close,
  low: close,
});
test('range audit isolates one correction without mutating the accepted series', () => {
  const s = new Series(1000);
  s.load([bar(0, 100), bar(1000, 120), bar(2000, 110), bar(4000, 115)]);
  s.update({ revision: 2, candle: bar(2000, 90) });
  s.update({ revision: 1, candle: bar(2000, 70) });
  const j = s.journey(2000, 0);
  assert.equal(j.correctedInRange, 1);
  assert.equal(j.maxDrawdownPct, -25);
  assert.ok(Math.abs(j.priorMetrics.netReturnPct - 10) < 1e-8);
  assert.ok(Math.abs(j.priorMetrics.maxDrawdownPct + 100 / 12) < 1e-8);
  assert.equal(s.rows[2].close, 90);
  assert.equal(s.journey(0, 4000).coveragePct, 80);
  assert.equal(s.journey(0, 1000).priorMetrics, undefined);
});
test('average seeds from SMA and requires consecutive observations after gaps', () => {
  const rows = [1, 2, 3, 7, 8, 9, 10].map((x, i) => bar(i < 4 ? i : i + 1, x));
  assert.deepEqual(movingAverage(rows, 1, 'EMA', 3), [
    NaN,
    NaN,
    2,
    4.5,
    NaN,
    NaN,
    9,
  ]);
  assert.equal(movingAverage(rows, 1, 'SMA', 3)[3], 4);
  assert.deepEqual(movingAverage(rows, 1, 'off'), []);
});
