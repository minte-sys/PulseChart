import { test } from 'node:test';
import assert from 'node:assert/strict';
import { marketFeed } from '../src/demo/marketFeed.ts';

function setup(t) {
  const sockets = [],
    updates = [],
    states = [],
    histories = [];
  const oldWindow = globalThis.window,
    oldSocket = globalThis.WebSocket;
  let retry;
  globalThis.window = {
    setTimeout(fn) {
      retry = fn;
      return 1;
    },
  };
  globalThis.WebSocket = class {
    constructor() {
      sockets.push(this);
    }
    message(data) {
      this.onmessage({ data: JSON.stringify(data) });
    }
    close() {
      this.onclose();
    }
  };
  const feed = marketFeed('BTC/USD', 60000, {
    history: (rows) => histories.push(rows),
    update: (u) => updates.push(u.candle),
    status: (s) => states.push(s.state),
    log: () => {},
  });
  t.after(() => {
    feed.close();
    globalThis.WebSocket = oldSocket;
    globalThis.window = oldWindow;
  });
  return {
    sockets,
    updates,
    states,
    histories,
    reconnect: () => retry(),
    feed,
  };
}
const row = { time: 60000, open: 9, high: 12, low: 8, close: 10 };
test('buffer before history, suppress repeats and preserve event-time close', (t) => {
  const {
    sockets: [ws],
    updates,
  } = setup(t);
  ws.message({ time: 130000, price: 15 });
  assert.equal(updates.length, 0);
  ws.message({ rows: [row] });
  ws.message({ time: 130000, price: 15 });
  ws.message({ time: 125000, price: 12 });
  assert.equal(updates.length, 2);
  assert.deepEqual(updates[1], {
    time: 120000,
    open: 12,
    low: 12,
    high: 15,
    close: 15,
  });
});
test('reconnect reconciles snapshots and rejects old socket callbacks', (t) => {
  const { sockets, updates, states, histories, reconnect, feed } = setup(t);
  sockets[0].message({ rows: [row] });
  sockets[0].close();
  assert.equal(states.at(-1), 'reconnecting');
  reconnect();
  sockets[0].message({ time: 90000, price: 120 });
  sockets[1].message({ rows: [{ ...row, high: 14 }] });
  assert.equal(histories.length, 1);
  assert.deepEqual(updates, [{ ...row, high: 14 }]);
  feed.close();
  sockets[1].message({ time: 121000, price: 14 });
  assert.equal(updates.length, 1);
});
test('provider error stays offline without retrying a rejected subscription', (t) => {
  const { sockets, states } = setup(t);
  sockets[0].message({ error: 'Subscription rejected' });
  assert.deepEqual(states, ['offline']);
});
