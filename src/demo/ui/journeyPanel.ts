import { directionChange } from '../../core/impact';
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
  const impact = document.createElement('div');
  impact.className = 'pc-impact';
  impact.innerHTML =
    '<div>Correction impact</div><strong></strong><div></div><div></div>';
  box.prepend(impact);
  const fall = metric(box, 'Largest drawdown'),
    trace = document.createElement('small');
  box.append(trace);
  const audit = document.createElement('div');
  audit.className = 'pc-confidence';
  audit.innerHTML =
    '<strong></strong><div></div><small></small><div class="pc-change"></div>';
  box.append(audit);
  const high = metric(box, 'Highest price'),
    low = metric(box, 'Lowest price'),
    turns = metric(box, 'Direction changes'),
    duration = metric(box, 'Elapsed'),
    coverage = metric(box, 'Observed intervals');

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
    duration(
      s.elapsedMs % 60000 || s.elapsedMs < 60000
        ? s.elapsedMs / 1000 + ' s'
        : (s.elapsedMs / 60000).toLocaleString() + ' min',
    );
    coverage(s.barsPresent + ' / ' + s.barsExpected);
    const missing = s.barsExpected - s.barsPresent;
    const count = s.correctedInRange ?? 0;
    audit.dataset.gap = String(missing > 0);
    audit.querySelector('strong')!.textContent = missing
      ? 'Incomplete observations'
      : count
        ? 'Complete · revised'
        : 'Complete observations';
    audit.querySelector('div')!.textContent =
      s.coveragePct.toFixed(1) +
      '% coverage · ' +
      missing +
      ' missing · ' +
      count +
      ' corrected';
    audit.querySelector('small')!.textContent = missing
      ? 'Clock gaps may hide a deeper decline. Closed hours also count.'
      : 'Coverage measures time slots, not accuracy.';
    const p = s.priorMetrics;
    const pair = (a: number, b: number) =>
      a.toFixed(2) + '% → ' + b.toFixed(2) + '%';
    impact.hidden = !p;
    if (p) {
      const change = directionChange(p.netReturnPct, s.netReturnPct);
      impact.dataset.changed = String(change !== 'Direction unchanged');
      impact.children[1].textContent = change;
      impact.children[2].textContent =
        'Return  ' + pair(p.netReturnPct, s.netReturnPct);
      impact.children[3].textContent =
        'Drawdown  ' + pair(p.maxDrawdownPct, s.maxDrawdownPct);
      impact.title =
        'Reversing just the latest correction, with other closes held fixed.';
    }
    audit.querySelector('.pc-change')!.textContent = p
      ? 'Latest correction · ' + stamp(p.time) + ' UTC'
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
