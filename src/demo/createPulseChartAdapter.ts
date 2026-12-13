import { init } from '../pulse/chart';
import type { Update } from '../pulse/series';
import type { Candle } from '../core/types';
import {
  createEmitter,
  type ChartEngineAdapter,
  type EngineOptions,
  type ConnectionInfo,
  type EngineEvent,
  type SimulationKind,
  type Timeframe,
} from './adapter';
import { sampleFeed } from './sampleFeed';

const steps: Record<Timeframe, number> = {
  '1s': 1000,
  '10s': 10000,
  '1m': 60000,
  '5m': 300000,
  '15m': 900000,
  '1h': 3600000,
  '1D': 86400000,
};
export interface FeedSink {
  history(rows: readonly Candle[]): void;
  update(u: Update): void;
  status(info: ConnectionInfo): void;
  log(message: string): void;
}
export type Feed = (
  symbol: string,
  interval: number,
  sink: FeedSink,
) => {
  close(): void;
  simulate?(kind: SimulationKind): void | [number, number];
};

export function createPulseChartAdapter(
  host: HTMLElement,
  options: EngineOptions,
  feed: Feed = sampleFeed,
): ChartEngineAdapter {
  let { symbol, timeframe } = options;
  const chart = init(host, steps[timeframe], options.theme);
  const connections = createEmitter<ConnectionInfo>(),
    events = createEmitter<EngineEvent>();
  let source: ReturnType<Feed> | undefined,
    generation = 0,
    dead = false;
  function log(message: string, level: EngineEvent['level'] = 'info') {
    events.emit({ at: Date.now(), message, level });
  }
  function connect() {
    if (dead) return;
    const version = ++generation,
      step = steps[timeframe];
    const current = () => !dead && version === generation;
    source?.close();
    chart.setHistory([], step);
    connections.emit({ state: 'connecting' });
    source = feed(symbol, step, {
      history(rows) {
        if (current()) chart.setHistory(rows, step);
      },
      update(u) {
        if (!current()) return;
        const result = chart.pushUpdate(u);
        if (result !== 'Update applied') log(result, 'fix');
      },
      status(info) {
        if (current()) connections.emit(info);
      },
      log(message) {
        if (current()) log(message);
      },
    });
  }
  // Demo.attachEngine subscribes synchronously before we deliver initial events.
  queueMicrotask(() => {
    if (!generation) connect();
  });
  return {
    setSymbol(next) {
      if (next !== symbol) {
        symbol = next;
        connect();
      }
    },
    setTimeframe(next) {
      if (next !== timeframe) {
        timeframe = next;
        connect();
      }
    },
    setChartType: chart.setChartType,
    setAverage: chart.setAverage,
    setTheme: chart.setTheme,
    getHealthWindow: chart.getHealthWindow,
    focusTime: chart.focusTime,
    previewCorrection: chart.previewCorrection,
    getMetrics: chart.getMetrics,
    resetView: chart.resetView,
    jumpToLive: chart.jumpToLive,
    setIntegrityLens: chart.setIntegrityLens,
    setJourneyMode: chart.setJourneyMode,
    clearJourney: chart.clearJourney,
    resize: chart.resize,
    simulate(kind) {
      if (source?.simulate) {
        const range = source.simulate(kind);
        if (range) {
          chart.resetView();
          chart.selectRange(...range);
        }
      } else log('Fault injection requires the sample feed', 'warn');
    },
    onCrosshair: chart.onCrosshair,
    onRangeSelect: chart.onRangeSelect,
    onConnectionState: connections.on,
    onIntegrity: chart.onIntegrity,
    onViewDetached: chart.onViewDetached,
    onEvent: events.on,
    destroy() {
      if (dead) return;
      dead = true;
      generation++;
      source?.close();
      source = undefined;
      chart.destroy();
      connections.clear();
      events.clear();
    },
  };
}
