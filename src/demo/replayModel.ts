import { Series, type Update } from '../pulse/series.ts';
import type { Candle } from '../core/types';
import type { Feed } from './createPulseChartAdapter';
type Entry = { at: number; data: Update | string };
export type Tape = {
  name: string;
  step: number;
  seed: Candle[];
  entries: Entry[];
};

// Each connection gets its own tape. Capture normalized snapshots, never socket credentials.
export function record(source: Feed) {
  let tape: Tape;
  const feed: Feed = (symbol, step, sink) => {
    const t = (tape = {
      name: symbol,
      step,
      seed: [] as Candle[],
      entries: [] as Entry[],
    });
    function append(data: Update | string) {
      t.entries.push({ at: performance.now(), data });
      // After eviction compare only events inside the window, without obsolete history.
      if (t.entries.length > 120) {
        t.entries.shift();
        t.seed = [];
      }
    }
    return source(symbol, step, {
      ...sink,
      history(rows) {
        sink.history(rows);
        t.seed = rows.slice(-24).map((c) => ({ ...c }));
        t.entries = [];
      },
      update(u) {
        sink.update(u);
        append({ ...u, candle: { ...u.candle } });
      },
      status(info) {
        sink.status(info);
        append(info.state);
      },
    });
  };
  return { feed, snapshot: () => structuredClone(tape) };
}

// Same reducer as the chart. The alternative keeps the last arrival per timestamp.
export function compare(t: Tape, n: number) {
  const series = new Series(t.step);
  series.load(t.seed);
  const naive = new Map(t.seed.map((c) => [c.time, c.close]));
  let message = 'Ready',
    stale = 0;
  for (const { data } of t.entries.slice(0, n)) {
    if (typeof data === 'string') {
      message = 'Connection · ' + data;
      continue;
    }
    naive.set(data.candle.time, data.candle.close);
    message = series.update(data);
    if (message === 'Stale revision dropped') stale++;
  }
  const changed = series.rows.filter((c) => naive.get(c.time) !== c.close);
  return {
    rows: series.rows,
    naive,
    message,
    stale,
    changed,
    report: series.summary(),
  };
}

// Deliberately deliver revision 1 after revision 2, then repeat revision 2.
export function example(): Tape {
  const step = 60000;
  const bar = (i: number, close: number) => ({
    time: i * step,
    open: 100,
    low: Math.min(100, close),
    high: Math.max(100, close),
    close,
  });
  const events = [
    [5, 102, 1],
    [6, 104, 2],
    [7, 103, 1],
    [6, 96, 1],
    [7, 103, 1],
    [9, 105, 1],
    [10, 104, 1],
    [8, 104, 1],
    [12, 106, 1],
  ];
  return {
    name: 'Synthetic fault example',
    step,
    seed: [100, 101, 99, 101, 100].map((v, i) => bar(i, v)),
    entries: events.map(([i, c, revision], k) => ({
      at: k * 4500,
      data: { candle: bar(i, c), revision },
    })),
  };
}
