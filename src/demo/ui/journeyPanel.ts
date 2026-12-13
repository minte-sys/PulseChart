import { $ } from './dom';
import type { JourneyStats } from '../adapter';
import { metric, number, stamp } from './inspector';
export function createJourneyPanel(root: HTMLElement, clear: () => void) {
  const el = $(root, 'journey-panel');
  el.innerHTML =
    '<h3>Price journey</h3><p class="panel-empty">Drag across candles to select a range.</p><section><small></small><div class="pc-big"></div><span class="pc-caption">Close-to-close return</span></section><button type="button" class="link-btn">Clear selection</button>';
  const box = el.querySelector('section')!,
    button = el.querySelector('button')!,
    amount = el.querySelector<HTMLElement>('.pc-big')!;
  button.onclick = clear;
  const fall = metric(box, 'Largest drawdown'),
    trace = document.createElement('small');
  box.append(trace);
  const high = metric(box, 'Highest price'),
    low = metric(box, 'Lowest price'),
    turns = metric(box, 'Direction changes'),
    duration = metric(box, 'Elapsed'),
    coverage = metric(box, 'Observed intervals');
  const warning = document.createElement('small');
  box.append(warning);
  function update(s: JourneyStats | null) {
    (el.querySelector('.panel-empty') as HTMLElement).hidden = !!s;
    box.hidden = button.hidden = !s;
    if (!s) return;
    box.querySelector('small')!.textContent =
      stamp(s.startTime) + ' – ' + stamp(s.endTime) + ' UTC';
    amount.textContent =
      (s.netReturnPct > 0 ? '+' : '') + s.netReturnPct.toFixed(2) + '%';
    amount.style.color = s.netReturnPct < 0 ? 'var(--down)' : 'var(--up)';
    fall(s.maxDrawdownPct.toFixed(2) + '%');
    trace.textContent =
      s.peakTime !== undefined && s.troughTime !== undefined
        ? 'Orange line · closing peak ' +
          stamp(s.peakTime) +
          ' to trough ' +
          stamp(s.troughTime)
        : 'No decline between observed closes';
    high(number(s.high));
    low(number(s.low));
    turns(String(s.directionChanges));
    duration((s.elapsedMs / 60000).toLocaleString() + ' min');
    coverage(s.barsPresent + ' / ' + s.barsExpected);
    warning.textContent =
      s.coveragePct < 100
        ? 'Gaps in selection. Unobserved prices may change drawdown.'
        : '';
  }
  update(null);
  return {
    show(on: boolean) {
      el.hidden = !on;
    },
    update,
  };
}
