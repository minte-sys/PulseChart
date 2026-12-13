import {
  createEmitter,
  type OHLCView,
  type JourneyStats,
  type IntegrityReport,
  type Theme,
} from '../core/events';
import { drawClosePath, drawOhlc } from '../renderers/PriceStyles';
import { chartTypes, type ChartType } from '../core/types';
import type { Candle } from '../core/types';
import { movingAverage, type AverageMode } from '../core/average';
import { priceToY, calculatePriceRange, timeToX, xToTime } from '../core/Scale';
import { drawLabels, markDecline } from '../renderers/Overlay';
import { drawAxes } from '../renderers/AxisRenderer';
import { drawCandles } from '../renderers/CandleRenderer';
import { Series, lowerBound, type Update } from './series';

export function init(host: HTMLElement, interval: number, theme: Theme) {
  let chartType: ChartType = 'candles';
  let data = new Series(interval);
  const oldPosition = host.style.position;
  const positioned = getComputedStyle(host).position === 'static';
  if (positioned) host.style.position = 'relative';
  const canvas = document.createElement('canvas');
  canvas.style.cssText =
    'position:absolute;inset:0;width:100%;height:100%;touch-action:none;cursor:crosshair';
  const ctx = canvas.getContext('2d')!;
  host.append(canvas);
  let frames = 0,
    paintMs = 0,
    visibleBars = 0;
  let stats: JourneyStats | null = null;
  let dirty = true;
  let replay = false;
  let focusedSlot: number | undefined;
  let average: AverageMode = 'off';
  let cached: number[] | undefined;

  const cross = createEmitter<OHLCView | null>(),
    range = createEmitter<JourneyStats | null>(),
    quality = createEmitter<IntegrityReport>(),
    detach = createEmitter<boolean>();
  const abort = new AbortController(),
    opts = { signal: abort.signal };
  let width = 0,
    height = 0,
    frame = 0,
    dead = false,
    lens = false,
    journey = false,
    following = true;
  let view = { startTime: 0, endTime: 1 };
  let selection: [number, number] | null = null,
    hover: { x: number; y: number } | null = null;
  const pointers = new Map<number, number>();
  const latest = () => data.rows[data.rows.length - 1];
  const duration = () => view.endTime - view.startTime;
  const edge = () => (latest()?.time ?? 0) + 2 * interval;
  const xFor = (t: number) => timeToX(t, view, width);
  const timeAt = (x: number) => xToTime(x, view, width);
  const snap = (x: number) => {
    const anchor = data.rows[0]?.time ?? 0;
    return anchor + Math.round((timeAt(x) - anchor) / interval) * interval;
  };
  function schedule() {
    if (!dead && !frame) frame = requestAnimationFrame(paint);
  }
  function move(end: number, span = duration()) {
    const right = Math.min(
      edge(),
      Math.max((data.rows[0]?.time ?? 0) + span - interval / 2, end),
    );
    view = { startTime: right - span, endTime: right };
    const atEdge = right >= edge() - interval * 0.001;
    if (atEdge !== following) {
      following = atEdge;
      detach.emit(!following);
    }
    schedule();
  }
  function resetView() {
    focusedSlot = undefined;
    move(
      edge(),
      Math.min(
        82,
        Math.max(interval < 60000 ? 24 : 5, data.rows.length + 2.5),
      ) * interval,
    );
  }
  function clearJourney() {
    selection = null;
    stats = null;
    dirty = true;
    range.emit(null);
    schedule();
  }
  function setHistory(rows: readonly Candle[], step = interval) {
    if (dead) return;
    const fresh = new Series(step);
    fresh.load(rows);
    data = fresh;
    focusedSlot = undefined;
    cached = undefined;
    replay = false;
    interval = step;
    hover = null;
    pointers.clear();
    clearJourney();
    resetView();
    quality.emit(data.summary());
  }
  function pushUpdate(update: Update) {
    if (dead) return 'Destroyed';
    const result = data.update(update);
    cached = undefined;
    if (selection) dirty = true;
    if (following) {
      if (data.rows.length === 1 && interval < 60000)
        move(edge(), 24 * interval);
      else if (data.rows.length === 1) resetView();
      else move(edge());
    }
    quality.emit(data.summary());
    schedule();
    return result;
  }
  function paint() {
    frame = 0;
    const started = performance.now();
    const w = host.clientWidth,
      h = host.clientHeight,
      dpr = window.devicePixelRatio || 1;
    const cw = Math.round(w * dpr),
      ch = Math.round(h * dpr);
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = theme === 'dark' ? '#0e1012' : '#f6f6f4';
    ctx.fillRect(0, 0, w, h);
    width = w - 88;
    height = h - 36;
    if (width <= 0 || height <= 0) return;
    const rows = data.rows,
      start = lowerBound(rows, view.startTime);
    const visible = rows.slice(
      start,
      lowerBound(rows, Math.floor(view.endTime) + 1),
    );
    visibleBars = visible.length;
    const correction = replay ? data.summary().correction : null;
    if (correction) {
      const i = lowerBound(visible, correction.time);
      if (visible[i]?.time === correction.time) {
        const [open, high, low, close] = correction.before;
        visible[i] = { ...visible[i], open, high, low, close };
      }
    }
    const prices = calculatePriceRange(visible, view);
    // Adjust the existing dark-theme grid only when the UI switches to light.
    ctx.save();
    if (theme === 'light') ctx.filter = 'invert(1) opacity(0.8)';
    drawAxes(ctx, view, prices, width, height);
    ctx.restore();
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, width, height);
    ctx.clip();
    const band = (a: number, b: number, color: string) => {
      ctx.fillStyle = color;
      ctx.fillRect(
        xFor(a - interval / 2),
        0,
        ((b - a + interval) * width) / duration(),
        height,
      );
    };
    if (lens) {
      for (
        let i = Math.max(1, start);
        i < Math.min(rows.length, start + visible.length + 1);
        i++
      ) {
        const prev = rows[i - 1].time,
          t = rows[i].time;
        if (t - prev > interval)
          band(prev + interval, t - interval, '#f4a73340');
      }
      for (const c of visible)
        if (data.flags.has(c.time)) band(c.time, c.time, '#967aff44');
    }
    if (selection) {
      const [a, b] = selection;
      band(Math.min(a, b), Math.max(a, b), '#359dff33');
      if (dirty) {
        stats = data.journey(a, b);
        dirty = false;
        range.emit(stats);
      }
    }
    // Keep the OHLC scale and all analytical state identical across styles.
    const yFor = (v: number) => priceToY(v, prices, height);
    if (chartType === 'candles')
      drawCandles(ctx, visible, view, prices, width, height, interval);
    else if (chartType === 'ohlc')
      drawOhlc(
        ctx,
        visible,
        (width * interval) / duration(),
        xFor,
        yFor,
        theme === 'light',
      );
    else
      drawClosePath(
        ctx,
        visible,
        interval,
        xFor,
        yFor,
        height,
        chartType === 'area',
        theme === 'light',
      );
    // Cache across hover and pan. Draw only visible points. Hide during original-candle preview.
    if (average !== 'off' && !replay) {
      cached ??= movingAverage(rows, interval, average);
      ctx.beginPath();
      ctx.strokeStyle = theme === 'dark' ? '#ffcb68' : '#875400';
      ctx.lineWidth = 1.7;
      let pen = false;
      for (let i = 0; i < visible.length; i++) {
        const value = cached[start + i];
        if (!Number.isFinite(value)) {
          pen = false;
          continue;
        }
        const px = xFor(visible[i].time),
          py = priceToY(value, prices, height);
        if (pen) ctx.lineTo(px, py);
        else ctx.moveTo(px, py);
        pen = true;
      }
      ctx.stroke();
    }
    if (lens && focusedSlot !== undefined) {
      const px = xFor(focusedSlot);
      ctx.save();
      ctx.strokeStyle = theme === 'dark' ? '#e3efff' : '#193953';
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(px, 0);
      ctx.lineTo(px, height);
      ctx.stroke();
      ctx.restore();
    }
    if (selection && stats) markDecline(ctx, stats, xFor, prices, height);
    let index = rows.length - 1;
    if (
      hover &&
      hover.x >= 0 &&
      hover.x <= width &&
      hover.y >= 0 &&
      hover.y <= height
    ) {
      const t = snap(hover.x),
        x = xFor(t);
      index = lowerBound(rows, t);
      if (rows[index]?.time !== t) index = -1;
      ctx.strokeStyle = theme === 'dark' ? '#b8ccdf' : '#425571';
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.moveTo(0, hover.y);
      ctx.lineTo(width, hover.y);
      ctx.stroke();
      if (index < 0 && lens) {
        ctx.fillStyle = ctx.strokeStyle;
        ctx.fillText('No bar', Math.max(0, Math.min(x, width - 48)), 18);
      }
    }
    ctx.restore();
    drawLabels(
      ctx,
      width,
      height,
      prices,
      visible.length && visible[visible.length - 1].time === latest()?.time
        ? latest()
        : undefined,
      hover,
      hover ? snap(hover.x) : 0,
      interval,
    );
    paintMs = performance.now() - started;
    frames++;
    const bar = rows[index],
      prev = rows[index - 1];
    if (!bar) {
      cross.emit(null);
      return;
    }
    const flags = Array.from(data.flags.get(bar.time) ?? []);
    if (prev && bar.time - prev.time > interval) flags.push('gap');
    cross.emit({
      ...bar,
      changePct: prev?.close ? 100 * (bar.close / prev.close - 1) : undefined,
      isLive: bar === latest() && Date.now() < bar.time + interval,
      flags: lens ? flags : [],
    });
  }
  function zoom(x: number, factor: number) {
    if (width <= 0 || !latest()) return;
    const span = Math.min(
      Math.max(10 * interval, latest().time - data.rows[0].time + 3 * interval),
      Math.max(5 * interval, duration() * factor),
    );
    move(timeAt(x) + (1 - x / width) * span, span);
  }
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      zoom(e.offsetX, Math.exp(Math.sign(e.deltaY) * 0.16));
    },
    { ...opts, passive: false },
  );
  canvas.addEventListener(
    'pointerdown',
    (e) => {
      if (
        e.button !== 0 ||
        width <= 0 ||
        e.offsetX > width ||
        e.offsetY > height
      )
        return;
      canvas.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, e.offsetX);
      hover = { x: e.offsetX, y: e.offsetY };
      if (journey && pointers.size === 1) {
        selection = [snap(e.offsetX), snap(e.offsetX)];
        dirty = true;
      }
      schedule();
    },
    opts,
  );
  canvas.addEventListener(
    'pointermove',
    (e) => {
      const x = e.offsetX,
        old = pointers.get(e.pointerId);
      hover = { x, y: e.offsetY };
      if (old !== undefined && width > 0) {
        pointers.set(e.pointerId, x);
        if (pointers.size === 2) {
          const other = [...pointers].find(([id]) => id !== e.pointerId)![1];
          zoom(
            (x + other) / 2,
            Math.max(8, Math.abs(old - other)) /
              Math.max(8, Math.abs(x - other)),
          );
        } else if (journey && selection) {
          selection[1] = snap(Math.max(0, Math.min(width, x)));
          dirty = true;
        } else if (!journey)
          move(view.endTime - ((x - old) * duration()) / width);
      }
      schedule();
    },
    opts,
  );
  function release(e: PointerEvent) {
    pointers.delete(e.pointerId);
    if (e.pointerType !== 'mouse') hover = null;
    schedule();
  }
  for (const name of [
    'pointerup',
    'pointercancel',
    'lostpointercapture',
  ] as const)
    canvas.addEventListener(name, release, opts);
  canvas.addEventListener(
    'pointerleave',
    () => {
      hover = null;
      schedule();
    },
    opts,
  );
  resetView();
  function destroy() {
    if (dead) return;
    dead = true;
    cached = undefined;
    abort.abort();
    cancelAnimationFrame(frame);
    canvas.remove();
    if (positioned) host.style.position = oldPosition;
    pointers.clear();
    for (const bus of [cross, range, quality, detach]) bus.clear();
    data = new Series(interval);
  }
  return {
    getHealthWindow: () => data.healthWindow(),
    selectRange(start: number, end: number) {
      if (dead || !latest() || ![start, end].every(Number.isFinite)) return;
      const anchor = data.rows[0].time;
      const align = (t: number) =>
        anchor + Math.round((t - anchor) / interval) * interval;
      selection = [align(start), align(end)];
      dirty = true;
      schedule();
    },
    setChartType(next: ChartType) {
      if (!chartTypes.includes(next))
        throw new RangeError('Invalid chart type');
      if (next === chartType || dead) return;
      chartType = next;
      schedule();
    },
    setAverage(mode: AverageMode) {
      average = mode;
      cached = undefined;
      schedule();
    },
    setHistory,
    pushUpdate,
    resize: schedule,
    getMetrics: () => ({
      frames,
      paintMs,
      visibleBars,
      storedBars: data.rows.length,
    }),
    focusTime(time: number) {
      if (Number.isFinite(time)) {
        focusedSlot = time;
        move(time + duration() / 2);
      }
    },
    previewCorrection(enabled: boolean) {
      replay = enabled;
      schedule();
    },
    destroy,
    resetView,
    jumpToLive: () => move(edge()),
    clearJourney,
    setTheme(t: Theme) {
      theme = t;
      schedule();
    },
    setIntegrityLens(on: boolean) {
      lens = on;
      if (!on) {
        replay = false;
        focusedSlot = undefined;
      }
      schedule();
    },
    setJourneyMode(on: boolean) {
      journey = on;
      if (!on) clearJourney();
    },
    onCrosshair: cross.on,
    onRangeSelect: range.on,
    onIntegrity: quality.on,
    onViewDetached: detach.on,
  };
}
