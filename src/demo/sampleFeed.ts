import type { Feed } from './createPulseChartAdapter';
import type { Candle } from '../core/types';

// Local snapshots for exercising the engine without credentials.
export const sampleFeed: Feed = (symbol, step, sink) => {
  const bases: Record<string, number> = {
    AAPL: 245,
    MSFT: 432,
    NVDA: 139,
    'BTC/USD': 97000,
    'ETH/USD': 3650,
    'EUR/USD': 1.05,
  };
  const base = bases[symbol] ?? 100;
  const phase = Array.from(symbol).reduce((n, c) => n + c.charCodeAt(0), 0);
  const price = (t: number) =>
    base *
    (1 +
      0.018 * Math.sin(t / step / 13 + phase) +
      0.005 * Math.sin((t / step) * 1.37 + phase));
  let offset = 0;
  const bucket = () => Math.floor(Date.now() / step) * step + offset;
  function candle(t: number): Candle {
    const open = price(t - step),
      close = price(t);
    return {
      time: t,
      open,
      close,
      high: Math.max(open, close) + base * 0.001,
      low: Math.min(open, close) - base * 0.001,
    };
  }
  let bar = candle(bucket()),
    rev = 1,
    paused = false,
    retry = 0;
  const history = Array.from({ length: 500 }, (_, i) =>
    candle(bar.time + (i - 499) * step),
  );
  sink.history(history);
  sink.status({ state: 'live' });
  sink.log('Local sample stream · ' + symbol);
  function tick() {
    if (paused) return;
    if (bucket() > bar.time) bar = candle(bucket());
    const close = price(bar.time) + base * 0.002 * Math.sin(Date.now() / 4700);
    bar = {
      ...bar,
      close,
      high: Math.max(bar.high, close),
      low: Math.min(bar.low, close),
    };
    sink.update({ candle: bar, revision: ++rev });
  }
  const timer = window.setInterval(tick, 1000);
  return {
    close() {
      clearInterval(timer);
      clearTimeout(retry);
    },
    simulate(kind) {
      if (paused) return;
      sink.log('Sample fault · ' + kind);
      switch (kind) {
        case 'reversal': {
          // Append a labelled synthetic run. The final selected bar is revised after the next opens.
          const entry = bar.close;
          const start = bar.time + step;
          let prev = entry;
          function sample(time: number, open: number, close: number) {
            return {
              time,
              open,
              close,
              high: Math.max(open, close) + base * 0.0004,
              low: Math.min(open, close) - base * 0.0004,
            };
          }
          for (const [i, pct] of [
            0, 0.12, 0.28, 0.17, 0.35, 0.53, 0.46, 0.42, 0.1,
          ].entries()) {
            const close = entry * (1 + pct / 100);
            bar = sample(start + i * step, prev, close);
            sink.update({ candle: bar, revision: ++rev });
            prev = close;
          }
          offset = bar.time - Math.floor(Date.now() / step) * step;
          const end = start + 7 * step;
          const corrected = sample(end, entry * 1.0046, entry * 0.9962);
          sink.update({ candle: corrected, revision: ++rev });
          sink.log('Synthetic reversal · 9 sample intervals added');
          return [start, end];
        }
        case 'duplicate':
          tick();
          sink.update({ candle: bar, revision: rev });
          break;
        case 'outOfOrder': {
          const older = candle(bar.time - 3 * step);
          // Make the historical correction visible in close-based Journey metrics.
          older.close -= base * 0.008;
          older.low = Math.min(older.low, older.close);
          older.high += base * 0.003;
          sink.update({ candle: older, revision: ++rev });
          break;
        }
        case 'delay':
          sink.update({
            candle: bar,
            revision: ++rev,
            sentAt: Date.now() - 5500,
          });
          break;
        case 'gap':
          // Skip two sample buckets and advance the demo clock.
          offset += 3 * step;
          bar = candle(bucket());
          tick();
          break;
        case 'disconnect':
          paused = true;
          sink.status({ state: 'reconnecting', attempt: 1, retryInMs: 2500 });
          retry = window.setTimeout(() => {
            paused = false;
            tick();
            sink.status({ state: 'live' });
            sink.log('Sample stream resumed');
          }, 2500);
          break;
      }
    },
  };
};
