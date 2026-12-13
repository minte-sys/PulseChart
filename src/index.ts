import { init as mount } from './pulse/chart';
import type { Theme } from './core/events';
import type { Candle } from './core/types';
export type { ChartType, Candle, Viewport, PriceRange } from './core/types';
export type { Update } from './pulse/series';
export type {
  JourneyStats,
  IntegrityReport,
  OHLCView,
  Theme,
} from './core/events';
export { Timeframe } from './core/types';
export interface Options {
  intervalMs?: number;
  theme?: Theme;
  autoResize?: boolean;
}
export function init(host: HTMLElement, options: Options = {}) {
  const chart = mount(
    host,
    options.intervalMs ?? 60000,
    options.theme ?? 'dark',
  );
  const observer =
    options.autoResize === false ? null : new ResizeObserver(chart.resize);
  observer?.observe(host);
  return {
    ...chart,
    setSeries: (candles: readonly Candle[], intervalMs?: number) =>
      chart.setHistory(candles, intervalMs),
    destroy() {
      observer?.disconnect();
      chart.destroy();
    },
  };
}
