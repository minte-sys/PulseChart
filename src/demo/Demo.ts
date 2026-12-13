/**
 * PulseChart demo interface.
 *
 *   import { mountDemo } from './demo/Demo';
 *   const demo = mountDemo(document.querySelector('#app')!);
 *   // demo.chartContainer → give this element to the chart engine
 *   // demo.attachEngine(adapter) → replace the mock with the real engine
 *   // demo.destroy() → removes DOM, listeners, observers and the engine
 *
 * The UI talks to an engine only through ChartEngineAdapter (./adapter.ts).
 * Until a real engine is attached, a clearly labelled mock supplies sample data.
 */
import './demo.css';
import { mountHealth } from './ui/health';
import type {
  ChartEngineAdapter,
  EngineFactory,
  Theme,
  Timeframe,
} from './adapter';
import { createMockEngine } from './mockEngine';
import { $, disposer } from './ui/dom';
import { createTopbar } from './ui/topbar';
import { createOhlcStrip } from './ui/ohlcStrip';
import { createJourneyPanel } from './ui/journeyPanel';
import { createIntegrityPanel } from './ui/integrityPanel';
import { createDevPanel } from './ui/devPanel';

export type { ChartEngineAdapter, EngineFactory } from './adapter';

export interface DemoOptions {
  /** Build the engine inside mountDemo. Defaults to the mock (sample data). */
  createEngine?: EngineFactory;
  symbol?: string;
  timeframe?: Timeframe;
}

export interface DemoHandle {
  /** Empty element (id="chart") the engine renders into. The UI never draws here. */
  chartContainer: HTMLElement;
  /** Swap the current engine (mock by default) for another one. The old one is destroyed. */
  attachEngine(
    engine: ChartEngineAdapter,
    opts?: { sampleData?: boolean },
  ): void;
  /** Current UI selection, so an engine attached later can start on the same view. */
  getState(): { symbol: string; timeframe: Timeframe; theme: Theme };
  /** Idempotent. Destroys the engine, removes all listeners and the demo DOM. */
  destroy(): void;
}

const THEME_KEY = 'pulsechart.theme'; // only a UI preference is persisted, never market data

// Static markup only (no data is ever interpolated into it).
const TEMPLATE = /* html */ `
<header class="topbar">
  <div class="brand" aria-label="PulseChart">
    <svg class="brand-mark" viewBox="0 0 16 16" aria-hidden="true"><path d="M1 9h3l2-6 3 10 2-6h4" /></svg>
    <span class="brand-name">Pulse<span>Chart</span></span>
  </div>
  <div class="topbar-group">
    <label class="symbol-select">
      <span class="visually-hidden">Symbol</span>
      <select data-pc="symbol"></select>
    </label>
    <div class="segmented" data-pc="timeframes" role="radiogroup" aria-label="Timeframe"></div>
  </div>
  <div class="topbar-right">
    <div class="conn" data-pc="conn" role="status" aria-live="polite">
      <span class="conn-dot"></span><span class="conn-label">Connecting</span><span class="conn-meta"></span>
    </div>
    <button class="icon-btn" data-pc="theme" type="button" aria-label="Toggle light / dark theme" title="Theme">
      <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.5a6.5 6.5 0 1 0 0 13z" /><circle cx="8" cy="8" r="6.5" fill="none" /></svg>
    </button>
  </div>
</header>

<main class="workspace">
  <section class="stage" aria-label="Chart">
    <div class="ohlc" data-pc="ohlc" aria-live="off"></div>
    <div id="chart" data-pc="chart" class="chart" tabindex="0" aria-label="Price chart. Drag to pan, scroll or pinch to zoom."></div>
    <div class="stage-tools" role="toolbar" aria-label="Chart tools">
      <button type="button" class="tool" data-pc="btn-lens" aria-pressed="false" title="Data Integrity Lens (I)">
        <svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="4.5" /><path d="M10.5 10.5 14 14" /><path d="M5 7h4" /></svg>
        <span>Integrity</span>
      </button>
      <button type="button" class="tool" data-pc="btn-journey" aria-pressed="false" title="Price Journey Inspector (J)">
        <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 2v12M13 2v12" /><path d="M3 10l3-3 3 2 4-5" /></svg>
        <span>Journey</span>
      </button>
      <span class="tool-sep" aria-hidden="true"></span>
      <button type="button" class="tool" data-pc="btn-reset" title="Reset view (R)">
        <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 8a5.5 5.5 0 1 0 1.6-3.9" /><path d="M2 2v3h3" /></svg>
        <span>Reset</span>
      </button>
      <button type="button" class="tool tool-live" data-pc="btn-live" title="Jump to live (L)">
        <span>Live</span>
        <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 3l5 5-5 5M10 3v10" /></svg>
      </button>
    </div>
    <div class="journey-hint" data-pc="journey-hint" hidden>Drag across the chart to inspect a price journey · <kbd>Esc</kbd> to exit</div>
  </section>

  <aside class="inspector" data-pc="inspector" aria-label="Inspector" hidden>
    <div class="inspector-head">
      <span class="grip" aria-hidden="true"></span>
      <span class="inspector-title">Inspector</span>
      <button type="button" class="icon-btn" data-pc="inspector-close" aria-label="Close inspector">
        <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" /></svg>
      </button>
    </div>
    <div class="inspector-body">
      <section class="panel" data-pc="journey-panel" hidden></section>
      <section class="panel" data-pc="integrity-panel" hidden></section>
    </div>
  </aside>
</main>

<details class="devpanel" data-pc="devpanel">
  <summary>
    <span class="dev-title">Fault injection</span>
    <span class="dev-sub">Simulate feed problems to verify data hygiene</span>
    <span class="dev-count" data-pc="dev-count">0 events</span>
  </summary>
  <div class="dev-body">
    <div class="dev-actions" data-pc="dev-actions"></div>
    <ol class="dev-log" data-pc="dev-log" aria-live="polite"></ol>
  </div>
</details>`;

export function mountDemo(
  root: HTMLElement,
  options: DemoOptions = {},
): DemoHandle {
  const d = disposer(); // UI lifetime
  let destroyed = false;

  // ── build DOM inside a wrapper we own, so destroy() leaves root untouched ──
  const shell = document.createElement('div');
  shell.className = 'pc-demo';
  shell.innerHTML = TEMPLATE;
  root.append(shell);
  d.add(() => shell.remove());

  const savedTheme = localStorage.getItem(THEME_KEY);
  const initialTheme: Theme =
    savedTheme === 'light' || savedTheme === 'dark'
      ? savedTheme
      : matchMedia('(prefers-color-scheme: light)').matches
        ? 'light'
        : 'dark';
  shell.dataset.theme = initialTheme;

  const state = {
    symbol: options.symbol ?? 'AAPL',
    timeframe: options.timeframe ?? ('1m' as Timeframe),
    theme: initialTheme,
    lens: false,
    journey: false,
  };

  const chartContainer = $(shell, 'chart');

  // ── engine slot: everything engine-related is re-bindable ──
  let engine: ChartEngineAdapter | null = null;
  let unbindEngine = () => {};

  // ── UI pieces ──
  const ohlc = createOhlcStrip(shell);
  ohlc.setSymbol(state.symbol);

  const topbar = createTopbar(
    shell,
    { symbol: state.symbol, timeframe: state.timeframe, theme: state.theme },
    {
      onSymbol(s) {
        state.symbol = s;
        ohlc.setSymbol(s);
        engine?.setSymbol(s);
      },
      onTimeframe(tf) {
        state.timeframe = tf;
        engine?.setTimeframe(tf);
      },
      onTheme(t) {
        state.theme = t;
        shell.dataset.theme = t;
        localStorage.setItem(THEME_KEY, t);
        engine?.setTheme(t); // engine re-reads the CSS variables → canvas matches UI
      },
    },
  );
  d.add(topbar.destroy);

  const inspector = $(shell, 'inspector');
  const journeyPanel = createJourneyPanel(shell, () => engine?.clearJourney());
  const integrityPanel = createIntegrityPanel(shell, (time, on) => {
    if (on) engine?.focusTime?.(time);
    engine?.previewCorrection?.(on);
  });
  const metrics = document.createElement('span');
  metrics.className = 'dev-sub';
  $(shell, 'devpanel').querySelector('summary')!.append(metrics);
  const meter = window.setInterval(() => {
    const m = engine?.getMetrics?.();
    if (m)
      metrics.textContent =
        m.visibleBars +
        ' / ' +
        m.storedBars +
        ' bars · ' +
        m.paintMs.toFixed(2) +
        ' ms draw';
  }, 1000);
  d.add(() => clearInterval(meter));
  const lensBtn = $(shell, 'btn-lens');
  const journeyBtn = $(shell, 'btn-journey');
  const liveBtn = $(shell, 'btn-live');
  const hint = $(shell, 'journey-hint');

  function syncInspector() {
    lensBtn.setAttribute('aria-pressed', String(state.lens));
    journeyBtn.setAttribute('aria-pressed', String(state.journey));
    journeyPanel.show(state.journey);
    integrityPanel.show(state.lens);
    inspector.hidden = !(state.lens || state.journey);
    hint.hidden = !state.journey;
    shell.classList.toggle('lens-on', state.lens);
  }
  const toggleLens = (on = !state.lens) => {
    state.lens = on;
    engine?.setIntegrityLens(on);
    if (on) health.update(engine?.getHealthWindow?.() ?? []);
    else health.update([]);
    syncInspector();
  };
  const toggleJourney = (on = !state.journey) => {
    state.journey = on;
    engine?.setJourneyMode(on);
    if (!on) engine?.clearJourney();
    syncInspector();
  };

  d.listen(lensBtn, 'click', () => toggleLens());
  d.listen(journeyBtn, 'click', () => toggleJourney());
  d.listen($(shell, 'btn-reset'), 'click', () => engine?.resetView());
  d.listen(liveBtn, 'click', () => engine?.jumpToLive());
  d.listen($(shell, 'inspector-close'), 'click', () => {
    toggleLens(false);
    toggleJourney(false);
  });

  const health = mountHealth(shell, (t) => engine?.focusTime?.(t));
  d.add(health.destroy);
  const dev = createDevPanel(shell, (k) => {
    if (k === 'reversal') {
      toggleLens(true);
      toggleJourney(true);
      shell.querySelector('details')!.open = false;
      shell.querySelector('.inspector-body')!.scrollTop = 0;
    }
    engine?.simulate(k);
  });
  d.add(dev.destroy);

  // Keyboard shortcuts (ignored while typing in a field)
  d.listen(window, 'keydown', (e) => {
    const t = e.target as HTMLElement;
    if (
      e.metaKey ||
      e.ctrlKey ||
      e.altKey ||
      e.shiftKey ||
      t.matches('input, select, textarea')
    )
      return;
    const k = e.key.toLowerCase();
    if (k === 'r') engine?.resetView();
    else if (k === 'l') engine?.jumpToLive();
    else if (k === 'i') toggleLens();
    else if (k === 'j') toggleJourney();
    else if (k === 'escape' && state.journey) toggleJourney(false);
    else return;
    e.preventDefault();
  });

  // One observer on the chart box covers window resize, inspector open/close and rotation.
  const ro = new ResizeObserver(() => engine?.resize());
  ro.observe(chartContainer);
  d.add(() => ro.disconnect());

  function attachEngine(
    next: ChartEngineAdapter,
    opts: { sampleData?: boolean } = {},
  ) {
    if (destroyed) {
      next.destroy();
      return;
    }
    unbindEngine();
    engine?.destroy();
    engine = next;
    ohlc.setSample(opts.sampleData ?? false);

    const subs = [
      next.onCrosshair(ohlc.update),
      next.onConnectionState(topbar.setConnection),
      next.onRangeSelect((stats) => {
        journeyPanel.update(stats);
        hint.hidden = !state.journey || !!stats;
      }),
      next.onIntegrity((s) => {
        integrityPanel.update(s);
        if (state.lens) health.update(next.getHealthWindow?.() ?? []);
      }),
      next.onEvent(dev.push),
      next.onViewDetached((detached) =>
        liveBtn.classList.toggle('is-detached', detached),
      ),
    ];
    unbindEngine = () => {
      subs.forEach((off) => off());
      unbindEngine = () => {};
    };

    // Bring the new engine in line with what the UI currently shows
    // (adapters should treat an unchanged symbol/timeframe as a no-op).
    next.setSymbol(state.symbol);
    next.setTimeframe(state.timeframe);
    next.setTheme(state.theme);
    next.setIntegrityLens(state.lens);
    next.setJourneyMode(state.journey);
    next.resize();
  }

  const factory = options.createEngine ?? createMockEngine;
  attachEngine(
    factory(chartContainer, {
      symbol: state.symbol,
      timeframe: state.timeframe,
      theme: state.theme,
    }),
    { sampleData: !options.createEngine },
  );

  return {
    chartContainer,
    attachEngine,
    getState: () => ({
      symbol: state.symbol,
      timeframe: state.timeframe,
      theme: state.theme,
    }),
    destroy() {
      if (destroyed) return;
      destroyed = true;
      unbindEngine();
      engine?.destroy();
      engine = null;
      d.run();
    },
  };
}
