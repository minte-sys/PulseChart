import type { Candle, PriceRange, Viewport } from '../core/types';

import { timeToX, priceToY } from '../core/Scale';

// Draw financial candles directly onto HTML Canvas.
export function drawCandles(
  ctx: CanvasRenderingContext2D,
  candles: readonly Candle[],
  viewport: Viewport,
  range: PriceRange,
  width: number,
  height: number,
  timeframe: number,
): void {
  const duration = viewport.endTime - viewport.startTime;

  if (duration <= 0) return;

  // Candle width automatically adapts to zoom.
  const spacing = (timeframe / duration) * width;
  const candleWidth = Math.max(1, spacing * 0.72);

  for (const candle of candles) {
    // Convert time and prices into screen coordinates.
    const x = timeToX(candle.time, viewport, width);

    const openY = priceToY(candle.open, range, height);
    const closeY = priceToY(candle.close, range, height);
    const highY = priceToY(candle.high, range, height);
    const lowY = priceToY(candle.low, range, height);

    // Green means price increased.
    // Red means price decreased.
    const bullish = candle.close >= candle.open;

    const color = bullish ? '#22c997' : '#f05265';

    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 1;

    // Draw the candle wick.
    ctx.beginPath();
    ctx.moveTo(x, highY);
    ctx.lineTo(x, lowY);
    ctx.stroke();

    // Calculate the candle body.
    const bodyTop = Math.min(openY, closeY);
    const bodyHeight = Math.max(1, Math.abs(openY - closeY));

    // Draw the rectangular body.
    ctx.fillRect(x - candleWidth / 2, bodyTop, candleWidth, bodyHeight);
  }
}
