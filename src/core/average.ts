import type { Candle } from './types';
export type AverageMode = 'off' | 'SMA' | 'EMA';

// Seed EMA with a complete SMA. Restart after holes rather than inventing closes.
export function movingAverage(
  rows: readonly Candle[],
  step: number,
  mode: AverageMode,
  period = 20,
) {
  if (!Number.isInteger(period) || period < 1)
    throw new RangeError('Invalid period');
  if (mode === 'off') return [];
  let sum = 0,
    run = 0,
    value = 0;
  return rows.map((c, i) => {
    if (i && c.time - rows[i - 1].time !== step) {
      run = 0;
      sum = 0;
    }
    run++;
    sum += c.close;
    if (run > period) sum -= rows[i - period].close;
    if (run < period) return NaN;
    value =
      run === period || mode === 'SMA'
        ? sum / period
        : value + ((c.close - value) * 2) / (period + 1);
    return value;
  });
}
