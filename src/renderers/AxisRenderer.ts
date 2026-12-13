import type { PriceRange, Viewport } from '../core/types';
import { priceToY, timeToX } from '../core/Scale';

// Calculate readable price increments.
function niceStep(value: number): number {
  const magnitude = Math.pow(10, Math.floor(Math.log10(value)));
  const fraction = value / magnitude;

  let step = 10;

  if (fraction <= 1) step = 1;
  else if (fraction <= 2) step = 2;
  else if (fraction <= 5) step = 5;

  return step * magnitude;
}

// Draw price and time axes.
export function drawAxes(
  ctx: CanvasRenderingContext2D,
  viewport: Viewport,
  range: PriceRange,
  width: number,
  height: number,
): void {
  if (width <= 0 || height <= 0) return;

  ctx.save();

  ctx.font = '12px monospace';
  ctx.lineWidth = 1;
  ctx.strokeStyle = '#1c2633';
  ctx.fillStyle = '#91a0b5';

  // Determine how many price labels fit vertically.
  const priceCount = Math.max(2, Math.floor(height / 55));

  const step = niceStep((range.max - range.min) / priceCount);

  const firstPrice = Math.ceil(range.min / step) * step;

  const decimals = Math.max(2, Math.min(10, -Math.floor(Math.log10(step))));

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';

  // Draw horizontal gridlines and price labels.
  for (let i = 0; i <= priceCount + 1; i++) {
    const price = firstPrice + i * step;

    if (price > range.max) break;

    const y = priceToY(price, range, height);

    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();

    if (y >= 8 && y <= height - 8) {
      ctx.fillText(price.toFixed(decimals), width + 10, y);
    }
  }

  // Calculate a readable time interval.
  const duration = viewport.endTime - viewport.startTime;

  const timeCount = Math.max(1, Math.floor(width / 110));

  const intervals = [
    1000, 5000, 10000, 30000, 60000, 300000, 600000, 900000, 1800000, 3600000,
    14400000, 86400000, 604800000,
  ];

  const timeStep =
    intervals.find((interval) => interval >= duration / timeCount) ??
    Math.ceil(duration / timeCount / 86400000) * 86400000;

  const firstTime = Math.ceil(viewport.startTime / timeStep) * timeStep;

  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';

  // Draw vertical gridlines and UTC time labels.
  for (let time = firstTime; time <= viewport.endTime; time += timeStep) {
    const x = timeToX(time, viewport, width);

    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
    ctx.stroke();

    const date = new Date(time);
    const iso = date.toISOString();

    const label =
      timeStep >= 86400000
        ? iso.slice(5, 10)
        : timeStep < 60000
          ? iso.slice(11, 19)
          : iso.slice(11, 16);

    if (x > 35 && x < width - 35) {
      ctx.fillText(label, x, height + 12);
    }
  }

  // Separate the plot from the axes.
  ctx.strokeStyle = '#2a3544';

  ctx.beginPath();
  ctx.moveTo(width, 0);
  ctx.lineTo(width, height);
  ctx.lineTo(0, height);
  ctx.stroke();

  ctx.restore();
}
