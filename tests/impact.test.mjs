import test from 'node:test';
import assert from 'node:assert/strict';
import { Series } from '../src/pulse/series.ts';
import { directionChange } from '../src/core/impact.ts';
import { sampleFeed } from '../src/demo/sampleFeed.ts';
test('sample return flip is derived from real reducer output for every interval', () => {
  const old = globalThis.window;
  globalThis.window = {
    setInterval() {
      return 0;
    },
  };
  try {
    for (const step of [
      1000, 10000, 60000, 300000, 900000, 3600000, 86400000,
    ]) {
      const s = new Series(step);
      const feed = sampleFeed('BTC/USD', step, {
        history: (r) => s.load(r),
        update: (u) => s.update(u),
        log() {},
        status() {},
      });
      const range = feed.simulate('reversal');
      const stats = s.journey(...range);
      assert.equal(stats.priorMetrics.netReturnPct.toFixed(2), '0.42');
      assert.equal(stats.netReturnPct.toFixed(2), '-0.38');
      assert.equal(stats.correctedInRange, 1);
      assert.equal(
        directionChange(stats.priorMetrics.netReturnPct, stats.netReturnPct),
        'Gain → Loss',
      );
      assert.equal(
        s.healthWindow().filter((r) => r.flags.includes('corrected')).length,
        1,
      );
      feed.close();
    }
  } finally {
    globalThis.window = old;
  }
});
test('health slots are bounded, isolated and clear when backfilled', () => {
  const s = new Series(1000);
  const bar = (time) => ({ time, open: 5, close: 5, high: 5, low: 5 });
  s.load([bar(0), bar(60000)]);
  const slots = s.healthWindow();
  assert.equal(slots.length, 60);
  assert.deepEqual(slots[58], { time: 59000, flags: ['gap'] });
  s.update({ candle: bar(59000), revision: 1 });
  assert.deepEqual(s.healthWindow()[58].flags, ['outOfOrder']);
  s.healthWindow()[58].flags.push('gap');
  assert.deepEqual(s.healthWindow()[58].flags, ['outOfOrder']);
  s.load([]);
  assert.deepEqual(s.healthWindow(), []);
});
test('flat and same-direction corrections do not imply reversal', () => {
  assert.equal(directionChange(0, 1), 'Flat → Gain');
  assert.equal(directionChange(-3, -2), 'Direction unchanged');
});
