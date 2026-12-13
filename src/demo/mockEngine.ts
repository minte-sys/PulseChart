/**
 * MOCK ENGINE — SAMPLE DATA ONLY.
 *
 * Stand-in for the real PulseChart engine so the UI can be built and demoed
 * in parallel. It does NOT render a chart, connect to Twelve Data, or do real
 * scale math. Every number it emits is synthetic and labelled "SAMPLE" in the UI.
 *
 * mountDemo() uses it by default. Replace it with the real engine via
 *   mountDemo(root, { createEngine: createPulseChartAdapter })   or
 *   demo.attachEngine(realAdapter)
 */
import {
  createEmitter,
  type ConnectionInfo,
  type EngineEvent,
  type EngineFactory,
  type IntegrityReport,
  type JourneyStats,
  type OHLCView,
  type Timeframe,
} from './adapter';

const TF_MS: Record<Timeframe, number> = {
  '1s': 1000,
  '10s': 10000,
  '1m': 60_000,
  '5m': 300_000,
  '15m': 900_000,
  '1h': 3_600_000,
  '1D': 86_400_000,
};

const BASE_PRICE: Record<string, number> = {
  AAPL: 245.1,
  MSFT: 431.2,
  NVDA: 138.4,
  'BTC/USD': 97_250,
  'ETH/USD': 3_640,
  'EUR/USD': 1.0512,
};

interface Bar {
  t: number;
  o: number;
  h: number;
  l: number;
  c: number;
  v: number;
  flags: Set<NonNullable<OHLCView['flags']>[number]>;
}

/** Deterministic PRNG so the sample chart looks the same on every reload. */
function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

function hash(s: string) {
  let h = 2166136261;
  for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}

export const createMockEngine: EngineFactory = (container, opts) => {
  // ── private state (closure only — nothing on window or in the DOM) ──
  let symbol = opts.symbol;
  let tf = opts.timeframe;
  let bars: Bar[] = [];
  let journeyMode = false;
  let lens = false;
  let destroyed = false;
  let rand = rng(1);
  const VISIBLE = 120;

  const crosshair = createEmitter<OHLCView | null>();
  const range = createEmitter<JourneyStats | null>();
  const conn = createEmitter<ConnectionInfo>();
  const integrity = createEmitter<IntegrityReport>();
  const detached = createEmitter<boolean>();
  const events = createEmitter<EngineEvent>();

  let report: IntegrityReport = freshReport();
  const timers = new Set<number>();

  function freshReport(): IntegrityReport {
    return {
      missingIntervals: 0,
      delayedUpdates: 0,
      correctedCandles: 0,
      duplicatesDropped: 0,
      outOfOrderFixed: 0,
      coveragePct: 100,
      maxDelayMs: 0,
    };
  }

  function later(fn: () => void, ms: number) {
    const id = window.setTimeout(() => {
      timers.delete(id);
      if (!destroyed) fn();
    }, ms);
    timers.add(id);
  }

  function log(level: EngineEvent['level'], message: string) {
    events.emit({ at: Date.now(), level, message });
  }

  function generate() {
    rand = rng(hash(symbol + tf));
    const step = TF_MS[tf];
    const now = Math.floor(Date.now() / step) * step;
    let p = BASE_PRICE[symbol] ?? 100;
    const vol = p * 0.0025;
    bars = [];
    for (let i = 240; i >= 0; i--) {
      const o = p;
      const c = o + (rand() - 0.49) * vol * 2;
      const h = Math.max(o, c) + rand() * vol;
      const l = Math.min(o, c) - rand() * vol;
      bars.push({
        t: now - i * step,
        o,
        h,
        l,
        c,
        v: Math.round(1e4 + rand() * 9e4),
        flags: new Set(),
      });
      p = c;
    }
    report = freshReport();
  }

  function toView(i: number): OHLCView | null {
    const b = bars[i];
    if (!b) return null;
    const prev = bars[i - 1];
    return {
      time: b.t,
      open: b.o,
      high: b.h,
      low: b.l,
      close: b.c,
      volume: b.v,
      changePct: prev ? ((b.c - prev.c) / prev.c) * 100 : 0,
      isLive: i === bars.length - 1,
      flags: lens ? [...b.flags] : undefined,
    };
  }

  function emitIntegrity() {
    integrity.emit({ ...report });
  }

  // ── fake live feed: one tick per second ──
  let ticks = 0;
  let live = false;
  const feed = window.setInterval(() => {
    if (destroyed || !live || bars.length === 0) return;
    const last = bars[bars.length - 1]!;
    const vol = last.c * 0.0008;
    ticks++;
    if (ticks % 12 === 0) {
      // roll a new bar (mock cadence, not tied to the real timeframe)
      bars.push({
        t: last.t + TF_MS[tf],
        o: last.c,
        h: last.c,
        l: last.c,
        c: last.c,
        v: 0,
        flags: new Set(),
      });
      bars.shift();
    } else {
      last.c += (rand() - 0.5) * vol * 2;
      last.h = Math.max(last.h, last.c);
      last.l = Math.min(last.l, last.c);
      last.v += Math.round(rand() * 800);
    }
    if (!hovering) crosshair.emit(toView(bars.length - 1));
    conn.emit({ state: 'live', latencyMs: 40 + Math.round(rand() * 60) });
  }, 1000);

  function connect(reason = 'Connected') {
    live = false;
    conn.emit({ state: 'connecting' });
    later(() => {
      live = true;
      conn.emit({ state: 'live', latencyMs: 62 });
      log(
        'info',
        `${reason} · ${symbol} ${tf} · ${bars.length} sample bars loaded`,
      );
      crosshair.emit(toView(bars.length - 1));
      emitIntegrity();
    }, 700);
  }

  // ── placeholder visuals + pointer mapping (mock only) ──
  container.classList.add('is-mock');
  const placeholder = document.createElement('div');
  placeholder.className = 'mock-placeholder';
  placeholder.innerHTML =
    '<strong>Chart engine mounts here</strong><span>Mock adapter · sample data · no rendering</span>';
  const band = document.createElement('div');
  band.className = 'mock-band';
  band.hidden = true;
  container.append(placeholder, band);

  let hovering = false;
  let dragStart: number | null = null;

  const indexAt = (clientX: number) => {
    const r = container.getBoundingClientRect();
    const f = Math.min(1, Math.max(0, (clientX - r.left) / r.width));
    const first = bars.length - VISIBLE;
    return first + Math.round(f * (VISIBLE - 1));
  };

  function onMove(e: PointerEvent) {
    hovering = true;
    crosshair.emit(toView(indexAt(e.clientX)));
    if (journeyMode && dragStart !== null) paintBand(dragStart, e.clientX);
  }
  function onLeave() {
    hovering = false;
    crosshair.emit(toView(bars.length - 1));
  }
  function onDown(e: PointerEvent) {
    if (!journeyMode) {
      detached.emit(true); // pretend the user panned away from the live edge
      return;
    }
    container.setPointerCapture(e.pointerId);
    dragStart = e.clientX;
    paintBand(e.clientX, e.clientX);
  }
  function onUp(e: PointerEvent) {
    if (!journeyMode || dragStart === null) return;
    const a = indexAt(dragStart);
    const b = indexAt(e.clientX);
    dragStart = null;
    if (Math.abs(a - b) < 2) {
      band.hidden = true;
      range.emit(null);
      return;
    }
    range.emit(journey(Math.min(a, b), Math.max(a, b)));
  }
  function paintBand(x1: number, x2: number) {
    const r = container.getBoundingClientRect();
    band.hidden = false;
    band.style.left = `${Math.min(x1, x2) - r.left}px`;
    band.style.width = `${Math.abs(x2 - x1)}px`;
  }

  container.addEventListener('pointermove', onMove);
  container.addEventListener('pointerleave', onLeave);
  container.addEventListener('pointerdown', onDown);
  container.addEventListener('pointerup', onUp);

  /** SAMPLE stats — the real engine computes these. */
  function journey(i: number, j: number): JourneyStats {
    const slice = bars.slice(i, j + 1);
    let hi = slice[0]!,
      lo = slice[0]!,
      peak = slice[0]!.c,
      mdd = 0,
      changes = 0,
      dir = 0;
    slice.forEach((b, k) => {
      if (b.h > hi.h) hi = b;
      if (b.l < lo.l) lo = b;
      peak = Math.max(peak, b.c);
      mdd = Math.min(mdd, (b.c - peak) / peak);
      if (k > 0) {
        const d = Math.sign(b.c - slice[k - 1]!.c);
        if (d !== 0 && dir !== 0 && d !== dir) changes++;
        if (d !== 0) dir = d;
      }
    });
    const first = slice[0]!,
      last = slice[slice.length - 1]!;
    const missing = [...slice].filter((b) => b.flags.has('gap')).length;
    return {
      startTime: first.t,
      endTime: last.t,
      startPrice: first.c,
      endPrice: last.c,
      netReturnPct: ((last.c - first.c) / first.c) * 100,
      maxDrawdownPct: mdd * 100,
      high: hi.h,
      highTime: hi.t,
      low: lo.l,
      lowTime: lo.t,
      directionChanges: changes,
      elapsedMs: last.t - first.t,
      barsPresent: slice.length - missing,
      barsExpected: slice.length,
      coveragePct: ((slice.length - missing) / slice.length) * 100,
    };
  }

  function flagRecent(
    flag: Parameters<Bar['flags']['add']>[0],
    back = 1 + Math.floor(rand() * 30),
  ) {
    const b = bars[bars.length - 1 - back];
    b?.flags.add(flag);
  }

  generate();
  connect();

  return {
    setSymbol(s) {
      if (s === symbol) return;
      symbol = s;
      generate();
      range.emit(null);
      band.hidden = true;
      connect(`Subscribed`);
    },
    setTimeframe(next) {
      if (next === tf) return;
      tf = next;
      generate();
      range.emit(null);
      band.hidden = true;
      connect(`Timeframe ${next}`);
    },
    resetView() {
      detached.emit(false);
      log('info', 'View reset to default zoom');
    },
    jumpToLive() {
      detached.emit(false);
      crosshair.emit(toView(bars.length - 1));
    },
    setIntegrityLens(on) {
      lens = on;
      crosshair.emit(toView(bars.length - 1));
      emitIntegrity();
    },
    setJourneyMode(on) {
      journeyMode = on;
      container.classList.toggle('is-selecting', on);
      if (!on) {
        band.hidden = true;
        dragStart = null;
      }
    },
    clearJourney() {
      band.hidden = true;
      range.emit(null);
    },
    setTheme() {
      /* real engine re-reads CSS variables and repaints */
    },
    resize() {
      /* real engine resizes the canvas for devicePixelRatio */
    },
    simulate(kind) {
      const now = Date.now();
      switch (kind) {
        case 'duplicate':
          report.duplicatesDropped++;
          log(
            'fix',
            'Duplicate tick received (same timestamp + price) → dropped',
          );
          break;
        case 'outOfOrder':
          report.outOfOrderFixed++;
          report.correctedCandles++;
          flagRecent('corrected', 1);
          log(
            'fix',
            'Out-of-order tick (t−2) → merged into its bar, candle corrected',
          );
          break;
        case 'delay': {
          const d = 2500 + Math.round(rand() * 4000);
          report.delayedUpdates++;
          report.maxDelayMs = Math.max(report.maxDelayMs, d);
          flagRecent('delayed', 0);
          log(
            'warn',
            `Update arrived ${(d / 1000).toFixed(1)} s late → applied, marked delayed`,
          );
          break;
        }
        case 'gap': {
          const n = 2 + Math.floor(rand() * 4);
          report.missingIntervals += n;
          for (let k = 0; k < n; k++) flagRecent('gap', 5 + k);
          report.coveragePct = Math.max(
            0,
            100 - (report.missingIntervals / bars.length) * 100,
          );
          log(
            'warn',
            `${n} intervals missing → shown as gap, not interpolated`,
          );
          break;
        }
        case 'disconnect': {
          live = false;
          log('warn', 'Socket closed (code 1006) → reconnecting with backoff');
          conn.emit({ state: 'reconnecting', attempt: 1, retryInMs: 1000 });
          later(
            () =>
              conn.emit({ state: 'reconnecting', attempt: 2, retryInMs: 2000 }),
            1000,
          );
          later(() => {
            log(
              'fix',
              'Reconnected → backfilled 3 bars via REST, deduplicated overlap',
            );
            connect('Resubscribed');
          }, 3000);
          break;
        }
      }
      report.lastIssueAt = now;
      emitIntegrity();
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      window.clearInterval(feed);
      timers.forEach((id) => window.clearTimeout(id));
      timers.clear();
      container.removeEventListener('pointermove', onMove);
      container.removeEventListener('pointerleave', onLeave);
      container.removeEventListener('pointerdown', onDown);
      container.removeEventListener('pointerup', onUp);
      container.classList.remove('is-mock', 'is-selecting');
      placeholder.remove();
      band.remove();
      [crosshair, range, conn, integrity, detached, events].forEach((e) =>
        e.clear(),
      );
      bars = [];
    },

    onCrosshair: crosshair.on,
    onRangeSelect: range.on,
    onConnectionState: conn.on,
    onIntegrity: integrity.on,
    onViewDetached: detached.on,
    onEvent: events.on,
  };
};
