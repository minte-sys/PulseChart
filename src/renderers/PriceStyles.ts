import type { Candle } from '../core/types';
type MapPixel = (value: number) => number;

// Emit one path per uninterrupted run. A single observation still deserves a dot.
export function drawClosePath(
  ctx: CanvasRenderingContext2D,
  rows: readonly Candle[],
  step: number,
  x: MapPixel,
  y: MapPixel,
  height: number,
  area: boolean,
  light: boolean,
) {
  if (!rows.length) return;
  ctx.save();
  const color = light ? '#076fbe' : '#52c8ff';
  ctx.lineWidth = 2;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = color;
  const gradient = area ? ctx.createLinearGradient(0, 0, 0, height) : null;
  gradient?.addColorStop(0, color + '66');
  gradient?.addColorStop(1, color + '06');
  let first = 0;
  while (first < rows.length) {
    let end = first;
    while (
      end + 1 < rows.length &&
      rows[end + 1].time - rows[end].time === step
    )
      end++;
    const left = x(rows[first].time),
      top = y(rows[first].close);
    ctx.beginPath();
    if (first === end) {
      ctx.fillStyle = color;
      ctx.arc(left, top, 2.5, 0, 2 * Math.PI);
      ctx.fill();
    } else {
      ctx.moveTo(left, top);
      for (let i = first + 1; i <= end; i++)
        ctx.lineTo(x(rows[i].time), y(rows[i].close));
      ctx.stroke();
      if (gradient) {
        ctx.lineTo(x(rows[end].time), height);
        ctx.lineTo(left, height);
        ctx.closePath();
        ctx.fillStyle = gradient;
        ctx.fill();
      }
    }
    first = end + 1;
  }
  ctx.restore();
}

// Open tick to the left, close tick to the right, vertical stem for the high and low.
export function drawOhlc(
  ctx: CanvasRenderingContext2D,
  rows: readonly Candle[],
  spacing: number,
  x: MapPixel,
  y: MapPixel,
  light: boolean,
) {
  ctx.save();
  const tick = Math.min(12, spacing * 0.36);
  ctx.lineWidth = spacing >= 6 ? 1.6 : 1;
  ctx.lineCap = 'round';
  for (const c of rows) {
    const px = x(c.time),
      open = y(c.open),
      close = y(c.close);
    ctx.strokeStyle =
      c.close >= c.open
        ? light
          ? '#008066'
          : '#22c997'
        : light
          ? '#c43650'
          : '#f05265';
    ctx.beginPath();
    ctx.moveTo(px, y(c.high));
    ctx.lineTo(px, y(c.low));
    ctx.moveTo(px - tick, open);
    ctx.lineTo(px, open);
    ctx.moveTo(px, close);
    ctx.lineTo(px + tick, close);
    ctx.stroke();
  }
  ctx.restore();
}
