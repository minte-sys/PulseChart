import { record } from './demo/replayModel';
import { mountReplay } from './demo/replay';
import { sampleFeed } from './demo/sampleFeed';
import { mountDemo } from './demo/Demo';
import { createPulseChartAdapter } from './demo/createPulseChartAdapter';
import { marketFeed } from './demo/marketFeed';
const app = document.querySelector<HTMLElement>('#app')!;
const local =
  ['localhost', '127.0.0.1'].includes(location.hostname) &&
  location.port === '5173';
const hosted = !!document.querySelector('meta[name="pulse-market"]');
const feed = new URLSearchParams(location.search).get('feed');
const market = hosted ? feed !== 'sample' : local && feed === 'market';
const demo = mountDemo(app, { symbol: market ? 'BTC/USD' : 'AAPL' });
const recorder = record(market ? marketFeed : sampleFeed);
demo.attachEngine(
  createPulseChartAdapter(demo.chartContainer, demo.getState(), recorder.feed),
  { sampleData: !market },
);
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
  removeReplay();
  observer.disconnect();
  demo.destroy();
});
