import type { JourneyStats } from '../core/events';
import type { Candle, PriceRange } from '../core/types';
import { priceToY, yToPrice } from '../core/Scale';

export function markDecline(
  ctx: CanvasRenderingContext2D,
  s: JourneyStats,
  x: (t: number) => number,
  prices: PriceRange,
  h: number,
) {
  if (s.peakTime === undefined || s.troughTime === undefined) return;
  const a = x(s.peakTime),
    b = x(s.troughTime);
  const y = priceToY(s.peakPrice!, prices, h),
    z = priceToY(s.troughPrice!, prices, h);
  ctx.save();
  ctx.strokeStyle = '#ffae59';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(a, y);
  ctx.lineTo(b, z);
  ctx.stroke();
  for (const [left, top] of [
    [a, y],
    [b, z],
  ]) {
    ctx.beginPath();
    ctx.arc(left, top, 4, 0, 2 * Math.PI);
    ctx.fillStyle = '#181d23';
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

export function drawLabels(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  prices: PriceRange,
  last: Candle | undefined,
  pointer: { x: number; y: number } | null,
  time: number,
  interval: number,
) {
  const digits = Math.min(
    8,
    Math.max(2, Math.ceil(-Math.log10((prices.max - prices.min) / h))),
  );
  ctx.save();
  ctx.font = '11px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  function tag(
    x: number,
    y: number,
    width: number,
    label: string,
    color: string,
  ) {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, width, 21);
    ctx.fillStyle = 'white';
    ctx.fillText(label, x + width / 2, y + 10.5, width - 5);
  }
  if (last) {
    const y = priceToY(last.close, prices, h);
    ctx.strokeStyle = last.close >= last.open ? '#169779' : '#d94456';
    ctx.setLineDash([3, 4]);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
    tag(
      w,
      Math.max(0, Math.min(h - 21, y - 10)),
      86,
      last.close.toFixed(digits),
      last.close >= last.open ? '#08755c' : '#b83545',
    );
  }
  if (
    pointer &&
    pointer.x >= 0 &&
    pointer.x <= w &&
    pointer.y >= 0 &&
    pointer.y <= h
  ) {
    const date = new Date(time).toISOString();
    const label =
      interval >= 86400000
        ? date.slice(0, 10)
        : date.slice(5, interval < 60000 ? 19 : 16).replace('T', ' ');
    const width = Math.min(w, 116);
    tag(
      w,
      Math.max(0, Math.min(h - 21, pointer.y - 10)),
      86,
      yToPrice(pointer.y, prices, h).toFixed(digits),
      '#315779',
    );
    tag(
      Math.max(0, Math.min(w - width, pointer.x - width / 2)),
      h + 4,
      width,
      label,
      '#315779',
    );
  }
  ctx.restore();
}
