export * from '../core/events';
import type {
  Theme,
  Timeframe,
  SimulationKind,
  OHLCView,
  JourneyStats,
  ConnectionInfo,
  IntegrityReport,
  EngineEvent,
  Unsubscribe,
} from '../core/events';
export interface ChartEngineAdapter {
  // ── commands ────────────────────────────────────────────────
  setChartType?(mode: import('../core/types').ChartType): void;
  setAverage?(mode: 'off' | 'SMA' | 'EMA'): void;
  setSymbol(symbol: string): void;
  setTimeframe(tf: Timeframe): void;
  getHealthWindow?(): import('../core/events').HealthSlot[];
  focusTime?(time: number): void;
  previewCorrection?(enabled: boolean): void;
  getMetrics?(): {
    frames: number;
    paintMs: number;
    visibleBars: number;
    storedBars: number;
  };
  resetView(): void;
  jumpToLive(): void;
  setIntegrityLens(enabled: boolean): void;
  /** While enabled, a drag on the chart selects a range instead of panning. */
  setJourneyMode(enabled: boolean): void;
  clearJourney(): void;
  setTheme(theme: Theme): void;
  resize(): void;
  simulate(kind: SimulationKind): void;
  /** Releases sockets, timers, listeners and the canvas. Must be idempotent. */
  destroy(): void;

  // ── events (each returns an unsubscribe fn) ─────────────────
  /** Hovered bar, or the latest bar when the pointer leaves (null = no data). */
  onCrosshair(cb: (bar: OHLCView | null) => void): Unsubscribe;
  onRangeSelect(cb: (stats: JourneyStats | null) => void): Unsubscribe;
  onConnectionState(cb: (info: ConnectionInfo) => void): Unsubscribe;
  onIntegrity(cb: (report: IntegrityReport) => void): Unsubscribe;
  /** Fires when the user has panned away from the live edge (true) or returned (false). */
  onViewDetached(cb: (detached: boolean) => void): Unsubscribe;
  onEvent(cb: (e: EngineEvent) => void): Unsubscribe;
}

export interface EngineOptions {
  symbol: string;
  timeframe: Timeframe;
  theme: Theme;
}

export type EngineFactory = (
  container: HTMLElement,
  opts: EngineOptions,
) => ChartEngineAdapter;
