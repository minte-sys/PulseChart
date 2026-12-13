import test from 'node:test';
import assert from 'node:assert/strict';
import { compare, example, record } from '../src/demo/replayModel.ts';
test('stale arrival changes only the naive close and identical duplicate adds no divergence', () => {
  const t = example(),
    result = compare(t, 9);
  assert.equal(compare(t, 3).changed.length, 0);
  assert.deepEqual(
    result.changed.map((c) => c.close),
    [104],
  );
  assert.equal(result.naive.get(360000), 96);
  assert.equal(result.stale, 1);
  assert.equal(result.report.duplicatesDropped, 1);
  assert.equal(compare(t, 8).report.missingIntervals, 0);
  assert.equal(result.report.missingIntervals, 1);
});
test('bounded capture freezes playback and isolates new subscriptions', () => {
  let s;
  const r = record((_, __, sink) => {
    s = sink;
    return { close() {} };
  });
  const sink = { status() {}, history() {}, log() {}, update() {} };
  r.feed('A', 60000, sink);
  s.history(example().seed);
  const u = example().entries[0].data;
  for (let i = 0; i < 125; i++) s.update(u);
  u.candle.close = 45;
  const copy = r.snapshot();
  assert.equal(copy.entries.length, 120);
  assert.equal(copy.entries[0].data.candle.close, 102);
  const old = s;
  r.feed('B', 60000, sink);
  old.status({ state: 'live' });
  assert.equal(r.snapshot().entries.length, 0);
  assert.equal(copy.entries.length, 120);
});
