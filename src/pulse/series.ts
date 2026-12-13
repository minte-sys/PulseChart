import type { Candle } from '../core/types';
import type { BarFlag, IntegrityReport, JourneyStats } from '../core/events';

export type Update = {
  candle: Candle;
  revision: number;
  receivedAt?: number;
  sentAt?: number;
};
export function lowerBound(rows: readonly Candle[], time: number) {
  let lo = 0,
    hi = rows.length;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (rows[mid].time < time) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}
function valid(c: Candle, interval: number) {
  return (
    Number.isSafeInteger(c.time) &&
    interval > 0 &&
    Math.abs(c.time) < 8.64e15 &&
    [c.open, c.high, c.low, c.close].every(Number.isFinite) &&
    c.low <= Math.min(c.open, c.close) &&
    c.high >= Math.max(c.open, c.close) &&
    (c.volume === undefined || (Number.isFinite(c.volume) && c.volume >= 0))
  );
}
export class Series {
  rows: Candle[] = [];
  flags = new Map<number, Set<BarFlag>>();
  private revisions = new Map<number, number>();
  private corrected = new Set<number>();
  private missing = 0;
  private report: IntegrityReport = {
    missingIntervals: 0,
    delayedUpdates: 0,
    correctedCandles: 0,
    duplicatesDropped: 0,
    outOfOrderFixed: 0,
    coveragePct: 100,
    maxDelayMs: 0,
  };
  interval: number;
  constructor(interval: number) {
    if (
      !Number.isSafeInteger(interval) ||
      interval <= 0 ||
      interval > 31536000000
    )
      throw new RangeError('Invalid interval in milliseconds');
    this.interval = interval;
  }
  load(history: readonly Candle[]) {
    const unique = new Map<number, Candle>();
    for (const c of history) {
      if (
        (c.time - history[0].time) % this.interval !== 0 ||
        !valid(c, this.interval)
      )
        throw new Error('Invalid or misaligned OHLC history');
      unique.set(c.time, { ...c });
    }
    this.revisions.clear();
    this.corrected.clear();
    this.flags.clear();
    this.report = {
      missingIntervals: 0,
      delayedUpdates: 0,
      correctedCandles: 0,
      duplicatesDropped: 0,
      outOfOrderFixed: 0,
      coveragePct: 100,
      maxDelayMs: 0,
    };
    this.rows = [...unique.values()]
      .sort((a, b) => a.time - b.time)
      .slice(-20000);
    this.missing = this.rows.length
      ? Math.round(
          (this.rows[this.rows.length - 1].time - this.rows[0].time) /
            this.interval,
        ) +
        1 -
        this.rows.length
      : 0;
  }
  summary() {
    const count = this.rows.length;
    return {
      ...this.report,
      correction: this.report.correction
        ? structuredClone(this.report.correction)
        : undefined,
      missingIntervals: this.missing,
      correctedCandles: this.corrected.size,
      coveragePct: count ? (100 * count) / (count + this.missing) : 0,
    };
  }
  update(u: Update) {
    const c = u.candle,
      t = c.time,
      r = this.report,
      rows = this.rows;
    if (
      (rows.length > 0 && (t - rows[0].time) % this.interval !== 0) ||
      !valid(c, this.interval) ||
      !Number.isSafeInteger(u.revision) ||
      u.revision < 1
    )
      throw new Error('Invalid candle or revision');
    if (rows.length >= 20000 && t < rows[0].time)
      return 'Outside retention window';
    const i = lowerBound(rows, t),
      exists = rows[i]?.time === t;
    const flags = this.flags.get(t) ?? new Set<BarFlag>();
    const flag = (f: BarFlag) => {
      flags.add(f);
      this.flags.set(t, flags);
      r.lastIssueAt = u.receivedAt ?? Date.now();
    };
    const previous = this.revisions.get(t) ?? 0;
    if (u.revision === previous) {
      flag('duplicate');
      r.duplicatesDropped++;
      return 'Duplicate dropped';
    }
    if (u.revision < previous) {
      flag('outOfOrder');
      r.outOfOrderFixed++;
      return 'Stale revision dropped';
    }
    const late = rows.length > 0 && t < rows[rows.length - 1].time;
    if (late) {
      flag('outOfOrder');
      r.outOfOrderFixed++;
      if (
        exists &&
        (rows[i].open !== c.open ||
          rows[i].high !== c.high ||
          rows[i].low !== c.low ||
          rows[i].close !== c.close)
      ) {
        const snapshot = (bar: Candle) => [
          bar.open,
          bar.high,
          bar.low,
          bar.close,
        ];
        r.correction = {
          time: t,
          before: snapshot(rows[i]),
          after: snapshot(c),
        };
        flag('corrected');
        this.corrected.add(t);
      }
    }
    const delay =
      u.sentAt === undefined
        ? 0
        : Math.max(0, (u.receivedAt ?? Date.now()) - u.sentAt);
    r.maxDelayMs = Math.max(r.maxDelayMs, delay);
    if (delay > 2000) {
      r.delayedUpdates++;
      flag('delayed');
    }
    this.revisions.set(t, u.revision);
    if (exists) rows[i] = { ...c };
    else {
      if (rows.length) {
        if (i === rows.length)
          this.missing += (t - rows[i - 1].time) / this.interval - 1;
        else if (i === 0)
          this.missing += (rows[0].time - t) / this.interval - 1;
        else this.missing--;
      }
      rows.splice(i, 0, { ...c });
      if (rows.length > 20000) {
        const old = rows.shift()!.time;
        this.missing -= (rows[0].time - old) / this.interval - 1;
        if (r.correction?.time === old) delete r.correction;
        this.flags.delete(old);
        this.revisions.delete(old);
        this.corrected.delete(old);
      }
    }
    return late
      ? 'Earlier interval reconciled'
      : delay > 2000
        ? 'Delayed update applied'
        : 'Update applied';
  }
  // A bounded clock window. A missing slot has no price associated with it.
  healthWindow(): import('../core/events').HealthSlot[] {
    const end = this.rows.at(-1)?.time;
    if (end === undefined) return [];
    const start = Math.max(this.rows[0].time, end - 59 * this.interval);
    let i = lowerBound(this.rows, start);
    const result: import('../core/events').HealthSlot[] = [];
    for (let time = start; time <= end; time += this.interval) {
      const present = this.rows[i]?.time === time;
      if (present) i++;
      result.push({
        time,
        flags: present ? Array.from(this.flags.get(time) ?? []) : ['gap'],
      });
    }
    return result;
  }
  journey(a: number, b: number): JourneyStats | null {
    const rows = this.rows.slice(
      lowerBound(this.rows, Math.min(a, b)),
      lowerBound(this.rows, Math.max(a, b) + 1),
    );
    if (!rows.length) return null;
    const correction = this.report.correction;
    let correctedInRange = 0;
    let priorMetrics: JourneyStats['priorMetrics'];
    // Hold all other observations fixed and undo just the last historical revision.
    if (
      correction &&
      correction.time >= rows[0].time &&
      correction.time <= rows[rows.length - 1].time
    ) {
      const priorClose = (c: Candle) =>
        c.time === correction.time ? correction.before[3] : c.close;
      const entry = priorClose(rows[0]);
      if (entry > 0) {
        let priorPeak = entry,
          worst = 0;
        for (const bar of rows) {
          const price = priorClose(bar);
          priorPeak = Math.max(price, priorPeak);
          worst = Math.min(worst, 100 * (price / priorPeak - 1));
        }
        priorMetrics = {
          time: correction.time,
          netReturnPct: 100 * (priorClose(rows[rows.length - 1]) / entry - 1),
          maxDrawdownPct: worst,
        };
      }
    }
    const first = rows[0],
      last = rows[rows.length - 1];
    let high = first,
      low = first,
      peak = first.close,
      previous = first.close,
      dir = 0,
      changes = 0,
      dd = 0;
    let peakTime = first.time;
    let decline: Partial<JourneyStats> = {};
    if (first.close <= 0) return null;
    // Close-to-close drawdown avoids assuming an intrabar high/low order.
    for (const c of rows) {
      if (this.corrected.has(c.time)) correctedInRange++;
      if (c.high > high.high) high = c;
      if (c.low < low.low) low = c;
      if (c.close > peak) {
        peak = c.close;
        peakTime = c.time;
      }
      const fall = 100 * (c.close / peak - 1);
      if (fall < dd) {
        dd = fall;
        decline = {
          peakTime,
          peakPrice: peak,
          troughTime: c.time,
          troughPrice: c.close,
        };
      }
      const next = Math.sign(c.close - previous);
      if (next && dir && next !== dir) changes++;
      if (next) dir = next;
      previous = c.close;
    }
    const elapsedMs = last.time - first.time,
      barsExpected = 1 + Math.round(Math.abs(b - a) / this.interval);
    return {
      startTime: first.time,
      endTime: last.time,
      startPrice: first.close,
      endPrice: last.close,
      netReturnPct: 100 * (last.close / first.close - 1),
      ...decline,
      maxDrawdownPct: dd,
      high: high.high,
      highTime: high.time,
      low: low.low,
      lowTime: low.time,
      directionChanges: changes,
      elapsedMs,
      barsPresent: rows.length,
      correctedInRange,
      priorMetrics,
      barsExpected,
      coveragePct: (100 * rows.length) / barsExpected,
    };
  }
}
