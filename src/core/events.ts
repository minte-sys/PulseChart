export type Timeframe = '1s' | '10s' | '1m' | '5m' | '15m' | '1h' | '1D';
export type Theme = 'dark' | 'light';

export type ConnectionState =
  'connecting' | 'live' | 'reconnecting' | 'offline';

export interface ConnectionInfo {
  state: ConnectionState;
  /** Feed latency (server timestamp → client receive), if known. */
  latencyMs?: number;
  /** Reconnect attempt number while reconnecting. */
  attempt?: number;
  /** Milliseconds until the next reconnect attempt. */
  retryInMs?: number;
}

/** One candle as shown in the OHLC strip. `null` fields = not available. */
export interface OHLCView {
  time: number; // epoch ms, bar open time
  open: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
  /** Change vs previous close, in percent. */
  changePct?: number;
  /** True when this is the still-forming live bar. */
  isLive?: boolean;
  /** Integrity flags for this bar (shown only while the lens is on). */
  flags?: BarFlag[];
}

export type BarFlag =
  'gap' | 'delayed' | 'corrected' | 'duplicate' | 'outOfOrder';

/** Result of a range selection — computed by the engine, displayed by the UI. */
export interface JourneyStats {
  startTime: number;
  endTime: number;
  startPrice: number;
  endPrice: number;
  netReturnPct: number;
  peakTime?: number;
  troughTime?: number;
  peakPrice?: number;
  troughPrice?: number;
  maxDrawdownPct: number; // negative number, e.g. -2.41
  high: number;
  highTime: number;
  low: number;
  lowTime: number;
  directionChanges: number;
  elapsedMs: number;
  /** Bars actually present / bars expected for the range at this timeframe. */
  barsPresent: number;
  barsExpected: number;
  correctedInRange?: number;
  priorMetrics?: { time: number; netReturnPct: number; maxDrawdownPct: number };
  coveragePct: number;
}

/** Running data-quality summary for the current symbol + timeframe. */
export interface IntegrityReport {
  correction?: { time: number; before: number[]; after: number[] };
  missingIntervals: number;
  delayedUpdates: number;
  correctedCandles: number;
  duplicatesDropped: number;
  outOfOrderFixed: number;
  coveragePct: number;
  /** Worst observed delay in ms (feed lateness). */
  maxDelayMs: number;
  lastIssueAt?: number;
}

export type HealthSlot = { time: number; flags: BarFlag[] };
export type SimulationKind =
  'reversal' | 'duplicate' | 'outOfOrder' | 'delay' | 'gap' | 'disconnect';

/** Human-readable log line for the developer panel. */
export interface EngineEvent {
  at: number;
  level: 'info' | 'warn' | 'fix';
  message: string;
}

export type Unsubscribe = () => void;

/** Tiny typed emitter used by adapters. Keeps listener sets private. */
export function createEmitter<T>() {
  const listeners = new Set<(v: T) => void>();
  return {
    on(cb: (v: T) => void): Unsubscribe {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    emit(v: T) {
      listeners.forEach((cb) => cb(v));
    },
    clear() {
      listeners.clear();
    },
  };
}
