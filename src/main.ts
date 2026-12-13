import { chartTypes, type ChartType } from './core/types';
import { record } from './demo/replayModel';
import { mountReplay } from './demo/replay';
import { sampleFeed } from './demo/sampleFeed';
import { mountDemo } from './demo/Demo';
import { createPulseChartAdapter } from './demo/createPulseChartAdapter';
import { createMarketFeed } from './demo/marketFeed';
import type { Timeframe } from './demo/adapter';
import type { AverageMode } from './core/average';
import { metric } from './demo/ui/inspector';
import './demo/insights.css';
const app = document.querySelector<HTMLElement>('#app')!;
const local =
  ['localhost', '127.0.0.1'].includes(location.hostname) &&
  location.port === '5173';
const hosted = !!document.querySelector('meta[name="pulse-market"]');
const feed = new URLSearchParams(location.search).get('feed');
const market = hosted ? feed !== 'sample' : local && feed === 'market';
const params = new URLSearchParams(location.search);
const symbol = params.get('symbol') ?? '';
const interval = params.get('interval') ?? '';
const demo = mountDemo(app, {
  symbol: ['BTC/USD', 'ETH/USD', 'EUR/USD', 'AAPL', 'MSFT', 'NVDA'].includes(
    symbol,
  )
    ? symbol
    : market
      ? 'BTC/USD'
      : 'AAPL',
  timeframe: ['1s', '10s', '1m', '5m', '15m', '1h', '1D'].includes(interval)
    ? (interval as Timeframe)
    : '1m',
});
const strip = app.querySelector<HTMLElement>('.ohlc')!;
const rail = document.createElement('div');
rail.className = 'pc-rail';
strip.before(rail);
rail.append(strip);
const stylePicker = document.createElement('select');
stylePicker.setAttribute('aria-label', 'Chart type');
stylePicker.title =
  'Line and Area use closes. OHLC shows open on the left and close on the right.';
const names: Record<ChartType, string> = {
  candles: 'Candles',
  line: 'Line',
  area: 'Area',
  ohlc: 'OHLC bars',
};
for (const type of chartTypes) stylePicker.add(new Option(names[type], type));
stylePicker.value =
  chartTypes.find((t) => t === params.get('type')) ?? 'candles';
const average = document.createElement('select');
average.setAttribute('aria-label', 'Moving average of 20 consecutive closes');
average.title = '20 consecutive closes required after a gap';
average.add(new Option('MA off', 'off'));
average.add(new Option('EMA 20', 'EMA'));
average.add(new Option('SMA 20', 'SMA'));
const requested = params.get('ma');
if (requested === 'EMA' || requested === 'SMA') average.value = requested;
const share = document.createElement('button');
share.textContent = 'Share';
share.title = 'Copy symbol, timeframe, chart type, feed and moving average';
rail.append(stylePicker, average, share);
const panel = app.querySelector<HTMLElement>('[data-pc="integrity-panel"]')!;
const timing = document.createElement('div');
panel.querySelector('.pc-audit')!.before(timing);
const age = metric(timing, 'Event age at receipt');
const speed = metric(timing, 'Last canvas draw');
const source = market ? createMarketFeed() : sampleFeed;
const sessionNote = document.createElement('span');
sessionNote.className = 'pc-session';
sessionNote.title =
  'Built from prices seen in this tab. Missing intervals stay empty. The first candle may be partial.';
rail.prepend(sessionNote);
// Share only validated display settings. No key, raw candles or transient selection.
function viewUrl() {
  const { symbol, timeframe } = demo.getState();
  const url = new URL(location.pathname, location.origin);
  url.search = new URLSearchParams({
    feed: market ? 'market' : 'sample',
    symbol,
    interval: timeframe,
  }).toString();
  if (average.value !== 'off') url.searchParams.set('ma', average.value);
  if (stylePicker.value !== 'candles')
    url.searchParams.set('type', stylePicker.value);
  return url.href;
}
function sync() {
  history.replaceState(null, '', viewUrl());
}
const recorder = record((symbol, step, sink) => {
  sync();
  sessionNote.hidden = !market || step >= 60000;
  sessionNote.textContent = 'Session only';
  age(market ? 'Waiting' : 'Simulated');
  return source(symbol, step, {
    ...sink,
    history(rows) {
      if (market && step < 60000 && !rows.length)
        sessionNote.textContent = 'Waiting for tick';
      sink.history(rows);
    },
    status(info) {
      if (market && info.state !== 'live') age('—');
      sink.status(info);
    },
    update(u) {
      if (market && step < 60000) sessionNote.textContent = 'Session only';
      if (market && u.sentAt !== undefined) {
        const delta = (u.receivedAt ?? Date.now()) - u.sentAt;
        age(delta < 0 ? 'Clock skew' : (delta / 1000).toFixed(2) + ' s');
      }
      sink.update(u);
    },
  });
});
const engine = createPulseChartAdapter(
  demo.chartContainer,
  demo.getState(),
  recorder.feed,
);
demo.attachEngine(engine, { sampleData: !market });
const setStyle = () => engine.setChartType?.(stylePicker.value as ChartType);
setStyle();
stylePicker.onchange = () => {
  setStyle();
  sync();
};
const setMA = () => engine.setAverage?.(average.value as AverageMode);
setMA();
average.onchange = () => {
  setMA();
  sync();
};
let labelTimer = 0;
share.onclick = async () => {
  const url = viewUrl();
  try {
    await navigator.clipboard.writeText(url);
    share.textContent = 'Copied';
    window.clearTimeout(labelTimer);
    labelTimer = window.setTimeout(() => (share.textContent = 'Share'), 1500);
  } catch {
    window.prompt('Copy chart link', url);
  }
};
const meter = window.setInterval(() => {
  if (panel.closest('[hidden]')) return;
  const m = engine.getMetrics?.();
  if (m) speed(m.paintMs.toFixed(2) + ' ms');
}, 1000);
const switcher = document.createElement('a');
switcher.textContent = market ? 'Use sample' : 'Use market';
switcher.href = market ? '?feed=sample' : '?feed=market';
switcher.style.cssText =
  'color:var(--accent);font-size:12px;white-space:nowrap';
const connection = app.querySelector<HTMLElement>('[data-pc="conn"]')!;
if (local || hosted) connection.before(switcher);
const label = connection.querySelector<HTMLElement>('.conn-label')!;
const refresh = () => {
  const state = connection.dataset.state;
  if (!state) return;
  const text = market
    ? 'Twelve Data · ' + state
    : state === 'live'
      ? 'Simulated'
      : 'Sample · ' + state;
  if (label.textContent !== text) label.textContent = text;
};
const observer = new MutationObserver(refresh);
observer.observe(connection, {
  attributes: true,
  childList: true,
  subtree: true,
});
refresh();
if (market) {
  const actions = app.querySelector<HTMLElement>('[data-pc="dev-actions"]')!;
  actions.textContent = 'Market mode · switch to sample for fault injection.';
  const title = app.querySelector<HTMLElement>('.dev-title')!;
  title.textContent = 'Feed log';
  const sub = app.querySelector<HTMLElement>('.dev-sub')!;
  sub.textContent = 'Coverage includes closed hours · continuous time scale';
}
const removeReplay = mountReplay(app, recorder.snapshot);
import.meta.hot?.dispose(() => {
  window.clearInterval(meter);
  window.clearTimeout(labelTimer);
  removeReplay();
  observer.disconnect();
  demo.destroy();
});
