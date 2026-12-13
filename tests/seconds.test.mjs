import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMarketFeed } from '../src/demo/marketFeed.ts';
function harness(t) {
  const sockets = [],
    updates = [],
    history = [],
    sources = [];
  const old = globalThis.WebSocket,
    win = globalThis.window;
  let retry;
  globalThis.window = {
    setTimeout(fn) {
      retry = fn;
      return 0;
    },
  };
  globalThis.WebSocket = class {
    constructor() {
      sockets.push(this);
    }
    close() {
      this.onclose();
    }
    tick(time, price) {
      this.onmessage({ data: JSON.stringify({ time, price }) });
    }
  };
  const feed = createMarketFeed();
  function select(step, symbol = 'BTC/USD') {
    sources.at(-1)?.close();
    sources.push(
      feed(symbol, step, {
        history: (h) => history.push(h),
        update: (u) => updates.push(u.candle),
        status() {},
        log() {},
      }),
    );
    return sockets.at(-1);
  }
  t.after(() => {
    sources.at(-1)?.close();
    globalThis.WebSocket = old;
    globalThis.window = win;
  });
  return { select, sockets, updates, history, retry: () => retry() };
}
test('1s begins empty, skips missing slots, and accepts a late first bar', (t) => {
  const h = harness(t),
    ws = h.select(1000);
  assert.deepEqual(h.history, [[]]);
  ws.tick(12300, 10);
  ws.tick(12300, 10);
  ws.tick(14000, 20);
  ws.tick(11000, 9);
  assert.deepEqual(
    h.updates.map((c) => c.time),
    [12000, 14000, 11000],
  );
});
test('10s rebuckets session prices by event time and isolates symbols', (t) => {
  const h = harness(t),
    ws = h.select(1000);
  ws.tick(19000, 21);
  ws.tick(10000, 9);
  ws.tick(15000, 25);
  const next = h.select(10000);
  assert.deepEqual(h.history.at(-1), [
    { time: 10000, open: 9, high: 25, low: 9, close: 21 },
  ]);
  next.tick(20000, 29);
  assert.equal(h.updates.at(-1).time, 20000);
  h.select(10000, 'ETH/USD');
  assert.deepEqual(h.history.at(-1), []);
});
test('seconds reconnect without clearing earlier bars or replaying a duplicate', (t) => {
  const h = harness(t),
    ws = h.select(10000);
  ws.tick(11000, 4);
  ws.close();
  h.retry();
  h.sockets[1].tick(11000, 4);
  h.sockets[1].tick(18000, 5);
  assert.equal(h.history.length, 1);
  assert.equal(h.updates.length, 2);
  assert.equal(h.updates.at(-1).open, 4);
});
