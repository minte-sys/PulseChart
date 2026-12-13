import type { Candle, PriceRange, Viewport } from './types';

// Convert a timestamp into a horizontal pixel position.
export function timeToX(
  time: number,
  viewport: Viewport,
  width: number,
): number {
  const duration = viewport.endTime - viewport.startTime;

  if (duration <= 0 || width <= 0) return 0;

  return ((time - viewport.startTime) / duration) * width;
}

// Convert a horizontal pixel position back into time.
export function xToTime(x: number, viewport: Viewport, width: number): number {
  if (width <= 0) return viewport.startTime;

  return (
    viewport.startTime + (x / width) * (viewport.endTime - viewport.startTime)
  );
}

// Convert a financial price into a vertical pixel position.
export function priceToY(
  price: number,
  range: PriceRange,
  height: number,
): number {
  const difference = range.max - range.min;

  if (difference <= 0 || height <= 0) return height / 2;

  return height - ((price - range.min) / difference) * height;
}

// Convert a vertical pixel position back into a price.
export function yToPrice(y: number, range: PriceRange, height: number): number {
  if (height <= 0) return range.min;

  return range.max - (y / height) * (range.max - range.min);
}

// Calculate the price range of visible candles.
export function calculatePriceRange(
  candles: readonly Candle[],
  viewport: Viewport,
): PriceRange {
  let min = Infinity;
  let max = -Infinity;

  for (const candle of candles) {
    // Ignore candles outside the visible time range.
    if (candle.time < viewport.startTime || candle.time > viewport.endTime)
      continue;

    min = Math.min(min, candle.low);
    max = Math.max(max, candle.high);
  }

  // Handle an empty chart.
  if (!Number.isFinite(min) || !Number.isFinite(max)) {
    return { min: 0, max: 1 };
  }

  // Prevent division by zero when prices are identical.
  if (min === max) {
    const padding = Math.max(Math.abs(min) * 0.01, 0.000001);

    return {
      min: min - padding,
      max: max + padding,
    };
  }

  // Leave 8% breathing room above and below candles.
  const padding = (max - min) * 0.08;

  return {
    min: min - padding,
    max: max + padding,
  };
}
