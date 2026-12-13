export const chartTypes = ['candles', 'line', 'area', 'ohlc'] as const;
export type ChartType = (typeof chartTypes)[number];

// Represents one financial candlestick.
export interface Candle {
  time: number; // Unix timestamp in milliseconds
  open: number; // First price
  high: number; // Highest price
  low: number; // Lowest price
  close: number; // Last price
  volume?: number; // Optional trading volume
}

// Supported chart timeframes in milliseconds.
export const Timeframe = {
  S1: 1000,
  S10: 10000,
  M1: 60000,
  M5: 300000,
  M15: 900000,
  H1: 3600000,
  D1: 86400000,
} as const;

// Restrict timeframe values to supported intervals.
export type TimeframeMs = (typeof Timeframe)[keyof typeof Timeframe];

// Defines the visible time range.
export interface Viewport {
  startTime: number;
  endTime: number;
}

// Defines the vertical price range.
export interface PriceRange {
  min: number;
  max: number;
}
