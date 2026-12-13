import { $ } from './dom';
import type { OHLCView } from '../adapter';
export function createOhlcStrip(root: HTMLElement) {
  const el = $(root, 'ohlc');
  let symbol = '',
    sample = true,
    bar: OHLCView | null = null;
  function draw() {
    const digits = symbol === 'EUR/USD' ? 5 : 2;
    const details = bar
      ? [
          'O ' + bar.open.toFixed(digits),
          'H ' + bar.high.toFixed(digits),
          'L ' + bar.low.toFixed(digits),
          'C ' + bar.close.toFixed(digits),
          new Date(bar.time).toISOString().slice(0, 16).replace('T', ' ') +
            ' UTC',
          ...(bar.flags ?? []),
        ]
      : ['—'];
    el.textContent = [sample ? 'Sample data' : '', symbol, ...details]
      .filter(Boolean)
      .join('   ·   ');
  }
  return {
    setSymbol(s: string) {
      symbol = s;
      draw();
    },
    setSample(v: boolean) {
      sample = v;
      draw();
    },
    update(b: OHLCView | null) {
      bar = b;
      draw();
    },
  };
}
