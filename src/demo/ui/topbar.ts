import type {
  ConnectionInfo,
  EngineOptions,
  Theme,
  Timeframe,
} from '../adapter';
import { $ } from './dom';
export function createTopbar(
  root: HTMLElement,
  initial: EngineOptions,
  cb: {
    onSymbol(s: string): void;
    onTheme(t: Theme): void;
    onTimeframe(t: Timeframe): void;
  },
) {
  const abort = new AbortController(),
    opts = { signal: abort.signal };
  const select = $(root, 'symbol') as HTMLSelectElement;
  for (const s of new Set([
    'AAPL',
    'MSFT',
    'NVDA',
    'BTC/USD',
    'ETH/USD',
    'EUR/USD',
    initial.symbol,
  ]))
    select.add(new Option(s, s));
  select.value = initial.symbol;
  select.addEventListener('change', () => cb.onSymbol(select.value), opts);
  const group = $(root, 'timeframes');
  for (const tf of ['1s', '10s', '1m', '5m', '15m', '1h', '1D'] as const) {
    const b = document.createElement('button');
    b.textContent = tf;
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-checked', String(tf === initial.timeframe));
    b.addEventListener(
      'click',
      () => {
        for (const v of group.children)
          v.setAttribute('aria-checked', String(v === b));
        cb.onTimeframe(tf);
      },
      opts,
    );
    group.append(b);
  }

  let theme = initial.theme;
  $(root, 'theme').addEventListener(
    'click',
    () => {
      theme = theme === 'dark' ? 'light' : 'dark';
      cb.onTheme(theme);
    },
    opts,
  );
  return {
    destroy: () => abort.abort(),
    setConnection(info: ConnectionInfo) {
      const el = $(root, 'conn');
      el.dataset.state = info.state;
      el.querySelector('.conn-label')!.textContent = info.state;
    },
  };
}
