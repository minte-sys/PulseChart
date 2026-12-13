import test from 'node:test';
import assert from 'node:assert/strict';
import { Series, lowerBound } from '../src/pulse/series.ts';
import {
  timeToX,
  xToTime,
  priceToY,
  yToPrice,
  calculatePriceRange,
} from '../src/core/Scale.ts';
const bar = (time, close = 10) => ({
  time,
  open: close,
  high: close + 1,
  low: close - 1,
  close,
});
function history() {
  const s = new Series(1000);
  s.load([bar(2000), bar(0), bar(1000)]);
  return s;
}
test('sort, deduplicate, isolate input', () => {
  const s = history(),
    c = bar(0);
  s.load([bar(1000), bar(0, 2), c]);
  c.close = 99;
  assert.deepEqual(
    s.rows.map((x) => x.close),
    [10, 10],
  );
  assert.equal(lowerBound(s.rows, 500), 1);
});
test('gaps fill without shifting later timestamps', () => {
  const s = history();
  s.update({ revision: 1, candle: bar(5000) });
  assert.equal(s.summary().missingIntervals, 2);
  for (const t of [4000, 3000]) s.update({ revision: 1, candle: bar(t) });
  assert.equal(s.summary().coveragePct, 100);
});
test('equal and older revisions cannot overwrite a candle', () => {
  const s = history();
  for (const revision of [2, 2, 1])
    s.update({ revision, candle: bar(1000, revision) });
  assert.equal(s.rows[1].close, 2);
  assert.equal(s.summary().duplicatesDropped, 1);
  assert.equal(s.summary().correction.before[3], 10);
});
test('delay counts and resets', () => {
  const s = history();
  s.update({ revision: 1, candle: bar(0), sentAt: 0, receivedAt: 5100 });
  assert.equal(s.summary().delayedUpdates, 1);
  s.load([]);
  assert.equal(s.summary().delayedUpdates, 0);
});
test('reject invalid data atomically', () => {
  const s = history();
  assert.throws(() => s.load([bar(0), bar(99)]));
  assert.throws(() =>
    s.update({ candle: { ...bar(0), high: 1 }, revision: 1 }),
  );
  assert.equal(s.rows.length, 3);
  assert.throws(() => new Series(0));
});
test('reverse selection and peak before trough', () => {
  const s = history();
  s.load([100, 120, 90, 110].map((p, i) => bar(1000 * i, p)));
  const j = s.journey(3000, 0);
  assert.equal(j.maxDrawdownPct, -25);
  assert.equal(j.peakTime, 1000);
  assert.equal(j.troughTime, 2000);
  assert.equal(j.directionChanges, 2);
  assert.equal(s.journey(0, 4000).coveragePct, 80);
});
test('round trip scales and constant-price padding', () => {
  const v = { startTime: 0, endTime: 1000 },
    r = { min: 1, max: 5 };
  assert.equal(xToTime(timeToX(500, v, 300), v, 300), 500);
  assert.equal(yToPrice(priceToY(3, r, 400), r, 400), 3);
  const flat = calculatePriceRange([{ ...bar(0), low: 10, high: 10 }], v);
  assert.ok(flat.min < 10 && flat.max > 10);
});
test('bounded storage after eviction', () => {
  const s = new Series(1000);
  s.load(Array.from({ length: 20000 }, (_, i) => bar(i * 1000)));
  s.update({ candle: bar(20000000), revision: 1 });
  assert.equal(s.rows.length, 20000);
  assert.equal(s.rows[0].time, 1000);
  assert.equal(s.summary().missingIntervals, 0);
});
