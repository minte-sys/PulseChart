import type { Feed } from './createPulseChartAdapter';
import type { Candle } from '../core/types';
type Tick = { time: number; price: number };

export const marketFeed: Feed = (symbol, step, sink) => {
  let dead = false,
    retry = 0,
    attempt = 0,
    revision = 0,
    phase = 0;
  let socket: WebSocket | undefined;
  const rows = new Map<number, Candle>(),
    lastTick = new Map<number, number>(),
    firstTick = new Map<number, number>();
  const recent = new Set<string>();
  function apply(tick: Tick) {
    const { price, time } = tick;
    // The provider does not give us a unique trade ID. Only dedupe identical price observations.
    const id = time + '/' + price;
    if (recent.has(id)) return;
    recent.add(id);
    if (recent.size > 2048) recent.delete(recent.values().next().value!);
    const t = Math.floor((time - phase) / step) * step + phase;
    const old = rows.get(t);
    if (!old && rows.size && t < rows.keys().next().value!) return;
    const c = old
      ? { ...old }
      : { time: t, open: price, high: price, low: price, close: price };
    if (!old || time < (firstTick.get(t) ?? -Infinity)) {
      firstTick.set(t, time);
      c.open = price;
    }
    // A completed REST candle already owns its closing observation.
    const historicalClose =
      old && !firstTick.has(t) && !lastTick.has(t) && t + step <= Date.now();
    if (!historicalClose && time >= (lastTick.get(t) ?? 0)) {
      lastTick.set(t, time);
      c.close = price;
    }
    c.high = Math.max(c.high, price);
    c.low = Math.min(c.low, price);
    rows.set(t, c);
    if (rows.size > 2500) {
      const first = Math.min(...rows.keys());
      rows.delete(first);
      lastTick.delete(first);
      firstTick.delete(first);
    }
    sink.update({ candle: c, revision: ++revision, sentAt: time });
  }
  function connect() {
    if (dead) return;
    const params = new URLSearchParams({ symbol, step: String(step) });
    const hosted = typeof document !== 'undefined' && document.querySelector('meta[name="pulse-market"]');
    const endpoint = hosted
      ? (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/market?'
      : 'ws://127.0.0.1:8787/?';
    const ws = new WebSocket(endpoint + params);
    socket = ws;
    let loaded = false,
      streaming = false,
      blocked = false;
    const pending: Tick[] = [];
    function fail(message: string) {
      blocked = true;
      sink.log(message);
      sink.status({ state: 'offline' });
      ws.close();
    }
    function ingest(tick: Tick) {
      apply(tick);
      if (!streaming) {
        attempt = 0;
        streaming = true;
        sink.status({ state: 'live' });
        sink.log('Receiving Twelve Data prices · ' + symbol);
      }
    }
    ws.onmessage = (e) => {
      if (dead || blocked || socket !== ws) return;
      try {
        const msg = JSON.parse(e.data);
        if (msg.error) return fail(msg.error);
        if (msg.rows) {
          const history = msg.rows as Candle[];
          const offset = history[0].time % step;
          if (history.some((c) => c.time % step !== offset))
            return fail('Irregular provider boundaries. Select 1m.');
          phase = offset;
          if (!rows.size) {
            sink.history(history);
            for (const c of history) rows.set(c.time, c);
          } else {
            // Preserve the viewport on reconnect. Backfill closed bars and merge the forming one.
            for (const c of history) {
              const prev = rows.get(c.time);
              if (prev && c.time + step > Date.now()) {
                c.open = prev.open;
                c.high = Math.max(c.high, prev.high);
                c.low = Math.min(c.low, prev.low);
              }
              if (
                prev &&
                prev.open === c.open &&
                prev.close === c.close &&
                prev.high === c.high &&
                prev.low === c.low
              )
                continue;
              if (c.time + step <= Date.now()) {
                firstTick.delete(c.time);
                lastTick.delete(c.time);
              }
              rows.set(c.time, c);
              sink.update({ candle: c, revision: ++revision });
            }
          }
          while (rows.size > 2500) {
            const oldest = Math.min(...rows.keys());
            rows.delete(oldest);
            firstTick.delete(oldest);
            lastTick.delete(oldest);
          }
          loaded = true;
          sink.log('History loaded · waiting for a price event');
          for (const tick of pending) ingest(tick);
          pending.length = 0;
        } else if (loaded) ingest(msg);
        else if (pending.length < 2048) pending.push(msg);
      } catch {
        fail('Unable to process market data. Check symbol and interval.');
      }
    };
    ws.onclose = () => {
      if (dead || blocked || socket !== ws) return;
      const delay = Math.min(30000, 1500 * 2 ** Math.min(5, attempt++));
      sink.status({ state: 'reconnecting', attempt, retryInMs: delay });
      sink.log(
        'Connection lost. Retrying in ' +
          delay / 1000 +
          's.',
      );
      retry = window.setTimeout(connect, delay);
    };
  }
  connect();
  return {
    close() {
      dead = true;
      clearTimeout(retry);
      socket?.close();
      rows.clear();
      recent.clear();
      firstTick.clear();
      lastTick.clear();
    },
  };
};
